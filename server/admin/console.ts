// v0.44: interactive server console, modeled after the worldserver console in
// WoW emulators. It only starts when stdin is a real terminal; the desktop
// launcher and nohup runs stay non-interactive.

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import type Database from 'better-sqlite3';
import {
  backupCharacters,
  backupFull,
  DEFAULT_BACKUP_DIR,
  restoreCharacters,
  save,
  wipeEconomy,
  wipeFull,
} from './maintenance';
import {
  clearAccountSessions,
  listAccountsAdmin,
  registerAccount,
  setAccountBanned,
  setAccountPassword,
} from '../auth/accounts';

export interface AdminServer {
  close(): Promise<void>;
}

export interface AdminContext {
  db: Database.Database;
  server: AdminServer;
  dbPath: string;
  backupDir?: string;
}

const RESTART_CODE = 75;

function splitArgs(line: string): string[] {
  const args: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match = pattern.exec(line);
  while (match !== null) {
    args.push(match[1] ?? match[2] ?? match[3] ?? '');
    match = pattern.exec(line);
  }
  return args;
}

function count(db: Database.Database, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get() as { c: number }).c;
}

function printHelp(): void {
  console.log(`Команды:
  status                     состояние сервера и счётчики
  account list               список аккаунтов, персонажей и сессий
  account create <login> <password>   создать аккаунт (в т.ч. при закрытой регистрации)
  account passwd <login> <password>   сменить пароль и завершить сессии
  account kick <login>       завершить все сессии аккаунта
  account ban <login>        заблокировать аккаунт и завершить сессии
  account unban <login>      разблокировать аккаунт
  save                       сбросить WAL на диск
  backup full                снимок всей game.db
  backup chars               снимок accounts + персонажи/прогресс/инвентарь
  wipe economy confirm       жёсткий вайп экономики и ботов (сессии завершаются)
  wipe full confirm          полный вайп: остаются только аккаунты
  restore full <file> confirm   заменить базу из полного снимка и перезапуститься
  restore chars <file> confirm  восстановить аккаунты/персонажей и перезапуститься
  stop                       остановить сервер
  restart                    перезапустить сервер`);
}

/**
 * Account administration shared by the local console. Exported for tests;
 * it never touches HTTP, so remote clients have no path to these commands.
 */
export function runAccountCommand(
  db: Database.Database,
  args: string[],
  log: (line: string) => void = console.log,
): void {
  const sub = args[0] ?? 'list';
  if (sub === 'list') {
    const accounts = listAccountsAdmin(db);
    if (accounts.length === 0) {
      log('Аккаунтов нет.');
      return;
    }
    for (const account of accounts) {
      log(
        `#${account.id} ${account.login}` +
          `${account.banned ? ' [BANNED]' : ''}` +
          ` · персонажей: ${account.characters}` +
          ` · сессий: ${account.sessions}` +
          ` · создан: ${account.created_at}`,
      );
    }
    return;
  }
  if (sub === 'create') {
    const login = args[1];
    const password = args[2];
    if (!login || !password) {
      log('Использование: account create <login> <password>');
      return;
    }
    const result = registerAccount(db, login, password);
    if (!result.ok) {
      log(`Не удалось создать аккаунт: ${result.error}`);
      return;
    }
    log(`Аккаунт создан: #${result.account.id} ${result.account.login}`);
    return;
  }
  if (sub === 'passwd') {
    const login = args[1];
    const password = args[2];
    if (!login || !password) {
      log('Использование: account passwd <login> <password>');
      return;
    }
    const result = setAccountPassword(db, login, password);
    if (result !== 'ok') {
      log(result === 'not_found' ? 'Аккаунт не найден.' : 'Пароль не подходит по длине.');
      return;
    }
    log('Пароль изменён, все сессии аккаунта завершены.');
    return;
  }
  if (sub === 'kick') {
    const login = args[1];
    if (!login) {
      log('Использование: account kick <login>');
      return;
    }
    const removed = clearAccountSessions(db, login);
    if (removed === null) {
      log('Аккаунт не найден.');
      return;
    }
    log(`Сессий завершено: ${removed}`);
    return;
  }
  if (sub === 'ban' || sub === 'unban') {
    const login = args[1];
    if (!login) {
      log(`Использование: account ${sub} <login>`);
      return;
    }
    if (!setAccountBanned(db, login, sub === 'ban')) {
      log('Аккаунт не найден.');
      return;
    }
    log(sub === 'ban' ? 'Аккаунт заблокирован.' : 'Аккаунт разблокирован.');
    return;
  }
  log(
    'Использование: account list | create <login> <password> | passwd <login> <password> | kick <login> | ban <login> | unban <login>',
  );
}

