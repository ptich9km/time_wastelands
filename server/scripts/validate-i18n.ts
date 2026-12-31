import path from 'node:path';
import { loadI18n } from '../i18n';

// Cyrillic anywhere in the English dictionary means an untranslated string
// slipped through (it has happened: four perk descriptions shipped Russian).
// Key parity alone cannot catch it, so the validator does.
const CYRILLIC = /[а-яА-ЯёЁ]/;

try {
  const dicts = loadI18n(path.resolve('data'));
  const offenders = Object.entries(dicts.en).filter(([, text]) =>
    CYRILLIC.test(String(text)),
  );
  if (offenders.length > 0) {
    const lines = offenders
      .slice(0, 20)
      .map(([key, text]) => `  ${key} = ${text}`);
    throw new Error(
      `в en.json ${offenders.length} строк с кириллицей (непереведённые):\n` +
        lines.join('\n') +
        (offenders.length > 20 ? `\n  …и ещё ${offenders.length - 20}` : ''),
    );
  }
  console.log(`✅ i18n — валидно (ru: ${Object.keys(dicts.ru).length}, en: ${Object.keys(dicts.en).length} ключей)`);
  process.exit(0);
} catch (err) {
  console.error(`Ошибки валидации i18n:\n${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
