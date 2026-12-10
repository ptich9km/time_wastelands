// v0.47: Bubble materialization. The strategic layer owns the controller, but
// the local screens, shops and actors must read the same value. This helper is
// the single bridge; fall back to the static world.json value until the
// strategic table is seeded.

import type Database from 'better-sqlite3';
import type { Location } from '../../schemas/world';
import { getLocationStrategy } from '../../db/strategy-repo';

export function effectiveControllerId(
  db: Database.Database,
  location: Location,
): string | null {
  const strategy = getLocationStrategy(db, location.id);
  if (strategy) return strategy.controllerId;
  return location.controllingFaction ?? null;
}

export function effectiveLocationControl(
  db: Database.Database,
  location: Location,
): { controllerId: string | null; garrison: number; unrest: number } {
  const strategy = getLocationStrategy(db, location.id);
  return {
    controllerId: strategy ? strategy.controllerId : location.controllingFaction ?? null,
    garrison: strategy?.garrison ?? 0,
    unrest: strategy?.unrest ?? 0,
  };
}
