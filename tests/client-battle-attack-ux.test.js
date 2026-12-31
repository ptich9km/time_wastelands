// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

const mocks = vi.hoisted(() => ({
  hex: null,
  sent: [],
  responses: [],
  initialState: null,
  socket: null,
}));

vi.mock('../client/js/i18n.js', () => ({
  t: (key) => key,
  getLang: () => 'ru',
}));

vi.mock('../client/js/audio.js', () => ({
  audio: {
    isMuted: () => true,
    toggleMuted: vi.fn(),
    playCrit: vi.fn(),
    playHit: vi.fn(),
    playMiss: vi.fn(),
    playDeath: vi.fn(),
    playHeal: vi.fn(),
    playStance: vi.fn(),
    playReload: vi.fn(),
    playWeaponFire: vi.fn(),
    playWeaponReload: vi.fn(),
  },
}));

vi.mock('../client/js/api.js', () => ({
  getBattle: vi.fn(async () => ({ status: 200, data: null })),
  getAbilities: vi.fn(async () => ({ status: 200, data: { abilities: [], available: false, cooldowns: {} } })),
  getBattleHighlight: vi.fn(async () => ({ status: 200, data: { los: ['1,0'] } })),
  getCharacter: vi.fn(async () => ({ status: 200, data: null })),
  getInventory: vi.fn(async () => ({
    status: 200,
    data: { items: [{ item: { id: 'rusty_pipe', type: 'weapon', burst: 1 } }] },
  })),
  getWorld: vi.fn(async () => ({ status: 200, data: null })),
  postBattleAbandon: vi.fn(async () => ({ status: 200, data: null })),
  postBattleActions: vi.fn(async () => ({ status: 200, data: { ok: true, state: null } })),
}));

vi.mock('../client/js/battle/hex-render.js', () => ({
  hexRender: (_container, params) => {
    mocks.hex = params;
    return {
      update: vi.fn(),
      destroy: vi.fn(),
      animateHex: vi.fn(),
      floatingLabel: vi.fn(),
      animateStance: vi.fn(),
      animateDeath: vi.fn(),
      playPlayerClip: vi.fn(),
      resetPlayerClip: vi.fn(),
    };
  },
}));

vi.mock('../client/js/screens/battle-result.js', () => ({
  showBattleResult: vi.fn(() => ({ destroy: vi.fn() })),
}));

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;

  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.OPEN;
    mocks.socket = this;
    setTimeout(() => {
      this.onopen?.();
      if (mocks.initialState) {
        this.onmessage({ data: JSON.stringify({ type: 'state', state: mocks.initialState }) });
      }
    }, 0);
  }

  send(raw) {
    const message = JSON.parse(raw);
    if (message.type === 'ping') return;
    mocks.sent.push(message.action);
    const state = mocks.responses.shift();
    if (state) this.onmessage({ data: JSON.stringify({ type: 'update', state }) });
  }

  close() {
    this.readyState = 3;
  }
}

function makeState(ap, mobHp) {
  return {
    status: 'active',
    round: 1,
    currentActorId: 'player',
    map: { width: 3, height: 3, obstacles: [] },
    log: [],
    participants: [
      {
        id: 'player',
        kind: 'player',
        characterName: 'Hero',
        level: 3,
        hp: 50,
        hpMax: 50,
        ap,
        apMax: 21,
        position: 'stand',
        hex: { q: 0, r: 0 },
        facing: 'e',
        effects: [],
        equipment: { weaponId: 'rusty_pipe', armor: {} },
      },
      {
        id: 'mob_1',
        kind: 'mob',
        mobNameKey: 'mob.pipe_rat.name',
        mobLevel: 2,
        hp: mobHp,
        hpMax: 20,
        ap: 0,
        apMax: 0,
        position: 'stand',
        hex: { q: 1, r: 0 },
        facing: 'w',
        effects: [],
        equipment: { weaponId: null, armor: {} },
      },
    ],
  };
}

