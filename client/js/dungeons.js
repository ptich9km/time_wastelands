// v0.2-C2b: client-side dungeon catalog.
//
// The server validates every dungeon action against data/dungeons.json, but the
// static client has no endpoint that exposes the catalog (GET /api/dungeon/current
// only knows about an already active run). This module mirrors the two entries
// needed to render the entry button, the room progress and the room list.
// Keep it in sync with data/dungeons.json when a dungeon is added (v0.2-C2c).

export const DUNGEONS = [
  {
    id: 'deep_mine_dungeon',
    locationId: 'mine_entrance',
    minLevel: 2,
    nameKey: 'dungeon.deep_mine.name',
    descriptionKey: 'dungeon.deep_mine.desc',
    rooms: [
      { type: 'combat', nameKey: 'dungeon.deep_mine.room.1' },
      { type: 'combat', nameKey: 'dungeon.deep_mine.room.2' },
      { type: 'boss', nameKey: 'dungeon.deep_mine.boss' },
    ],
  },
  {
    id: 'institute_9_dungeon',
    locationId: 'rotten_hollow',
    minLevel: 4,
    nameKey: 'dungeon.institute_9.name',
    descriptionKey: 'dungeon.institute_9.desc',
    rooms: [
      { type: 'combat', nameKey: 'dungeon.institute_9.room.1' },
      { type: 'combat', nameKey: 'dungeon.institute_9.room.2' },
      { type: 'boss', nameKey: 'dungeon.institute_9.boss' },
    ],
  },
];

export function getDungeonDef(dungeonId) {
  return DUNGEONS.find((dungeon) => dungeon.id === dungeonId) ?? null;
}

export function dungeonsAt(locationId) {
  return DUNGEONS.filter((dungeon) => dungeon.locationId === locationId);
}
