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
  it('draws a mine loot crate differently from wooden obstacles', () => {
    const container = document.createElement('div');
    document.body.append(container);

    hexRender(container, {
      map: { width: 5, height: 5, obstacles: [] },
      participants: [
        participant({
          id: 'player',
          kind: 'player',
          refId: '1',
          hp: 50,
          hpMax: 50,
          hex: { q: 0, r: 1 },
        }),
      ],
      areas: [],
      crates: [
        { id: 'crate_1', hex: { q: 3, r: 2 }, itemId: 'scrap_metal', qty: 2, opened: false },
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'crate-test',
      location: { id: 'deep_mine_dungeon', type: 'mine' },
    });

    const crate = container.querySelector('.battle-crate');
    expect(crate).not.toBeNull();
    expect(crate?.querySelector('.battle-crate-glow')).not.toBeNull();
    expect(crate?.querySelector('.battle-crate-marker')?.textContent).toBe('✦');
    expect(
      crate?.querySelector('.battle-crate-sprite')?.getAttribute('href'),
    ).toContain('crate_metal');
  });

  it('sizes the damage layer to the full wide field', () => {
    const container = document.createElement('div');
    document.body.append(container);

    const view = hexRender(container, {
      map: { width: 32, height: 16, obstacles: [] },
      participants: [
        participant({
          id: 'player',
          kind: 'player',
          refId: '1',
          hp: 50,
          hpMax: 50,
          hex: { q: 0, r: 1 },
        }),
      ],
      areas: [],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'wide-damage-test',
      location: { id: 'ash_road', type: 'road' },
    });

    const mapView = container.querySelector('.battle-map-view');
    const layer = container.querySelector('.battle-floating-layer');
    expect(mapView.style.maxWidth).toBe('none');
    expect(mapView.style.width).not.toBe('');
    expect(layer.style.width).toBe(mapView.style.width);
    expect(layer.style.height).toBe(mapView.style.height);

    view.floatingLabel({ q: 31, r: 15 }, '17', 'damage-number');
    const label = layer.querySelector('.damage-number');
    expect(label?.textContent).toBe('17');
    expect(label?.style.left).toBeTruthy();

    // v0.56: every token gets a contact shadow that moves with its group.
    expect(container.querySelectorAll('.token-shadow')).toHaveLength(1);

    view.destroy();
  });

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

  it('draws projectiles, ground marks and one-hex blast overlays', () => {
    const container = document.createElement('div');
    document.body.append(container);

    const view = hexRender(container, {
      map: { width: 6, height: 4, obstacles: [] },
      participants: [
        participant({
          id: 'player',
          kind: 'player',
          refId: '1',
          hp: 50,
          hpMax: 50,
          hex: { q: 0, r: 1 },
        }),
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'projectile-test',
      location: { id: 'zarya', type: 'waste' },
    });

    const layer = container.querySelector('.battle-fx-layer');
    expect(layer).toBeTruthy();
    view.tracer({ q: 0, r: 1 }, { q: 4, r: 1 }, 'rocket');
    expect(layer.querySelector('.fx-tracer.fx-tracer-rocket')).toBeTruthy();
    expect(layer.querySelector('.fx-projectile')).toBeTruthy();
    expect(layer.querySelector('.fx-projectile-sprite')?.getAttribute('href')).toContain(
      '/assets/fx/projectiles/rocket_1.png',
    );

    view.impact({ q: 4, r: 1 }, 'rocket');
    expect(layer.querySelector('.fx-impact.fx-impact-rocket .fx-scorch')).toBeTruthy();

    view.blast({ q: 4, r: 1 }, 1, 'rocket');
    expect(layer.querySelectorAll('.fx-blast-cell').length).toBeGreaterThan(1);
    expect(layer.querySelector('.fx-blast-ring')).toBeTruthy();
    view.destroy();
  });
});
