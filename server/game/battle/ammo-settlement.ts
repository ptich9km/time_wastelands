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
  // v0.21: per-item pools are authoritative when present, so AP rounds are
  // deducted from their own packs instead of the first medium-caliber pack.
  // Legacy/manual states that only mutate `ammoPools` fall through to the
  // caliber branch below.
  const perItemMatchesCaliber = (): boolean => {
    if (!player?.ammoPoolsByItem || !player.ammoStart || !player.ammoPools) return false;
    const sums = new Map<string, number>();
    for (const row of player.ammoStart) {
      const ammo = items.find((item) => item.id === row.itemId);
      if (!ammo || ammo.type !== 'ammo') continue;
      sums.set(
        ammo.ammoType,
        (sums.get(ammo.ammoType) ?? 0) +
          (player.ammoPoolsByItem[row.itemId] ?? 0),
      );
    }
    for (const [caliber, sum] of sums) {
      if (sum !== (player.ammoPools[caliber] ?? 0)) return false;
    }
    return true;
  };

  if (player?.ammoPoolsByItem && player.ammoStart && perItemMatchesCaliber()) {
    const initialByItem = new Map<string, number>();
    const rowsByItem = new Map<string, typeof player.ammoStart>();
    for (const row of player.ammoStart) {
      initialByItem.set(row.itemId, (initialByItem.get(row.itemId) ?? 0) + row.rounds);
      if (!rowsByItem.has(row.itemId)) rowsByItem.set(row.itemId, []);
      rowsByItem.get(row.itemId)!.push(row);
    }
    let drained = false;
    for (const [itemId, initial] of initialByItem) {
      const spent = Math.max(0, initial - (player.ammoPoolsByItem[itemId] ?? 0));
      if (spent <= 0) continue;
      let left = spent;
      for (const row of rowsByItem.get(itemId) ?? []) {
        if (left <= 0) break;
        const ammo = items.find((item) => item.id === row.itemId);
        if (!ammo || ammo.type !== 'ammo') continue;
        const taken = Math.min(left, row.rounds);
        const keep = row.rounds - taken;
        const split = splitAmmoRounds(keep, ammo.charges);
        setItemRounds(db, row.inventoryId, split.qty, split.rounds);
        left -= taken;
      }
      if (left > 0) drained = true;
    }
    return { drained };
  }

  // v0.5-fix: a battle keeps live pools for every caliber and a snapshot of
  // the starting rows. Consumption is deducted from those rows only, so loot
  // of the same caliber picked up during the fight is never overwritten.
  if (player?.ammoPools && player.ammoStart) {
    const startByType = new Map<string, typeof player.ammoStart>();
    const initialByType = new Map<string, number>();
    for (const row of player.ammoStart) {
      const ammo = items.find((item) => item.id === row.itemId);
      if (!ammo || ammo.type !== 'ammo') continue;
      if (!startByType.has(ammo.ammoType)) startByType.set(ammo.ammoType, []);
      startByType.get(ammo.ammoType)!.push(row);
      initialByType.set(
        ammo.ammoType,
        (initialByType.get(ammo.ammoType) ?? 0) + row.rounds,
      );
    }

    let drained = false;
    for (const [ammoType, initial] of initialByType) {
      const spent = Math.max(0, initial - (player.ammoPools[ammoType] ?? 0));
      if (spent <= 0) continue;
      let left = spent;
      for (const row of startByType.get(ammoType) ?? []) {
        if (left <= 0) break;
        const ammo = items.find((item) => item.id === row.itemId);
        if (!ammo || ammo.type !== 'ammo') continue;
        const taken = Math.min(left, row.rounds);
        const keep = row.rounds - taken;
        const split = splitAmmoRounds(keep, ammo.charges);
        setItemRounds(db, row.inventoryId, split.qty, split.rounds);
        left -= taken;
      }
      if (left > 0) drained = true;
    }
    return { drained };
  }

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
