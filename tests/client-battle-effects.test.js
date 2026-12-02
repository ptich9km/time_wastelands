// @vitest-environment jsdom
// Procedural battle effects are generated from state: burning/foggy hexes get
// an area layer, and burning/flashed tokens get attached overlays. No atlas.

import { afterEach, describe, expect, it } from 'vitest';
import { hexRender } from '../client/js/battle/hex-render.js';

afterEach(() => {
  document.body.innerHTML = '';
});

function participant(overrides) {
  return {
    kind: 'mob',
    refId: 'pipe_rat',
    hp: 20,
    hpMax: 20,
    hex: { q: 1, r: 0 },
    position: 'stand',
    facing: 0,
    effects: [],
    equipment: { weaponId: null, armor: {} },
    ...overrides,
  };
}

describe('procedural battle effect layer', () => {
  it('draws fire and smoke areas plus burning and flashed tokens', () => {
    const container = document.createElement('div');
    document.body.append(container);

    const view = hexRender(container, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [
        participant({
          id: 'player',
          kind: 'player',
          refId: '1',
          hp: 50,
          hpMax: 50,
          hex: { q: 0, r: 1 },
          effects: [
            { id: 'molotov', kind: 'burn', ttlRounds: 2, payload: { damagePerRound: 3 } },
          ],
        }),
        participant({
          id: 'mob_1',
          hp: 20,
          hex: { q: 1, r: 1 },
          effects: [
            {
              id: 'flare_flare_pistol',
              kind: 'flash',
              ttlRounds: 1,
              payload: { hitPenalty: 20, stunRounds: 1 },
            },
          ],
        }),
      ],
      areas: [
        {
          id: 'molotov',
          kind: 'burn',
          center: { q: 1, r: 1 },
          radius: 0,
          ttlRounds: 2,
          damagePerRound: 3,
        },
        {
          id: 'smoke_grenade',
          kind: 'smoke',
          center: { q: 2, r: 1 },
          radius: 1,
          ttlRounds: 2,
        },
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'effects-test',
      location: { id: 'zarya', type: 'waste' },
    });

    expect(container.querySelectorAll('.area-fx-burn')).toHaveLength(1);
    expect(container.querySelectorAll('.area-fx-smoke').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.token-fx-burn')).toHaveLength(1);
    expect(container.querySelectorAll('.token-fx-flash')).toHaveLength(1);
    expect(container.querySelectorAll('.flash-spark')).toHaveLength(3);
    expect(container.querySelectorAll('.burn-flame').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.smoke-puff').length).toBeGreaterThan(0);

    view.destroy();
  });

  it('marks the hexes of a telegraphed enemy slam', () => {
    const container = document.createElement('div');
    document.body.append(container);

    const view = hexRender(container, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [
        participant({
          id: 'player',
          kind: 'player',
          refId: '1',
          hp: 50,
          hpMax: 50,
          hex: { q: 0, r: 1 },
        }),
        participant({
          id: 'mob_1',
          refId: 'rust_hulk',
          hp: 40,
          hpMax: 90,
          hex: { q: 2, r: 1 },
          pendingAbility: {
            id: 'slam',
            nameKey: 'ability.mob.slam.name',
            targetHex: { q: 0, r: 1 },
            radius: 1,
            resolveRound: 2,
          },
        }),
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'telegraph-test',
      location: { id: 'zarya', type: 'waste' },
    });

    expect(container.querySelectorAll('.hex.ability-danger').length).toBeGreaterThan(0);
    view.destroy();
  });

  it('uses a green support area for a telegraphed heal', () => {
    const container = document.createElement('div');
    document.body.append(container);

    const view = hexRender(container, {
      map: { width: 4, height: 3, obstacles: [] },
      participants: [
        participant({
          id: 'player',
          kind: 'player',
          refId: '1',
          hp: 50,
          hpMax: 50,
          hex: { q: 0, r: 1 },
        }),
        participant({
          id: 'mob_1',
          refId: 'spore_priest',
          hp: 60,
          hpMax: 60,
          hex: { q: 2, r: 1 },
          pendingAbility: {
            id: 'spore_mend',
            nameKey: 'ability.mob.spore_mend.name',
            targetHex: { q: 2, r: 1 },
            radius: 2,
            resolveRound: 2,
            harmless: true,
          },
        }),
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'support-telegraph-test',
      location: { id: 'zarya', type: 'waste' },
    });

    expect(container.querySelectorAll('.hex.ability-support').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.hex.ability-danger')).toHaveLength(0);
    view.destroy();
  });
});
