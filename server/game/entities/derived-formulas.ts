// Pure derived-stat formulas shared by player characters and NPCs.
// Kept separate from character.ts so schema validation and NPC helpers can use
// them without pulling in the database layer.

export function calcHpMax(end: number): number {
  return 50 + 5 * end;
}

export function calcApMax(end: number): number {
  return 15 + 2 * end;
}
