// @vitest-environment jsdom
// v0.4: auth and character-select screens (DOM only, API is mocked).

import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = {
  authLogin: vi.fn(),
  authRegister: vi.fn(),
  authLogout: vi.fn(),
  getCharacters: vi.fn(),
  createAccountCharacter: vi.fn(),
  selectCharacter: vi.fn(),
  deleteCharacter: vi.fn(),
};
vi.mock('../client/js/api.js', () => api);

const dictionary = {
  'ui.auth.title': 'Пустошь: вход',
  'ui.auth.subtitle': 'Аккаунт хранит до шести персонажей.',
  'ui.auth.login_label': 'Логин',
  'ui.auth.password_label': 'Пароль',
  'ui.auth.tab.login': 'Вход',
  'ui.auth.tab.register': 'Регистрация',
  'ui.auth.submit_login': 'Войти',
  'ui.auth.submit_register': 'Создать аккаунт',
  'ui.auth.hint.login': 'Логин 3–20',
  'ui.auth.hint.register': 'Логин 3–20, пароль от 6',
  'ui.auth.hint.empty': 'Введи логин и пароль.',
  'ui.auth.error.invalid_credentials': 'Неверный логин или пароль.',
  'ui.auth.error.login_taken': 'Этот логин уже занят.',
  'ui.select.title': 'Выбор персонажа',
  'ui.select.logged_in_as': 'Аккаунт: {login}',
  'ui.select.logout': 'Выйти',
  'ui.select.play': 'Играть',
  'ui.select.delete': 'Удалить',
  'ui.select.delete_confirm': 'Точно удалить?',
  'ui.select.create_label': 'Новый персонаж',
  'ui.select.create_placeholder': 'Имя персонажа',
  'ui.select.create': 'Создать',
  'ui.select.empty': 'Персонажей пока нет.',
  'ui.select.card_meta': 'Ур. {level} · HP {hp}/{hpMax} · {money} жетонов',
  'ui.select.error.invalid_name': 'Имя: 2–20 символов.',
  'ui.select.error.name_taken': 'Имя занято.',
  'ui.select.error.character_limit': 'Уже шесть персонажей.',
  'ui.select.error.not_found': 'Персонаж не найден.',
  'ui.character.create.title': 'Создание персонажа',
  'ui.character.create.name': 'Имя',
  'ui.character.create.gender': 'Пол',
  'ui.character.create.gender.male': 'Мужской',
  'ui.character.create.gender.female': 'Женский',
  'ui.character.create.portrait': 'Внешность',
  'ui.character.create.points': 'Осталось очков: {n}',
  'ui.character.create.hp_preview': 'HP: {hp}',
  'ui.character.create.ap_preview': 'ОД: {ap}',
  'ui.character.create.reset': 'Сбросить',
  'ui.character.create.back': 'Назад',
  'ui.character.create.submit': 'Создать',
  'ui.character.create.error.name': 'Имя: 2–20 символов.',
  'ui.character.create.error.name_taken': 'Имя занято.',
  'ui.character.create.error.character_limit': 'Уже шесть персонажей.',
  'ui.character.create.error.invalid_stats': 'Потрать все очки.',
  'ui.character.create.error.invalid_gender': 'Выбери пол.',
  'ui.character.create.error.invalid_portrait': 'Выбери внешность.',
  'ui.character.create.error.invalid_portrait_image': 'Фото не подошло.',
  'ui.character.create.error.stats': 'Остались очки.',
  'ui.character.create.crop.title': 'Своё фото',
  'ui.character.create.crop.hint': 'Перетаскивай фото.',
  'ui.character.create.crop.upload': 'Загрузить своё фото',
  'ui.character.create.crop.change': 'Сменить фото',
  'ui.character.create.crop.clear': 'Убрать фото',
  'ui.character.create.crop.custom': 'Своё фото',
  'ui.character.create.crop.cancel': 'Отмена',
  'ui.character.create.crop.apply': 'Применить',
  'ui.character.create.crop.error': 'Ошибка фото',
  'ui.portrait.female_scavenger': 'Мусорщица',
  'ui.portrait.female_medic': 'Медик',
  'ui.portrait.female_raider': 'Рейдерша',
  'ui.portrait.female_spore': 'Споровая',
  'ui.portrait.male_miner': 'Шахтёр',
  'ui.portrait.male_bandit': 'Бандит',
  'ui.portrait.male_trader': 'Торговец',
  'ui.portrait.male_wanderer': 'Скиталец',
  'ui.stat.str': 'Сила',
  'ui.stat.agi': 'Ловкость',
  'ui.stat.int': 'Интуиция',
  'ui.stat.end': 'Выносливость',
  'ui.stat.per': 'Меткость',
  'ui.stat.intel': 'Интеллект',
  'ui.error.data': 'Ошибка данных',
};