export function startAdminConsole(context: AdminContext): void {
  if (!process.stdin.isTTY || process.env.ADMIN_CONSOLE === '0') return;
  const backupDir = context.backupDir ?? DEFAULT_BACKUP_DIR;
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'tw> ',
    terminal: true,
  });

  let busy = false;
  let shuttingDown = false;
  const queue: string[] = [];

  async function shutdown(code: number, restart: boolean): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(restart ? 'Перезапуск сервера...' : 'Остановка сервера...');
    rl.close();
    try {
      await context.server.close();
    } catch (err) {
      console.error('Ошибка остановки HTTP-сервера:', err);
    }
    try {
      context.db.close();
    } catch {
      // Already closed by the HTTP shutdown path.
    }
    process.exit(restart ? RESTART_CODE : code);
  }

  async function replaceFull(file: string): Promise<void> {
    const absolute = path.resolve(file);
    if (!fs.existsSync(absolute)) {
      console.log(`Файл не найден: ${absolute}`);
      return;
    }
    const safety = backupFull(context.db, backupDir);
    console.log(`Страховочный снимок текущей базы: ${safety}`);
    console.log(`Замена базы: ${absolute}`);
    shuttingDown = true;
    rl.close();
    try {
      await context.server.close();
    } catch (err) {
      console.error('Ошибка остановки HTTP-сервера:', err);
    }
    try {
      context.db.close();
    } catch {
      // Ignore: the file is replaced below.
    }
    fs.copyFileSync(absolute, context.dbPath);
    for (const suffix of ['-wal', '-shm']) {
      const side = `${context.dbPath}${suffix}`;
      if (fs.existsSync(side)) fs.rmSync(side, { force: true });
    }
    process.exit(RESTART_CODE);
  }

  async function handle(line: string): Promise<void> {
    const [command, ...args] = splitArgs(line.trim());
    if (!command) return;
    switch (command) {
      case 'help':
        printHelp();
        return;
      case 'status':
        console.log(
          `db: ${context.dbPath}\n` +
            `accounts: ${count(context.db, 'accounts')}, ` +
            `characters: ${count(context.db, 'characters')}, ` +
            `sessions: ${count(context.db, 'sessions')}, ` +
            `active battles: ${(context.db
              .prepare("SELECT COUNT(*) AS c FROM battle_sessions WHERE status = 'active'")
              .get() as { c: number }).c}\n` +
            `backups: ${backupDir}`,
        );
        return;
      case 'accounts':
        runAccountCommand(context.db, ['list'], console.log);
        return;
      case 'account':
        runAccountCommand(context.db, args, console.log);
        return;
      case 'save':
        save(context.db);
        console.log('WAL сброшен на диск.');
        return;
      case 'backup': {
        const kind = args[0];
        if (kind === 'full') {
          console.log(`Полный бэкап: ${backupFull(context.db, backupDir)}`);
          return;
        }
        if (kind === 'chars') {
          console.log(`Бэкап персонажей: ${backupCharacters(context.db, backupDir)}`);
          return;
        }
        console.log('Использование: backup full | backup chars');
        return;
      }
      case 'wipe': {
        const kind = args[0];
        if (args[1] !== 'confirm') {
          console.log('Вайп необратим. Повтори команду с словом confirm.');
          return;
        }
        if (kind === 'economy') {
          const safety = backupFull(context.db, backupDir);
          console.log(`Страховочный снимок: ${safety}`);
          wipeEconomy(context.db);
          console.log('Экономика и боты сброшены, все сессии завершены.');
          await shutdown(0, true);
          return;
        }
        if (kind === 'full') {
          const safety = backupFull(context.db, backupDir);
          console.log(`Страховочный снимок: ${safety}`);
          wipeFull(context.db);
          console.log('Сервер очищен, аккаунты сохранены, все сессии завершены.');
          await shutdown(0, true);
          return;
        }
        console.log('Использование: wipe economy confirm | wipe full confirm');
        return;
      }
      case 'restore': {
        const kind = args[0];
        const file = args[1];
        if (!file || args[2] !== 'confirm') {
          console.log(
            'Использование: restore full <file> confirm | restore chars <file> confirm',
          );
          return;
        }
        if (kind === 'full') {
          await replaceFull(file);
          return;
        }
        if (kind === 'chars') {
          const safety = backupFull(context.db, backupDir);
          console.log(`Страховочный снимок: ${safety}`);
          restoreCharacters(context.db, path.resolve(file));
          console.log('Персонажи восстановлены, все сессии завершены.');
          await shutdown(0, true);
          return;
        }
        console.log('Использование: restore full <file> confirm | restore chars <file> confirm');
        return;
      }
      case 'stop':
      case 'quit':
        await shutdown(0, false);
        return;
      case 'restart':
        await shutdown(0, true);
        return;
      default:
        console.log(`Неизвестная команда: ${command}. Введи help.`);
    }
  }

  async function runNext(): Promise<void> {
    if (busy || shuttingDown) return;
    const line = queue.shift();
    if (line === undefined) {
      rl.prompt();
      return;
    }
    busy = true;
    try {
      await handle(line);
    } catch (err) {
      console.error('Ошибка команды:', err);
    } finally {
      busy = false;
      if (queue.length > 0) void runNext();
      else if (!shuttingDown) rl.prompt();
    }
  }

  rl.on('line', (line) => {
    queue.push(line);
    void runNext();
  });
  rl.on('close', () => {
    // A bare Ctrl+D must not leave a half-managed server behind.
    if (!shuttingDown) void shutdown(0, false);
  });

  console.log('Консоль сервера. Введи help для списка команд.');
  rl.prompt();
}
