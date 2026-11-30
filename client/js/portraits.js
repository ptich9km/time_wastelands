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

const BY_GENDER = { female: FEMALE_PORTRAITS, male: MALE_PORTRAITS };

export function portraitsForGender(gender) {
  return BY_GENDER[gender] ?? BY_GENDER.male;
}

export function defaultPortrait(gender) {
  return gender === 'female' ? FEMALE_PORTRAITS[0] : MALE_PORTRAITS[3];
}

export function portraitImage(portraitId) {
  return `/assets/portraits/${portraitId}.png`;
}
