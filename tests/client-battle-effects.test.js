// @vitest-environment jsdom
// Procedural battle effects are generated from state: burning/foggy hexes get
// an area layer, and burning/flashed tokens get attached overlays. No atlas.

import { afterEach, describe, expect, it } from 'vitest';
import { hexRender } from '../client/js/battle/hex-render.js';
import { detectEffects } from '../client/js/screens/battle-map.js';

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

  it('draws a gatherable mushroom patch on the battlefield', () => {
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
      forageables: [
        {
          id: 'forage_1',
          hex: { q: 3, r: 2 },
          itemId: 'wild_mushroom',
          qty: 1,
          gathered: false,
        },
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'forage-test',
      location: { id: 'ash_fields', type: 'waste' },
    });

    const patch = container.querySelector('.battle-forage');
    expect(patch).not.toBeNull();
    expect(patch.getAttribute('data-forage-id')).toBe('forage_1');
    expect(patch.querySelector('.battle-forage-sprite')?.getAttribute('href')).toContain(
      'wild_mushroom',
    );
    expect(patch.querySelector('.battle-forage-glow')).not.toBeNull();
  });

  it('draws a wood bundle forage prop on the battlefield', () => {
    const container = document.createElement('div');
    document.body.append(container);

    const view = hexRender(container, {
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
      forageables: [
        { id: 'forage_wood', hex: { q: 3, r: 2 }, itemId: 'wood', qty: 2, gathered: false },
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'wood-forage-test',
      location: { id: 'pine_forest', type: 'waste' },
    });

    const patch = container.querySelector('.battle-forage[data-forage-id="forage_wood"]');
    expect(patch).not.toBeNull();
    expect(patch.querySelector('.battle-forage-sprite')?.getAttribute('href')).toBe(
      '/assets/forage/wood.png',
    );
    expect(patch.querySelector('.battle-forage-marker')?.textContent).toBe('🪵');
    view.destroy();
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

  it('uses a yellow explosive telegraph with a highlighted epicenter', () => {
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
          refId: 'marauder',
          hp: 60,
          hpMax: 60,
          hex: { q: 2, r: 1 },
          pendingAbility: {
            id: 'mob_throw_grenade_f1',
            nameKey: 'item.grenade_f1.name',
            targetHex: { q: 0, r: 1 },
            radius: 1,
            resolveRound: 3,
            explosive: true,
            source: 'throwable',
            itemId: 'grenade_f1',
          },
        }),
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'explosive-telegraph-test',
      location: { id: 'zarya', type: 'waste' },
    });
    expect(container.querySelectorAll('.hex.ability-danger-explosive').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.hex.ability-danger')).toHaveLength(0);
    const epicenter = container.querySelector('.hex.ability-epicenter');
    expect(epicenter).toBeTruthy();
    expect(epicenter?.getAttribute('data-hex')).toBe('0,1');
    view.destroy();
  });

  it('maps NPC projectile metadata to grenade/molotov animation and blast', () => {
    const shooter = participant({
      id: 'mob_1',
      refId: 'marauder',
      hp: 60,
      hpMax: 60,
      hex: { q: 4, r: 2 },
    });
    const target = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 2, r: 2 },
    });
    const effects = detectEffects(
      { log: [], participants: [target, shooter] },
      {
        log: [
          {
            round: 2,
            actor: 'mob_1',
            type: 'info',
            text: 'Вы бросаете Молотов в гекс (2,2).',
            meta: {
              throw: true,
              projectile: 'molotov',
              to: { q: 2, r: 2 },
              blast: { center: { q: 2, r: 2 }, radius: 1, kind: 'grenade' },
            },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [target, shooter],
      },
    );
    expect(effects.shots).toHaveLength(1);
    expect(effects.shots[0]).toMatchObject({
      kind: 'molotov',
      explode: true,
      actor: 'mob_1',
    });
    expect(effects.blasts[0]).toMatchObject({
      center: { q: 2, r: 2 },
      radius: 1,
    });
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
    // v0.79: painted decals live in the map SVG under obstacles/tokens, not in
    // the overlay layer above them.
    const decalLayer = container.querySelector('.battle-decal-layer');
    expect(decalLayer).toBeTruthy();
    // The decal layer is part of the map SVG and is appended before tokens.
    const mapSvg = container.querySelector('.battle-map-svg');
    const token = mapSvg.querySelector('.participant');
    expect(token).toBeTruthy();
    expect(
      decalLayer.compareDocumentPosition(token) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const rocketMark = decalLayer.querySelector(
      '.fx-impact.fx-impact-rocket .fx-decal',
    );
    expect(rocketMark).toBeTruthy();
    expect(rocketMark.getAttribute('href')).toBe(
      '/assets/fx/decals/explosion_crater.png',
    );
    expect(rocketMark.classList.contains('fx-decal-explosion_crater')).toBe(true);

    view.impact({ q: 3, r: 1 }, 'bullet');
    expect(
      decalLayer.querySelector('.fx-impact-bullet .fx-decal-bullet_hole').getAttribute(
        'href',
      ),
    ).toBe('/assets/fx/decals/bullet_hole.png');

    view.blast({ q: 4, r: 1 }, 1, 'rocket');
    expect(layer.querySelectorAll('.fx-blast-cell').length).toBeGreaterThan(1);
    expect(layer.querySelector('.fx-blast-ring')).toBeTruthy();
    view.destroy();
  });
});

