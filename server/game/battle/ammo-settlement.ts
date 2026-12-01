// v0.5-fix: post-battle ammo settlement.
//
// Inventory keeps whole packs in `qty` and the rounds left in the opened pack
// in `rounds`. The old code removed a whole pack as soon as one round was
// fired, so a 10-round purchase could vanish after a three-shot fight. This
// module writes the exact remaining rounds back instead.

import type Database from 'better-sqlite3';
import type { Item } from '../../schemas/items';
import type { Participant } from './state';
import { getInventory, removeItem, setItemRounds } from '../../db/inventory-repo';
import { ammoRoundCount, splitAmmoRounds } from '../items/ammo';

export interface AmmoSettlement {
  /** True when the pool could not cover the shots and the ammo ran out. */
  drained: boolean;
}

export function settleAmmoAfterBattle(
  db: Database.Database,
  player: Participant | undefined,
  weapon: Item | undefined,
  items: Item[],
): AmmoSettlement {
  if (weapon?.type !== 'weapon' || weapon.charges === undefined || !weapon.ammoType) {
    return { drained: false };
  }
  const ammoRows = getInventory(db).filter((row) => {
    if (row.equippedSlot !== null) return false;
    const item = items.find((i) => i.id === row.itemId);
    return item?.type === 'ammo' && item.ammoType === weapon.ammoType;
  });
  const honest = player?.ammoReserve !== undefined && player?.ammoTotal !== undefined;

  if (!honest) {
    // Legacy/manual fixtures count the inventory qty as rounds.
    const spent = Math.max(0, weapon.charges - (player?.weaponCharges ?? weapon.charges));
    let left = spent;
    for (const row of ammoRows) {
      if (left <= 0) break;
      const taken = Math.min(left, row.qty);
      removeItem(db, row.id, taken);
      left -= taken;
    }
    return { drained: left > 0 };
  }

  const remaining = Math.min(
    player.ammoTotal!,
    Math.max(0, (player.weaponCharges ?? 0) + player.ammoReserve!),
  );
  const spent = Math.max(0, player.ammoTotal! - remaining);
  if (spent === 0) return { drained: false };

  let left = remaining;
  for (const row of ammoRows) {
    const ammo = items.find((i) => i.id === row.itemId);
    const perPack = Math.max(1, ammo?.type === 'ammo' ? ammo.charges : 1);
    const rowTotal = ammoRoundCount(row, perPack);
    const keep = Math.min(rowTotal, left);
    left -= keep;
    const split = splitAmmoRounds(keep, perPack);
    setItemRounds(db, row.id, split.qty, split.rounds);
  }
  return { drained: remaining === 0 };
}