vi.mock('../client/js/i18n.js', () => ({
  t: (key, params) => {
    let text = dictionary[key] ?? key;
    for (const [name, value] of Object.entries(params ?? {})) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
  },
}));

const { renderAuth } = await import('../client/js/screens/auth.js');
const { renderCharacterSelect } = await import('../client/js/screens/character-select.js');
const { renderCharacterCreate } = await import('../client/js/screens/character-create.js');

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('v0.4 client auth screen', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    for (const fn of Object.values(api)) fn.mockReset();
  });

  it('sends the login form and reports the account', async () => {
    api.authLogin.mockResolvedValue({
      status: 200,
      data: { account: { id: 1, login: 'player1' }, characters: [], activeCharacterId: null },
    });
    const onAuthenticated = vi.fn();
    renderAuth(document.getElementById('root'), { onAuthenticated });

    const login = document.querySelector('input[name="login"]');
    const password = document.querySelector('input[name="password"]');
    login.value = 'player1';
    password.value = 'secret1';
    document.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();

    expect(api.authLogin).toHaveBeenCalledWith('player1', 'secret1');
    expect(onAuthenticated).toHaveBeenCalledWith(
      expect.objectContaining({ account: { id: 1, login: 'player1' } }),
    );
  });

  it('switches to registration and shows the server error', async () => {
    api.authRegister.mockResolvedValue({ status: 409, data: { error: 'login_taken' } });
    renderAuth(document.getElementById('root'), {});

    const tabs = [...document.querySelectorAll('.auth-tab')];
    tabs[1].dispatchEvent(new Event('click'));
    expect(document.querySelector('.auth-submit').textContent).toBe('Создать аккаунт');

    document.querySelector('input[name="login"]').value = 'taken';
    document.querySelector('input[name="password"]').value = 'secret1';
    document.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();

    expect(api.authRegister).toHaveBeenCalledWith('taken', 'secret1');
    expect(document.querySelector('.auth-error').textContent).toBe('Этот логин уже занят.');
  });
});

describe('v0.4 client character select', () => {
  const characters = [
    { id: 3, name: 'Первый', level: 2, hp_current: 60, hp_max: 65, money: 120, location_id: 'zarya' },
    { id: 7, name: 'Второй', level: 1, hp_current: 65, hp_max: 65, money: 50, location_id: 'zarya' },
  ];

  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    for (const fn of Object.values(api)) fn.mockReset();
    api.getCharacters.mockResolvedValue({ status: 200, data: { characters } });
  });

  it('renders every character with level, HP and money', () => {
    renderCharacterSelect(document.getElementById('root'), {
      account: { login: 'player1' },
      characters,
    });
    const cards = [...document.querySelectorAll('.select-card')];
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('Первый');
    expect(cards[0].textContent).toContain('Ур. 2 · HP 60/65 · 120 жетонов');
    expect(document.querySelector('.select-account').textContent).toBe('Аккаунт: player1');
  });

  it('selects a character and enters the game', async () => {
    api.selectCharacter.mockResolvedValue({ status: 200, data: { activeCharacterId: 7 } });
    const onCharacterSelected = vi.fn();
    renderCharacterSelect(document.getElementById('root'), {
      account: { login: 'player1' },
      characters,
      onCharacterSelected,
    });
    const plays = [...document.querySelectorAll('.select-play')];
    plays[1].dispatchEvent(new Event('click'));
    await flush();
    expect(api.selectCharacter).toHaveBeenCalledWith(7);
    expect(onCharacterSelected).toHaveBeenCalled();
  });

  it('asks for confirmation before deleting', async () => {
    api.deleteCharacter.mockResolvedValue({ status: 200, data: {} });
    renderCharacterSelect(document.getElementById('root'), {
      account: { login: 'player1' },
      characters,
    });
    const remove = document.querySelector('.select-delete');
    remove.dispatchEvent(new Event('click'));
    expect(api.deleteCharacter).not.toHaveBeenCalled();
    expect(remove.textContent).toBe('Точно удалить?');
    remove.dispatchEvent(new Event('click'));
    await flush();
    expect(api.deleteCharacter).toHaveBeenCalledWith(3);
    expect(api.getCharacters).toHaveBeenCalled();
  });

  it('hides the create form when the account has six characters', () => {
    const six = Array.from({ length: 6 }, (_, index) => ({ ...characters[0], id: index + 1 }));
    renderCharacterSelect(document.getElementById('root'), {
      account: { login: 'player1' },
      characters: six,
    });
    expect(document.querySelector('.select-create').hidden).toBe(true);
  });
});