describe('stealth aggro overlay', () => {
  it('draws an aggro ring for unaware enemies and shrinks it when crouched', () => {
    const render = (position) => {
      const container = document.createElement('div');
      document.body.append(container);
      const view = hexRender(container, {
        map: { width: 8, height: 6, obstacles: [] },
        participants: [
          participant({
            id: 'player',
            kind: 'player',
            refId: '1',
            hp: 50,
            hpMax: 50,
            hex: { q: 0, r: 1 },
            position,
          }),
          participant({
            id: 'mob_1',
            hex: { q: 4, r: 1 },
            aware: false,
            aggroRadius: 4,
            aggroRadiusCrouch: 2,
          }),
        ],
        areas: [],
        currentActorId: 'player',
        hexSize: 28,
        seed: 'stealth-test',
        location: { id: 'pine_guard', type: 'camp' },
        context: { missionStealth: true },
      });
      const ring = container.querySelector('.aggro-ring');
      const rx = ring ? Number(ring.getAttribute('rx')) : 0;
      view.destroy();
      return { ring, rx };
    };

    const standing = render('stand');
    const crouched = render('crouch');
    expect(standing.ring).not.toBeNull();
    expect(standing.ring?.getAttribute('data-crouch')).toBe('false');
    expect(crouched.ring?.getAttribute('data-crouch')).toBe('true');
    expect(crouched.rx).toBeLessThan(standing.rx);
  });

  it('marks the ring red once the enemy is aware', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const view = hexRender(container, {
      map: { width: 8, height: 6, obstacles: [] },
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
          hex: { q: 4, r: 1 },
          aware: true,
          aggroRadius: 4,
          aggroRadiusCrouch: 2,
        }),
      ],
      areas: [],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'stealth-aware-test',
      location: { id: 'pine_guard', type: 'camp' },
      context: { missionStealth: true },
    });
    const ring = container.querySelector('.aggro-ring');
    expect(ring).not.toBeNull();
    expect(ring?.classList.contains('aware')).toBe(true);
    view.destroy();
  });
});


describe('melee effect classification', () => {
  it('marks a mob bite as melee instead of a bullet', () => {
    const player = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 0, r: 1 },
    });
    const mob = participant({
      id: 'mob_1',
      hex: { q: 1, r: 1 },
      hp: 20,
      hpMax: 20,
    });
    const effects = detectEffects(
      { log: [], participants: [player, mob] },
      {
        log: [
          {
            round: 1,
            actor: 'mob_1',
            type: 'hit',
            text: 'bite',
            meta: { shot: true, targetId: 'player', damage: 3, melee: true },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [player, mob],
      },
    );
    expect(effects.shots).toHaveLength(1);
    expect(effects.shots[0].kind).toBe('melee');
  });
});


