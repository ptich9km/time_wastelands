// v0.5-fix: ammo accounting in inventory.
//
// Ammo rows keep packs in `qty` and the rounds of the last, partially spent
// pack in `rounds`. `rounds === 0` means the last pack is full, so a fresh
// purchase needs no extra bookkeeping. The helpers below are the only place
// that converts between the two representations.

export interface AmmoStackLike {
  qty: number;
  rounds?: number;
}

/** Total loose rounds held by one inventory row. */
export function ammoRoundCount(row: AmmoStackLike, roundsPerPack: number): number {
  const perPack = Math.max(1, roundsPerPack);
  const rounds = row.rounds ?? 0;
  if (rounds <= 0) return row.qty * perPack;
  return Math.max(0, (row.qty - 1) * perPack + Math.min(rounds, perPack));
}

export interface AmmoStackSplit {
  qty: number;
  rounds: number;
}

/**
 * Picks the best loose ammo stack of a caliber for the magazine. AP/energy
 * rounds carry `damageBonus`/`penBonus`; the magazine must use those numbers
 * for every shot, otherwise the special ammo is a placebo.
 */
export function bestAmmoBonuses(
  rows: Array<{ itemId: string; equippedSlot?: string | null }>,
  items: Array<{
    id: string;
    type: string;
    ammoType?: string;
    damageBonus?: number;
    penBonus?: number;
  }>,
  ammoType: string,
): { damageBonus: number; penBonus: number } {
  let damageBonus = 0;
  let penBonus = 0;
  for (const row of rows) {
    if (row.equippedSlot) continue;
    const item = items.find((entry) => entry.id === row.itemId);
    if (!item || item.type !== 'ammo' || item.ammoType !== ammoType) continue;
    damageBonus = Math.max(damageBonus, item.damageBonus ?? 0);
    penBonus = Math.max(penBonus, item.penBonus ?? 0);
  }
  return { damageBonus, penBonus };
}

/**
 * Converts a round count back into an inventory stack. A non-empty stack
 * always keeps at least one pack (`inventory.qty >= 1`), and a full last pack
 * is stored as `rounds: 0` so default rows stay canonical.
 */
export function splitAmmoRounds(total: number, roundsPerPack: number): AmmoStackSplit {
  const perPack = Math.max(1, roundsPerPack);
  if (total <= 0) return { qty: 0, rounds: 0 };
  const qty = Math.ceil(total / perPack);
  const rounds = total - (qty - 1) * perPack;
  return { qty, rounds: rounds === perPack ? 0 : rounds };
}