beforeEach(() => {
  mocks.hex = null;
  mocks.sent.length = 0;
  mocks.responses.length = 0;
  mocks.initialState = null;
  mocks.socket = null;
  vi.stubGlobal('WebSocket', FakeWebSocket);
  document.body.replaceChildren();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('battle attack UX', () => {
  it('moves to an empty hex on a direct click without entering move mode', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    const initial = makeState(21, 20);
    initial.participants[0].hex = { q: 0, r: 0 };
    initial.participants[1].hex = { q: 2, r: 0 };
    const moved = JSON.parse(JSON.stringify(initial));
    moved.participants[0].hex = { q: 1, r: 0 };
    mocks.initialState = initial;
    mocks.responses.push(moved);
    api.getBattleHighlight.mockResolvedValueOnce({
      status: 200,
      data: { reachable: ['1,0'] },
    });
    // v1.99: the initial state also syncs the HoMM3 reach shading, so the
    // click itself needs a second highlight answer.
    api.getBattleHighlight.mockResolvedValueOnce({
      status: 200,
      data: { reachable: ['1,0'] },
    });

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(api.getBattleHighlight).toHaveBeenCalledWith('battle-1', 'move');
    // v1.99.7: even a one-hex walk goes as a single movePath action.
    expect(mocks.sent).toContainEqual({ type: 'movePath', path: [{ q: 1, r: 0 }] });
  });

  it('v1.99.7: a multi-hex click sends one batched movePath action', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    const initial = makeState(21, 20);
    initial.participants[0].hex = { q: 0, r: 0 };
    initial.participants[1].hex = { q: 2, r: 2 };
    const moved = JSON.parse(JSON.stringify(initial));
    moved.participants[0].hex = { q: 2, r: 0 };
    moved.participants[0].moveSeq = 1;
    mocks.initialState = initial;
    mocks.responses.push(moved);
    api.getBattleHighlight.mockResolvedValueOnce({
      status: 200,
      data: { reachable: ['1,0', '2,0'] },
    });
    api.getBattleHighlight.mockResolvedValueOnce({
      status: 200,
      data: { reachable: ['1,0', '2,0'] },
    });

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    mocks.hex.onHexClick({ q: 2, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 800));

    // Exactly one WS action for the whole walk — no per-step round trips.
    expect(mocks.sent).toEqual([{ type: 'movePath', path: [{ q: 1, r: 0 }, { q: 2, r: 0 }] }]);
  });

  it('renders the L0 compositing layers and picks the biome', async () => {
    const api = await import('../client/js/api.js');
    api.getWorld.mockResolvedValueOnce({
      status: 200,
      data: { locations: [{ id: 'ash_road', type: 'road', art: {} }] },
    });
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    const initial = makeState(21, 20);
    initial.context = { locationId: 'ash_road' };
    mocks.initialState = initial;

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const grade = container.querySelector('.battle-grade');
    expect(grade).toBeTruthy();
    for (const layer of [
      'battle-grade-tint',
      'battle-atmo',
      'battle-vignette',
      'battle-grain',
      'battle-impact',
    ]) {
      expect(grade?.querySelector(`.${layer}`)).toBeTruthy();
    }
    const shell = /** @type {HTMLElement} */ (container.querySelector('.battle-map-shell'));
    expect(shell.dataset.biome).toBe('dust');
    expect(shell.dataset.atmo).toBe('dust');
  });

  it('leaves shoot mode after closing the weapon panel so clicks move again', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    const initial = makeState(21, 20);
    mocks.initialState = initial;
    api.getBattleHighlight.mockResolvedValue({
      status: 200,
      data: { reachable: ['0,1'], los: [] },
    });

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Clicking the rat enters shoot mode and opens the zone picker.
    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.querySelector('.battle-zones').hidden).toBe(false);

    // Support panels cancel that mode; closing the weapon list must not leave
    // the map in shoot mode.
    const weaponBtn = [...container.querySelectorAll('.battle-btn')].find(
      (btn) => btn.dataset.action === 'weapon',
    );
    weaponBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    container.querySelector('.battle-item-close').click();

    const moved = makeState(19, 20);
    moved.participants[0].hex = { q: 0, r: 1 };
    mocks.responses.push(moved);
    mocks.hex.onHexClick({ q: 0, r: 1 });
    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(mocks.sent).toContainEqual({ type: 'movePath', path: [{ q: 0, r: 1 }] });
  });

  it('leaves shoot mode after closing the zone picker so clicks move again', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    const initial = makeState(21, 20);
    mocks.initialState = initial;
    api.getBattleHighlight.mockResolvedValue({
      status: 200,
      data: { reachable: ['0,1'], los: [] },
    });

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const zones = container.querySelector('.battle-zones');
    expect(zones.hidden).toBe(false);
    expect(container.querySelector('.battle-map-shell').dataset.mode).toBe('shoot');

    zones.querySelector('.battle-zone-cancel').click();
    expect(zones.hidden).toBe(true);
    expect(container.querySelector('.battle-map-shell').dataset.mode).toBe('idle');

    const moved = makeState(19, 20);
    moved.participants[0].hex = { q: 0, r: 1 };
    mocks.responses.push(moved);
    mocks.hex.onHexClick({ q: 0, r: 1 });
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(mocks.sent).toContainEqual({ type: 'movePath', path: [{ q: 0, r: 1 }] });
  });

  it('opens a crate on an adjacent hex instead of moving onto it', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    const initial = makeState(21, 20);
    initial.participants[0].hex = { q: 0, r: 0 };
    initial.participants[1].hex = { q: 2, r: 0 };
    initial.crates = [
      { id: 'crate_1', hex: { q: 1, r: 0 }, itemId: 'scrap_metal', qty: 2, opened: false },
    ];
    mocks.initialState = initial;

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mocks.hex.crates).toHaveLength(1);
    expect(mocks.hex.crates[0]).toMatchObject({
      id: 'crate_1',
      hex: { q: 1, r: 0 },
    });

    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mocks.sent).toContainEqual({ type: 'openCrate', crateId: 'crate_1' });
  });

  it('opens the psi panel and sends an ability action to the clicked mob', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    api.getAbilities.mockResolvedValueOnce({
      status: 200,
      data: {
        available: true,
        psi: 40,
        psiMax: 60,
        cooldowns: {},
        abilities: [
          {
            id: 'pyrokinesis',
            nameKey: 'ability.pyrokinesis.name',
            descriptionKey: 'ability.pyrokinesis.desc',
            icon: '🔥',
            targeting: 'participant',
            costAp: 8,
            costPsi: 10,
            range: 6,
            cooldownRounds: 2,
          },
        ],
      },
    });
    const initial = makeState(21, 20);
    initial.participants[0].psi = 40;
    initial.participants[0].psiMax = 60;
    initial.participants[0].abilityCooldowns = {};
    mocks.initialState = initial;
    mocks.responses.push(makeState(13, 20));

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    // v1.97: ability slot 4 arms the ability directly, no picker panel.
    const abilityBtn = container.querySelector('.battle-quick-slot[data-quick-slot="4"]');
    expect(abilityBtn.disabled).toBe(false);
    abilityBtn.click();

    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.sent).toContainEqual({
      type: 'useAbility',
      abilityId: 'pyrokinesis',
      targetId: 'mob_1',
    });
  });

  it('sends a hex ability only after the second click on the same hex', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    api.getAbilities.mockResolvedValueOnce({
      status: 200,
      data: {
        available: true,
        psi: 60,
        psiMax: 60,
        cooldowns: {},
        abilities: [
          {
            id: 'supernova',
            nameKey: 'ability.supernova.name',
            descriptionKey: 'ability.supernova.desc',
            icon: '*',
            source: 'psi',
            targeting: 'hex',
            costAp: 8,
            costPsi: 16,
            range: 5,
            radius: 1,
            cooldownRounds: 3,
          },
        ],
      },
    });
    const initial = makeState(21, 20);
    initial.participants[0].psi = 60;
    initial.participants[0].psiMax = 60;
    initial.participants[0].abilityCooldowns = {};
    mocks.initialState = initial;
    mocks.sent.length = 0;
    mocks.responses.push(makeState(13, 20));

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    // v1.97: the hex ability arms directly from dock slot 4.
    const abilityBtn = container.querySelector('.battle-quick-slot[data-quick-slot="4"]');
    abilityBtn.click();

    mocks.hex.onHexClick({ q: 2, r: 0 });
    expect(mocks.sent.filter((entry) => entry.type === 'useAbility')).toHaveLength(0);

    mocks.hex.onHexClick({ q: 2, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.sent).toContainEqual({
      type: 'useAbility',
      abilityId: 'supernova',
      to: { q: 2, r: 0 },
    });
  });

  it('queues actions in tactical mode and submits them as one batch', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    mocks.initialState = makeState(21, 20);
    mocks.sent.length = 0;
    const nextState = makeState(21, 20);
    api.postBattleActions.mockResolvedValueOnce({
      status: 200,
      data: { ok: true, state: nextState },
    });

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const tacticalBtn = container.querySelector('.battle-card-tool[data-action="tactical"]');
    tacticalBtn.click();

    const aimBtn = [...container.querySelectorAll('.battle-btn')].find(
      (btn) => btn.dataset.action === 'aim',
    );
    aimBtn.click();
    expect(container.querySelectorAll('.battle-plan-chip')).toHaveLength(1);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u' }));
    expect(container.querySelectorAll('.battle-plan-chip')).toHaveLength(0);

    aimBtn.click();
    // v1.96.2: end turn moved to slot 7 after the food slot.
    const endTurnBtn = container.querySelector('.battle-quick-slot[data-quick-slot="7"]');
    expect(endTurnBtn.title).toContain('ui.battle.button.end_turn');
    endTurnBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.postBattleActions).toHaveBeenCalledWith(
      'battle-1',
      [{ type: 'aim' }, { type: 'endTurn' }],
      'ru',
    );
  });

  it('renders the battle board, grouped commands and log tabs', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);
    const initialState = makeState(21, 20);
    initialState.context = { missionWave: 1, missionWaveTotal: 3 };
    mocks.initialState = initialState;

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    // v0.53: the top HUD is gone; the character card on the right is the only
    // place with HP/PSI/AP, and the weapon floats over the field.
    expect(container.querySelector('.battle-hud')).toBeNull();
    expect(container.querySelector('.battle-character-card')).toBeTruthy();
    expect(container.querySelector('.battle-character-ap-label')).toBeTruthy();
    expect(container.querySelector('.battle-map-shell > .battle-weapon-hud')).toBeTruthy();
    expect(container.querySelector('.battle-weapon-card-name')).toBeTruthy();
    expect(container.querySelectorAll('.battle-quick-slot')).toHaveLength(7);
    expect(container.querySelector('.battle-quick-slot[data-quick-slot="7"]').title).toContain(
      'ui.battle.button.end_turn',
    );
    expect(container.querySelector('.battle-ammo-select')).toBeTruthy();
    // v1.97: the old bottom command groups became static dock slots; the
    // v1.97.1: tactical lives only in the character card.
    expect(container.querySelectorAll('.battle-qb-slot')).toHaveLength(12);
    expect(container.querySelector('.battle-qb-slot[data-action="stance_cover"]')).toBeTruthy();
    expect(container.querySelector('.battle-qb-slot[data-action="tactical"]')).toBeNull();
    expect(container.querySelector('.battle-card-tool[data-action="tactical"]')).toBeTruthy();
    // v1.89: the flee button is gone; leaving happens via the escape zone.
    expect(container.querySelector('.battle-card-tool[data-action="flee"]')).toBeNull();
    expect(container.querySelectorAll('.battle-btn-cost').length).toBeGreaterThan(0);

    // Mute lives in the character card, not in a header strip; the abandon
    // button was removed in v1.96 — exit runs through the battle result overlay.
    expect(container.querySelector('.battle-character-card .battle-mute-btn')).toBeTruthy();
    expect(container.querySelector('.battle-character-card .battle-abandon-btn')).toBeNull();

    // v1.97: the participants list is always visible in the floating team
    // panel; the log is a collapsible dropdown from the card button.
    expect(container.querySelector('.battle-panel-tab')).toBeNull();
    expect(container.querySelector('.battle-team-panel')).toBeTruthy();
    expect(container.querySelector('.battle-team-panel[hidden]')).toBeNull();
    expect(
      container.querySelector('.battle-participants[data-team="player"] .battle-participant'),
    ).toBeTruthy();
    expect(
      container.querySelector('.battle-participants[data-team="enemy"] .battle-participant'),
    ).toBeTruthy();
    expect(container.querySelector('.battle-team-divider')).toBeTruthy();
    expect(container.querySelector('[data-log-toggle]')).toBeTruthy();
    expect(container.querySelector('.battle-log-panel').hidden).toBe(true);
    container.querySelector('[data-log-toggle]').click();
    expect(container.querySelector('.battle-log-panel').hidden).toBe(false);
    expect(container.querySelector('.battle-team-head .battle-round').textContent).toBeTruthy();
    expect(container.querySelector('.battle-team-head .battle-turn').textContent).toBeTruthy();
    expect(container.querySelector('.battle-team-head .battle-wave').textContent)
      .toBe('ui.battle.wave');

    // The "system" log filter was removed; system lines stay in "all".
    expect(container.querySelector('.battle-log-filter[data-filter="damage"]')).toBeTruthy();
    expect(container.querySelector('.battle-log-filter[data-filter="system"]')).toBeNull();
    const damageFilter = container.querySelector('.battle-log-filter[data-filter="damage"]');
    damageFilter.click();
    expect(damageFilter.classList.contains('active')).toBe(true);
  });

  it('opens the weapon picker with hotkey 1', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);
    mocks.initialState = makeState(21, 20);

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.querySelector('.battle-items').hidden).toBe(false);
  });

  it('ends the turn with E on a Russian layout, but only on the second press', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);
    mocks.initialState = makeState(21, 20);

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const hint = () => container.querySelector('.battle-hint')?.textContent ?? '';
    const sentEndTurn = () => mocks.sent.some((action) => action.type === 'endTurn');
    const keyE = (extra = {}) =>
      new KeyboardEvent('keydown', { key: 'у', code: 'KeyE', ...extra });

    // v0.59: one stray E (the key sits next to W) must not skip the turn.
    document.dispatchEvent(keyE());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sentEndTurn()).toBe(false);
    expect(hint()).not.toBe('');
    expect(
      container.querySelector('.battle-hint')?.classList.contains('battle-hint-warning'),
    ).toBe(true);

    // Holding the key fires autorepeat; it must not confirm its own warning.
    document.dispatchEvent(keyE({ repeat: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sentEndTurn()).toBe(false);

    // A deliberate second press inside the window ends the turn.
    document.dispatchEvent(keyE());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sentEndTurn()).toBe(true);
  });

  it('drops a pending end-turn confirmation when the player reloads instead', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);
    mocks.initialState = makeState(21, 20);

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const warning = () =>
      container
        .querySelector('.battle-hint')
        .classList.contains('battle-hint-warning');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'у', code: 'KeyE' }));
    expect(warning()).toBe(true);

    // Any real action drops the pending confirmation; a later E has to arm
    // again instead of ending the turn out of nowhere.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(warning()).toBe(false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'у', code: 'KeyE' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.sent.some((action) => action.type === 'endTurn')).toBe(false);
  });

  it('opens the throw menu and sends a throw action for the selected item', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    mocks.initialState = makeState(21, 20);

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    api.getInventory.mockResolvedValueOnce({
      status: 200,
      data: {
        items: [
          {
            inventoryId: 9,
            itemId: 'grenade_f1',
            qty: 2,
            item: { id: 'grenade_f1', type: 'throwable', nameKey: 'item.grenade_f1.name' },
          },
        ],
      },
    });

    const throwBtn = [...container.querySelectorAll('.battle-btn')].find(
      (btn) => btn.dataset.action === 'throw',
    );
    expect(throwBtn).toBeTruthy();
    expect(throwBtn.disabled).toBe(false);
    throwBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const itemBtn = container.querySelector('.battle-item-btn');
    expect(itemBtn?.textContent).toContain('item.grenade_f1.name');
    itemBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.getBattleHighlight).toHaveBeenLastCalledWith('battle-1', 'throw', 'grenade_f1');
    // The first click only previews the blast; the confirm button throws.
    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.textContent).toContain('ui.battle.items.throw_confirm');
    const confirm = [...container.querySelectorAll('.battle-item-btn')].find(
      (btn) => btn.textContent === 'ui.battle.items.throw_confirm',
    );
    confirm.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.sent).toContainEqual({
      type: 'throw',
      itemId: 'grenade_f1',
      inventoryId: 9,
      to: { q: 1, r: 0 },
    });
  });

  it('shows the equipped weapon and fires a flare from a direct mob click', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    const inventory = {
      status: 200,
      data: {
        items: [
          {
            inventoryId: 440,
            itemId: 'flare_pistol',
            qty: 1,
            item: {
              id: 'flare_pistol',
              type: 'weapon',
              burst: 1,
              weaponCategory: 'flare',
              nameKey: 'item.flare_pistol.name',
            },
          },
        ],
      },
    };
    api.getInventory.mockResolvedValueOnce(inventory).mockResolvedValueOnce(inventory);

    const initial = makeState(21, 20);
    initial.participants[0].equipment.weaponId = 'flare_pistol';
    initial.participants[0].weaponCharges = 1;
    initial.participants[0].ammoReserve = 59;
    mocks.initialState = initial;
    mocks.responses.push(makeState(15, 20));

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.querySelector('.battle-weapon-card-name').textContent).toContain(
      'item.flare_pistol.name',
    );
    const flareBtn = [...container.querySelectorAll('.battle-btn')].find(
      (btn) => btn.dataset.action === 'flare',
    );
    expect(flareBtn.title).toBe('ui.battle.button.flare_hint');
    for (const key of ['stand', 'crouch', 'run', 'cover']) {
      const stanceBtn = [...container.querySelectorAll('.battle-btn')].find(
        (btn) => btn.dataset.action === `stance_${key}`,
      );
      // v0.65: the update loop must not strip the effect hint.
      expect(stanceBtn.title).toBe(`ui.battle.stance_hint.${key}`);
    }

    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.sent).toContainEqual({
      type: 'fireFlare',
      to: { q: 1, r: 0 },
    });

    const weaponBtn = [...container.querySelectorAll('.battle-btn')].find(
      (btn) => btn.dataset.action === 'weapon',
    );
    weaponBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container.querySelector('.battle-weapon-current')?.textContent).toBe(
      'ui.battle.weapons.current',
    );
  });

  it('opens the zone picker on a mob click and repeats attacks while AP remains', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    mocks.initialState = makeState(21, 20);
    mocks.responses.push(makeState(13, 10), makeState(5, 1));

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const main = container.querySelector('.battle-layout > .battle-main');
    expect(main).toBeTruthy();
    expect(main.querySelector('.battle-map-wrap')).toBeTruthy();
    // v1.97: the dock replaced the in-flow action panel.
    expect(main.querySelector('.battle-actions')).toBeNull();
    expect(main.querySelector('.battle-dock')).toBeTruthy();
    expect(main.nextElementSibling).toBe(container.querySelector('.battle-side'));
    expect(container.querySelectorAll('.battle-participant-level:not([hidden])')).toHaveLength(2);

    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const zones = container.querySelector('.battle-zones');
    const torso = container.querySelector('.battle-zone-btn[data-zone="torso"]');
    expect(zones.hidden).toBe(false);

    torso.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.sent).toHaveLength(1);
    expect(mocks.sent[0]).toMatchObject({ type: 'shoot', targetId: 'mob_1', zone: 'torso' });
    expect(zones.hidden).toBe(false);

    torso.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.sent).toHaveLength(2);
    expect(zones.hidden).toBe(true);
  });

  it('floats the compact four-zone picker beside the clicked opponent with body-part art', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);
    mocks.initialState = makeState(21, 20);

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const zones = container.querySelector('.battle-zones');
    expect(zones).toBeTruthy();
    expect(zones.hidden).toBe(false);
    // The picker is anchored to the battlefield shell, not the bottom panel.
    expect(zones.closest('.battle-map-shell')).toBeTruthy();
    expect(zones.closest('.battle-dock')).toBeNull();
    expect(zones.style.left).not.toBe('');
    expect(zones.style.top).not.toBe('');
    expect(zones.querySelector('.battle-zone-list')).toBeTruthy();

    const buttons = [...zones.querySelectorAll('.battle-zone-btn')];
    expect(buttons.map((btn) => btn.dataset.zone)).toEqual([
      'head',
      'torso',
      'arms',
      'legs',
    ]);
    for (const zone of ['head', 'torso', 'arms', 'legs']) {
      const button = zones.querySelector(`.battle-zone-btn[data-zone="${zone}"]`);
      expect(button.querySelector('.battle-zone-art')?.getAttribute('src')).toBe(
        `/assets/icons/actions/zone_${zone}.png`,
      );
      expect(button.getAttribute('aria-label')).toBe(`ui.battle.zone.${zone}`);
      expect(button.textContent).toContain(`ui.battle.zone.${zone}`);
    }
    expect(zones.querySelector('.battle-zone-cancel')).toBeTruthy();
  });

  it('shows a magazine upgrade once, not twice', async () => {
    // Regression: the card added weaponCondition.magazine to the effective
    // `item.charges` (which already includes the upgrade), so an M1911A1 with
    // a 7-round magazine and a level-3 upgrade read "10 / 13".
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    api.getInventory.mockResolvedValueOnce({
      status: 200,
      data: {
        items: [
          {
            inventoryId: 9,
            // Effective instance: base 7 + magazine 3, as GET /api/inventory
            // returns it.
            item: {
              id: 'm1911a1',
              type: 'weapon',
              weaponCategory: 'light',
              burst: 1,
              charges: 10,
              ammoType: 'light',
            },
            baseItem: {
              id: 'm1911a1',
              type: 'weapon',
              weaponCategory: 'light',
              burst: 1,
              charges: 7,
              ammoType: 'light',
            },
          },
        ],
      },
    });
    const initial = makeState(21, 20);
    initial.participants[0].equipment.weaponId = 'm1911a1';
    initial.participants[0].equipment.weaponInventoryId = 9;
    initial.participants[0].weaponCharges = 10;
    initial.participants[0].ammoReserve = 192;
    initial.participants[0].weaponCondition = {
      current: 90,
      max: 90,
      base: 90,
      magazine: 3,
    };
    mocks.initialState = initial;

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.querySelector('.battle-weapon-card-ammo').textContent).toContain(
      '10 / 10',
    );
  });

  it('aims with a held key and fires on the second click', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);
    mocks.initialState = makeState(21, 20);

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const shell = container.querySelector('.battle-map-shell');
    // First click: select the target and enter shoot mode, default torso.
    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(shell.dataset.mode).toBe('shoot');
    expect(shell.dataset.aim).toBe('torso');
    expect(mocks.sent).toHaveLength(0);

    // Hold W: the cursor switches to the head zone.
    document.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }),
    );
    expect(shell.dataset.aim).toBe('head');
    expect(container.querySelector('.battle-zone-btn[data-zone="head"]').classList.contains('active')).toBe(
      true,
    );

    // Second click on the same target shoots the head.
    mocks.hex.onHexClick({ q: 1, r: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.sent).toContainEqual({
      type: 'shoot',
      targetId: 'mob_1',
      zone: 'head',
    });

    // Releasing the key returns to the torso.
    document.dispatchEvent(
      new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }),
    );
    expect(shell.dataset.aim).toBe('torso');
  });

  it('labels a melee AP cost as a strike instead of a shot', async () => {
    const api = await import('../client/js/api.js');
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    api.getInventory.mockResolvedValueOnce({
      status: 200,
      data: {
        items: [
          {
            inventoryId: 7,
            item: {
              id: 'rusty_pipe',
              type: 'weapon',
              weaponCategory: 'melee',
              burst: 1,
            },
          },
        ],
      },
    });
    mocks.initialState = makeState(21, 20);

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.querySelector('.battle-weapon-card-ap').textContent).toBe(
      'ui.battle.weapon_card.melee',
    );
  });

  it('removes enemy corpses from the roster after the round advances', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);

    mocks.initialState = makeState(21, 0);
    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.querySelectorAll('.battle-participant')).toHaveLength(2);
    expect(container.querySelector('.battle-participant[data-participant-id="mob_1"]')).toBeTruthy();

    const next = makeState(21, 0);
    next.round = 2;
    next.log = [
      { round: 1, actor: 'system', type: 'system', text: 'battle.log.round_start', meta: {} },
    ];
    mocks.socket.onmessage({ data: JSON.stringify({ type: 'update', state: next }) });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(container.querySelector('.battle-participant[data-participant-id="mob_1"]')).toBeNull();
    expect(container.querySelectorAll('.battle-participant')).toHaveLength(1);
  });

  it('explains the escape zone when the leftmost column is hovered', async () => {
    const { renderBattleMap } = await import('../client/js/screens/battle-map.js');
    const container = document.createElement('div');
    document.body.append(container);
    mocks.initialState = makeState(21, 20);

    await renderBattleMap(container, 'battle-1');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const hint = () => container.querySelector('.battle-hint')?.textContent ?? '';

    // v1.94: hovering the leftmost column (q === 0) previews the escape rule.
    mocks.hex.onHexHover({ q: 0, r: 2 });
    expect(hint()).toBe('ui.battle.escape.hover_hint');

    // Any hex outside the zone keeps the normal move-cost hint.
    mocks.hex.onHexHover({ q: 1, r: 2 });
    expect(hint()).toBe('ui.battle.move_cost');

    // Leaving the field clears the hint instead of leaving it stuck.
    mocks.hex.onHexHover(null);
    expect(hint()).toBe('');
  });

  it('draws the escape-zone glow layer with a pulsing green overlay', () => {
    const css = fs.readFileSync(path.join(ROOT, 'client/css/battle.css'), 'utf8');
    const render = fs.readFileSync(
      path.join(ROOT, 'client/js/battle/hex-render.js'),
      'utf8',
    );
    // The glow is a dedicated overlay so it never hides the terrain fill or
    // the reachable/LOS highlights of the base hex.
    expect(css).toContain('@keyframes escape-zone-glow');
    expect(css).toContain('.battle-map-svg .escape-zone-glow');
    expect(css).toContain('.battle-map-svg .escape-zone-layer');
    expect(render).toContain("class: 'escape-zone-layer'");
    expect(render).toContain("class: 'escape-zone-glow'");
    expect(render).toContain('escapeGlowLayer.append');
  });
});
