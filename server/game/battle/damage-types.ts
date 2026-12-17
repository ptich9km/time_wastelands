// v0.99: typed weapon damage. Ballistic/energy/radiation defenses are separate;
// plasma is a 50/50 physical + energy split per projectile.

export type DamageType = 'physical' | 'energy' | 'radiation';

export interface DamageComponent {
  type: DamageType;
  share: number;
}

export const PLASMA_SPLIT: DamageComponent[] = [
  { type: 'physical', share: 0.5 },
  { type: 'energy', share: 0.5 },
];

export function weaponDamageComponents(weapon: {
  weaponCategory?: string;
  tags?: string[];
}): DamageComponent[] {
  const tags = weapon.tags ?? [];
  if (tags.includes('plasma')) return PLASMA_SPLIT;
  if (weapon.weaponCategory === 'energy') return [{ type: 'energy', share: 1 }];
  return [{ type: 'physical', share: 1 }];
}

export function attackDamageComponents(damageType?: DamageType | string): DamageComponent[] {
  if (damageType === 'energy' || damageType === 'radiation') {
    return [{ type: damageType, share: 1 }];
  }
  return [{ type: 'physical', share: 1 }];
}

export function energyFamilyOf(weapon: { tags?: string[] }): 'plasma' | 'laser' | 'default' {
  const tags = weapon.tags ?? [];
  if (tags.includes('plasma')) return 'plasma';
  if (tags.includes('laser')) return 'laser';
  return 'default';
}
