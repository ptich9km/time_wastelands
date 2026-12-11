// v0.4: the eight portrait sprites cut from the atlas in import/.
// Keep this list in sync with server/game/entities/character.ts.

export const FEMALE_PORTRAITS = [
  'female_scavenger',
  'female_medic',
  'female_raider',
  'female_spore',
];

export const MALE_PORTRAITS = [
  'male_miner',
  'male_bandit',
  'male_trader',
  'male_wanderer',
];

/** @type {Record<'female' | 'male', string[]>} */
const BY_GENDER = { female: FEMALE_PORTRAITS, male: MALE_PORTRAITS };

/**
 * @param {string} gender
 * @returns {string[]}
 */
export function portraitsForGender(gender) {
  return gender === 'female' ? BY_GENDER.female : BY_GENDER.male;
}

/**
 * @param {string} gender
 * @returns {string}
 */
export function defaultPortrait(gender) {
  return gender === 'female' ? FEMALE_PORTRAITS[0] : MALE_PORTRAITS[3];
}

/**
 * @param {string} portraitId
 * @returns {string}
 */
export function portraitImage(portraitId) {
  return `/assets/portraits/${portraitId}.png`;
}
