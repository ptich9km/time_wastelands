// v1.75: every word-bank picture key must have a dedicated inline SVG drawing.
// The client falls back to a neutral gift box for unknown keys, so a typo in
// the bank would silently show the wrong picture to a solving kid.

import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
// `new URL(...).pathname` yields `/C:/…` on Windows, which readdirSync/readFile
// resolve to `C:\C:\…`; fileURLToPath is the portable conversion.
import { fileURLToPath } from 'node:url';
import { WORD_BANK, CONNECT_EXTRA_WORDS } from '../server/game/parental-control/words';
import {
  PICTURES,
  hasDedicatedPicture,
  hasPaintedPicture,
  paintedPictureUrl,
  pictureHtml,
} from '../client/js/screens/parental-control/pictures.js';

const WORDS_DIR = fileURLToPath(new URL('../client/assets/parental/words/', import.meta.url));
const TILES_DIR = fileURLToPath(new URL('../client/assets/parental/tiles/', import.meta.url));

describe('v1.75 word bank pictures', () => {
  it('has a dedicated drawing for every bank word', () => {
    for (const entry of [...WORD_BANK, ...CONNECT_EXTRA_WORDS]) {
      expect(hasDedicatedPicture(entry.pictureKey), `${entry.word} → ${entry.pictureKey}`).toBe(true);
      expect(PICTURES[entry.pictureKey]).toContain('<');
    }
  });

  it('never falls back to the gift box in the word pool', () => {
    const keys = new Set(Object.keys(PICTURES));
    expect(keys.has('gift')).toBe(true);
    for (const entry of WORD_BANK) {
      expect(entry.pictureKey === 'gift', `${entry.word} uses the fallback key`).toBe(false);
    }
  });

  it('documents every picture reuse (one drawing covering several words)', () => {
    // Reuse is deliberate: concrete drawings stand for related words and
    // abstract school concepts (ОТВЕТ, ПРИМЕР, ГРАММАТИКА...) borrow the
    // notebook picture. Every shared key must be listed here with its word
    // group, so a new word silently borrowing a picture cannot slip in.
    const DOCUMENTED_REUSE = {
      cat: ['КОТ', 'КОШКА'],
      forest: ['ЛЕС', 'ПРИРОДА'],
      bread: ['ХЛЕБ', 'КАРАВАЙ'],
      water: ['ВОДА', 'ВОЛНА'],
      field: ['ПОЛЕ', 'ЛУГ', 'ПШЕНИЦА', 'СОЛОМА', 'ТРАВА'],
      mountain: ['ГОРА', 'ГЕОГРАФИЯ', 'ТЕРРИТОРИЯ'],
      snow: ['СНЕГ', 'ЗИМА'],
      tree: ['ДУБ', 'ДЕРЕВО', 'ЯБЛОНЯ'],
      school: ['ШКОЛА', 'ОБРАЗОВАНИЕ', 'УЧРЕЖДЕНИЕ'],
      book: ['КНИГА', 'ОТВЕТ', 'ПРИМЕР', 'УЧЕБНИК', 'ГРАММАТИКА', 'УСЛОВИЕ', 'РЕШЕНИЕ', 'СЛОЖЕНИЕ', 'ВЫЧИТАНИЕ', 'УМНОЖЕНИЕ', 'ДЕЛЕНИЕ', 'ИСТОРИЯ', 'ЛИТЕРАТУРА'],
      lamp: ['ЛАМПА', 'ФОНАРЬ'],
      hammer: ['МОЛОТ', 'СТРОИТЕЛЬ'],
      pencil: ['ПЕНАЛ', 'КАРАНДАШ'],
      factory: ['ЗАВОД', 'ФАБРИКА', 'МАСТЕРСКАЯ', 'ЭЛЕКТРОСТАНЦИЯ', 'ОБОРУДОВАНИЕ', 'СТРОИТЕЛЬСТВО', 'ПРЕДПРИЯТИЕ', 'ПРОИЗВОДСТВО'],
      football: ['СПОРТ', 'ФУТБОЛ'],
      car: ['МАШИНА', 'АВТОМОБИЛЬ', 'АВТОСТРАДА'],
      flower: ['ЦВЕТОК', 'САД', 'БИОЛОГИЯ'],
      music: ['МУЗЫКА', 'ЭЛЕКТРОГИТАРА'],
      plane: ['САМОЛЕТ', 'ВЕРТОЛЕТ', 'ЭКСПЕДИЦИЯ'],
      notebook: ['ТЕТРАДЬ', 'ЗАДАНИЕ', 'ПРАВИЛО'],
      ruler: ['ЛИНЕЙКА', 'ГЕОМЕТРИЯ'],
      picture: ['КАРТИНА', 'РИСОВАНИЕ'],
      medic: ['МЕДСЕСТРА', 'ЗДОРОВЬЕ'],
      astronaut: ['КОСМОНАВТ', 'КОСМОНАВТИКА'],
      camera: ['ФОТОГРАФИЯ', 'ФОТОАППАРАТ'],
      microscope: ['МИКРОСКОП', 'ИССЛЕДОВАНИЕ'],
      telescope: ['ТЕЛЕСКОП', 'АСТРОНОМИЯ'],
      train: ['ЭЛЕКТРОПОЕЗД', 'ПАРОВОЗ', 'ПУТЕШЕСТВИЕ'],
      rocket: ['РАКЕТА', 'КОСМОДРОМ'],
      space: ['КОСМОС', 'ЛУНОХОД'],
      orange: ['АПЕЛЬСИН', 'МАНДАРИН'],
      thermometer: ['ТЕРМОМЕТР', 'ТЕМПЕРАТУРА'],
      tape: ['МАГНИТОФОН', 'КАССЕТОФОН'],
      pipe: ['ВОДОПРОВОД', 'НЕФТЕПРОВОД'],
    };
    const groups = /** @type {Record<string, string[]>} */ ({});
    for (const entry of [...WORD_BANK, ...CONNECT_EXTRA_WORDS]) {
      const group = groups[entry.pictureKey] ?? [];
      group.push(entry.word);
      groups[entry.pictureKey] = group;
    }
    const actualShared = Object.fromEntries(
      Object.entries(groups).filter(([, words]) => words.length > 1),
    );
    expect(actualShared).toEqual(DOCUMENTED_REUSE);
  });
});