describe('phantom damage suppression', () => {
  it('ignores an HP drop without a matching hit log', () => {
    const player = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 0, r: 1 },
    });
    const mob = participant({ id: 'mob_1', hex: { q: 1, r: 1 } });
    const wounded = { ...player, hp: 46 };
    const effects = detectEffects(
      { log: [], participants: [player, mob] },
      { log: [], participants: [wounded, mob] },
    );
    expect(effects.hits).toHaveLength(0);
  });

  it('shows a hit with 0 damage when armor fully absorbed the attack', () => {
    const player = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 0, r: 1 },
    });
    const mob = participant({ id: 'mob_1', hex: { q: 1, r: 1 } });
    const effects = detectEffects(
      { log: [], participants: [player, mob] },
      {
        log: [
          {
            round: 1,
            actor: 'mob_1',
            type: 'hit',
            text: 'bite 0 damage',
            meta: { targetId: 'player', damage: 0, melee: true },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [player, mob],
      },
    );
    expect(effects.hits).toHaveLength(1);
    expect(effects.hits[0].damage).toBe(0);
    expect(effects.hits[0].participant.id).toBe('player');
  });

  it('keeps a real hit that carries targetId and damage', () => {
    const player = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 0, r: 1 },
    });
    const mob = participant({ id: 'mob_1', hex: { q: 1, r: 1 } });
    const wounded = { ...player, hp: 46 };
    const effects = detectEffects(
      { log: [], participants: [player, mob] },
      {
        log: [
          {
            round: 1,
            actor: 'mob_1',
            type: 'hit',
            text: 'bite 4 damage',
            meta: { targetId: 'player', damage: 4, melee: true },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [wounded, mob],
      },
    );
    expect(effects.hits).toHaveLength(1);
    expect(effects.hits[0].damage).toBe(4);
  });
});


describe('damage attribution', () => {
  it('does not attribute a mob own attack to the mob when its HP also dropped', () => {
    const player = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 0, r: 1 },
      characterName: 'Странник',
    });
    const mob = participant({ id: 'mob_1', hex: { q: 1, r: 1 }, hp: 20, hpMax: 20 });
    const woundedPlayer = { ...player, hp: 46 };
    const woundedMob = { ...mob, hp: 18 };
    const effects = detectEffects(
      { log: [], participants: [player, mob] },
      {
        log: [
          {
            round: 3,
            actor: 'mob_1',
            type: 'hit',
            text: 'Трубный грызун попадает в вас — 4 урона.',
            meta: { shot: true, targetId: 'player', damage: 4, melee: true },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [woundedPlayer, woundedMob],
      },
    );
    expect(effects.hits).toHaveLength(1);
    expect(effects.hits[0].participant.id).toBe('player');
    expect(effects.hits[0].damage).toBe(4);
  });
});


describe('melee miss classification', () => {
  it('marks a missed rat bite as melee so it never plays a gunshot', () => {
    const player = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 0, r: 1 },
    });
    const mob = participant({ id: 'mob_1', hex: { q: 1, r: 1 } });
    const effects = detectEffects(
      { log: [], participants: [player, mob] },
      {
        log: [
          {
            round: 1,
            actor: 'mob_1',
            type: 'miss',
            text: 'rat misses',
            meta: { shot: true, targetId: 'player', melee: true },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [player, mob],
      },
    );
    expect(effects.shots).toHaveLength(1);
    expect(effects.shots[0].kind).toBe('melee');
  });
});

describe('melee hit classification', () => {
  it('marks an impact with meta.melee and keeps its actor', () => {
    const player = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 0, r: 1 },
      characterName: 'Странник',
    });
    const mob = participant({ id: 'mob_1', hex: { q: 1, r: 1 }, hp: 20, hpMax: 20 });
    const woundedPlayer = { ...player, hp: 46 };
    const effects = detectEffects(
      { log: [], participants: [player, mob] },
      {
        log: [
          {
            round: 2,
            actor: 'mob_1',
            type: 'hit',
            text: 'Трубный грызун попадает в вас — 4 урона.',
            meta: { shot: true, targetId: 'player', damage: 4, melee: true },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [woundedPlayer, mob],
      },
    );
    expect(effects.hits).toHaveLength(1);
    expect(effects.hits[0].melee).toBe(true);
    expect(effects.hits[0].meleeActor).toBe('mob_1');
  });
});