describe('v0.4 client character creation', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    for (const fn of Object.values(api)) fn.mockReset();
  });

  function statsText() {
    return [...document.querySelectorAll('.char-create-stat')].map((row) => ({
      name: row.querySelector('.char-create-stat-name').textContent,
      value: Number(row.querySelector('.char-create-stat-value').textContent),
    }));
  }

  it('starts from the reference build and spends the budget', () => {
    renderCharacterCreate(document.getElementById('root'), {});
    expect(document.querySelector('.char-create-points').textContent).toBe('Осталось очков: 0');
    const values = statsText().map((row) => row.value);
    expect(values).toEqual([3, 3, 3, 3, 0, 0]);
    // All 12 points are already spent, so no plus button can add anything.
    expect(document.querySelector('.stat-plus').disabled).toBe(true);
  });

  it('moves a point between stats and updates the preview', () => {
    renderCharacterCreate(document.getElementById('root'), {});
    const minus = document.querySelectorAll('.stat-minus');
    // Take one point from STR and give it to END (third row is INT, fourth END).
    minus[0].dispatchEvent(new Event('click'));
    const plus = document.querySelectorAll('.stat-plus');
    plus[3].dispatchEvent(new Event('click'));
    const values = statsText().map((row) => row.value);
    expect(values).toEqual([2, 3, 3, 4, 0, 0]);
    // END 4 → HP 70 and AP 23.
    expect(document.querySelector('.char-create-preview').textContent).toContain('HP: 70');
    expect(document.querySelector('.char-create-preview').textContent).toContain('ОД: 23');
  });

  it('shows only portraits of the selected gender', () => {
    renderCharacterCreate(document.getElementById('root'), {});
    expect([...document.querySelectorAll('.portrait-option')].map((b) => b.dataset.portrait))
      .toEqual(['male_miner', 'male_bandit', 'male_trader', 'male_wanderer']);
    [...document.querySelectorAll('.gender-option')][1].dispatchEvent(new Event('click'));
    expect([...document.querySelectorAll('.portrait-option')].map((b) => b.dataset.portrait))
      .toEqual(['female_scavenger', 'female_medic', 'female_raider', 'female_spore']);
    expect(document.querySelector('.portrait-option.active').dataset.portrait).toBe('female_scavenger');
  });

  it('submits name, gender, stats and portrait', async () => {
    api.createAccountCharacter.mockResolvedValue({
      status: 201,
      data: { character: { id: 5 }, characters: [{ id: 5 }] },
    });
    const onCreated = vi.fn();
    renderCharacterCreate(document.getElementById('root'), { onCreated });

    document.querySelector('.char-create-input').value = 'Стрелок';
    [...document.querySelectorAll('.gender-option')][1].dispatchEvent(new Event('click'));
    document.querySelector('.portrait-option[data-portrait="female_medic"]').dispatchEvent(new Event('click'));
    document.querySelector('.stat-minus').dispatchEvent(new Event('click'));
    [...document.querySelectorAll('.stat-plus')][5].dispatchEvent(new Event('click'));
    document.querySelector('.char-create-actions .btn').dispatchEvent(new Event('click'));
    await flush();

    expect(api.createAccountCharacter).toHaveBeenCalledWith(
      'Стрелок',
      'female',
      { str: 2, agi: 3, int: 3, end: 3, per: 0, intel: 1 },
      'female_medic',
      null,
    );
    expect(onCreated).toHaveBeenCalledWith({ id: 5 }, [{ id: 5 }]);
  });

  it('shows the server error for an invalid allocation', async () => {
    api.createAccountCharacter.mockResolvedValue({ status: 400, data: { error: 'invalid_stats' } });
    renderCharacterCreate(document.getElementById('root'), {});
    document.querySelector('.char-create-input').value = 'Ктото';
    document.querySelector('.char-create-actions .btn').dispatchEvent(new Event('click'));
    await flush();
    expect(document.querySelector('.char-create-error').textContent).toBe('Потрать все очки.');
  });

  it('reset returns the reference build', () => {
    renderCharacterCreate(document.getElementById('root'), {});
    document.querySelector('.stat-minus').dispatchEvent(new Event('click'));
    expect(statsText()[0].value).toBe(2);
    [...document.querySelectorAll('.char-create-actions .btn')][1].dispatchEvent(new Event('click'));
    expect(statsText().map((row) => row.value)).toEqual([3, 3, 3, 3, 0, 0]);
  });
});