describe('v1.75 painted picture sprites', () => {
  it('never ships glyph art: digits and letters are live text, not baked PNGs', () => {
    // The child must READ the glyph; a baked colored digit invites
    // memorizing "green = 6". The tiles dir only holds blank/reward art.
    const tileFiles = readdirSync(TILES_DIR);
    expect(tileFiles.sort()).toEqual(['chest.png', 'gift.png', 'medal.png', 'pyramid_blocks.png', 'star.png', 'tile_blank.png']);
    expect(tileFiles.some((name) => /^tile_\d+\.png$/.test(name))).toBe(false);
  });

  it('ships a 96x96 PNG for every painted picture key and only those', () => {
    const files = new Set(readdirSync(WORDS_DIR));
    expect(files.size).toBeGreaterThanOrEqual(48);    for (const entry of [...WORD_BANK, ...CONNECT_EXTRA_WORDS]) {
      const painted = hasPaintedPicture(entry.pictureKey);
      expect(files.has(`${entry.pictureKey}.png`), `${entry.pictureKey} file/paint mismatch`).toBe(painted);
    }
    for (const file of files) {
      const png = readFileSync(`${WORDS_DIR}${file}`);
      // PNG signature + IHDR width/height at the fixed offsets.
      expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      expect(png.readUInt32BE(16)).toBe(96);
      expect(png.readUInt32BE(20)).toBe(96);
    }
  });

  it('renders the painted sprite when available and SVG otherwise', () => {
    expect(pictureHtml('ball')).toContain('/assets/parental/words/ball.png');
    expect(pictureHtml('ball')).toContain('pc-picture-img');
    expect(hasPaintedPicture('gift')).toBe(false);
    expect(existsSync(`${WORDS_DIR}gift.png`)).toBe(false);
    expect(pictureHtml('gift')).toContain('<svg');
  });

  it('keeps sprite URLs stable', () => {
    expect(paintedPictureUrl('watermelon')).toBe('/assets/parental/words/watermelon.png');
  });
});