describe('v1.07 robot laser telegraph and beam classification', () => {
  it('marks every hex in the pending line path and draws the telegraph line', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const path = [
      { q: 3, r: 2 },
      { q: 2, r: 2 },
      { q: 1, r: 2 },
    ];
    const view = hexRender(container, {
      map: { width: 6, height: 4, obstacles: [] },
      participants: [
        participant({
          id: 'player',
          kind: 'player',
          refId: '1',
          hp: 50,
          hpMax: 50,
          hex: { q: 1, r: 2 },
        }),
        participant({
          id: 'mob_1',
          refId: 'robot_stm32',
          hp: 46,
          hpMax: 46,
          hex: { q: 4, r: 2 },
          pendingAbility: {
            id: 'laser',
            nameKey: 'ability.mob.laser.name',
            targetHex: { q: 1, r: 2 },
            resolveRound: 2,
            shape: 'line',
            path,
            axis: path,
            width: 0,
          },
        }),
      ],
      currentActorId: 'player',
      hexSize: 28,
      seed: 'laser-telegraph-test',
      location: { id: 'rusty_factory', type: 'ruins' },
    });

    const line = container.querySelector('.laser-telegraph');
    expect(line).toBeTruthy();
    expect(line.getAttribute('data-participant')).toBe('mob_1');
    for (const hex of path) {
      const poly = container.querySelector(`.hex[data-hex="${hex.q},${hex.r}"]`);
      expect(poly?.classList.contains('ability-danger'), `${hex.q},${hex.r}`).toBe(true);
    }
    view.destroy();
  });

  it('maps laser hit/miss entries to laser projectiles including the short beam', () => {
    const shooter = participant({
      id: 'mob_1',
      refId: 'robot_stm32',
      hp: 46,
      hpMax: 46,
      hex: { q: 4, r: 2 },
    });
    const target = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 2, r: 2 },
    });
    const effects = detectEffects(
      { log: [], participants: [target, shooter] },
      {
        log: [
          {
            round: 2,
            actor: 'mob_1',
            type: 'hit',
            text: 'laser',
            meta: { targetId: 'player', damage: 8, abilityId: 'laser', laser: 'full' },
            createdAt: new Date().toISOString(),
          },
          {
            round: 3,
            actor: 'mob_1',
            type: 'miss',
            text: 'short beam miss',
            meta: { shot: true, targetId: 'player', laser: 'short' },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [target, shooter],
      },
    );
    expect(effects.shots).toHaveLength(2);
    expect(effects.shots[0].kind).toBe('laser');
    expect(effects.shots[0].to).toEqual({ q: 2, r: 2 });
    expect(effects.shots[1].kind).toBe('laser');
    expect(effects.shots[1].to).toEqual({ q: 2, r: 2 });
  });
});

describe('crate/forage loot popup', () => {
  it('shows a loot float from a fresh crate_opened log entry', () => {
    const player = participant({
      id: 'player',
      kind: 'player',
      refId: '1',
      hp: 50,
      hpMax: 50,
      hex: { q: 3, r: 4 },
    });
    const effects = detectEffects(
      { log: [], participants: [player] },
      {
        log: [
          {
            round: 1,
            actor: 'player',
            type: 'info',
            text: 'Открыт ящик: аптечка ×1.',
            meta: { crateId: 1, itemId: 'medkit', qty: 1 },
            createdAt: new Date().toISOString(),
          },
        ],
        participants: [player],
      },
    );
    expect(effects.loot).toHaveLength(1);
    expect(effects.loot[0].hex).toEqual({ q: 3, r: 4 });
    expect(effects.loot[0].text).toContain('+1');
    expect(effects.loot[0].text).toContain('item.medkit.name');
  });

  it('does not float loot for old entries or entries without qty', () => {
    const player = participant({ id: 'player', kind: 'player', refId: '1', hex: { q: 0, r: 0 } });
    const entry = {
      round: 1,
      actor: 'player',
      type: 'info',
      text: 'Открыт ящик.',
      meta: { crateId: 1, itemId: 'medkit', qty: 2 },
      createdAt: new Date().toISOString(),
    };
    // Both snapshots already contain the entry — not a fresh diff.
    const effects = detectEffects(
      { log: [entry], participants: [player] },
      { log: [entry], participants: [player] },
    );
    expect(effects.loot).toHaveLength(0);
    // A barrier throw carries itemId but no qty — no loot float.
    const effects2 = detectEffects(
      { log: [], participants: [player] },
      {
        log: [
          { round: 1, actor: 'player', type: 'info', text: 'Барьер.', meta: { itemId: 'scrap_wall' }, createdAt: new Date().toISOString() },
        ],
        participants: [player],
      },
    );
    expect(effects2.loot).toHaveLength(0);
  });
});
