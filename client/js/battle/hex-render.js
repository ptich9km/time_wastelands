// Stage 6b: SVG hex map renderer with highlight and animation hooks.

import { hexToPixel, hexCorners, hexKey, hexDistance, hexNeighbors } from './hex.js';
import { colorForHex, makePatternMarks, terrainPalette } from './terrain.js';
import { decalFor, effectProfile } from './weapon-effects.js';
import { vfxFrameAt, vfxFrames } from './vfx-sprites.js';
import {
  PLAYER_MOVE_MS,
  basePlayerClip,
  mirrorsFacing,
  playerClip,
  playerClipFor,
  playerFrameUrl,
  playerHasDeath,
  playerSpriteDir,
} from './player-sprites.js';
import {
  bossArt,
  bossClip as bossClipDef,
  bossClipPriority,
  bossFrameUrl,
} from './boss-sprites.js';
import {
  robotArt,
  robotClip as robotClipDef,
  robotClipPriority,
  robotFrameUrl,
} from './robot-sprites.js';
import {
  mobArt,
  mobClip as mobClipDef,
  mobClipPriority,
  mobFrameUrl,
} from './mob-sprites.js';
import { t } from '../i18n.js';


/**
 * @typedef {import('./hex.js').Hex} Hex
 * @typedef {import('./hex.js').Point} Point
 * @typedef {import('./terrain.js').TerrainPalette} TerrainPalette
 */

/**
 * @typedef {object} RenderParticipant
 * @property {string} id
 * @property {'player' | 'mob'} kind
 * @property {string} refId
 * @property {string} [spriteId]
 * @property {Hex} hex
 * @property {number} hp
 * @property {number} hpMax
 * @property {Record<string, { hp: number, hpMax: number }>} zoneHp
 * @property {string} position
 * @property {number} facing
 * @property {{ id: string, kind: string, ttlRounds: number }[]} [effects]
 * @property {string} [side]
 * @property {string} [gender]
 * @property {boolean} [isHuman]
 * @property {boolean} [isGolden]
 * @property {boolean} [isElite]
 * @property {boolean} [aware]
 * @property {number} [aggroRadius]
 * @property {number} [aggroRadiusCrouch]
 * @property {string} [armorClass]
 * @property {string} [factionId]
 * @property {string} [mobNameKey]
 * @property {string} [characterName]
 * @property {number} [level]
 * @property {number} [mobLevel]
 * @property {Hex[]} [movePath]
 * @property {number} [moveSeq]
 * @property {{ id: string, nameKey: string, targetHex: Hex, radius?: number, harmless?: boolean, explosive?: boolean, source?: string, itemId?: string, resolveRound?: number, shape?: 'circle' | 'line', path?: Hex[], axis?: Hex[], width?: number }} [pendingAbility]
 * @property {Array<{ id: string, nameKey: string, targetHex: Hex, radius?: number, harmless?: boolean, explosive?: boolean, source?: string, itemId?: string, resolveRound?: number, shape?: 'circle' | 'line', path?: Hex[], axis?: Hex[], width?: number }>} [pendingAbilities]
 */

/**
 * @typedef {object} BattleArea
 * @property {string} id
 * @property {string} kind
 * @property {Hex} center
 * @property {number} radius
 * @property {number} ttlRounds
 * @property {number} [damagePerRound]
 */

/**
 * @typedef {object} BattleCrate
 * @property {string} id
 * @property {Hex} hex
 * @property {string} itemId
 * @property {number} qty
 * @property {boolean} opened
 */

/**
 * @typedef {object} BattleForage
 * @property {string} id
 * @property {{ q: number, r: number }} hex
 * @property {string} itemId
 * @property {number} qty
 * @property {boolean} [gathered]
 */

/**
 * @typedef {object} RenderBounds
 * @property {number} left
 * @property {number} top
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {object} HexRenderParams
 * @property {string} [battleId]
 * @property {{ width: number, height: number, obstacles: any[] }} map
 * @property {RenderParticipant[]} participants
 * @property {any} [highlight]
 * @property {BattleArea[]} [areas]
 * @property {BattleCrate[]} [crates]
 * @property {BattleForage[]} [forageables]
 * @property {string} currentActorId
 * @property {any} location
 * @property {string} [backgroundUrl]
 * @property {number} [hexSize]
 * @property {Record<string, any>} [context]
 * @property {string | number} seed
 * @property {string | null} [localPlayerId]
 * @property {(hex: Hex, event: MouseEvent) => void} [onHexClick]
 * @property {(hex: Hex | null) => void} [onHexHover]
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const PADDING = 8;
// v0.21: TimeZero-style squashed hexes. The grid math stays regular; only the
// projected pixels are compressed vertically, so tokens stay upright and the
// hex outlines read wider than tall like the reference screenshots.
export const HEX_Y_SCALE = 0.8;

/**
 * @param {Hex} hex
 * @param {number} size
 * @returns {Point}
 */
function pixelOf(hex, size) {
  const point = hexToPixel(hex, size);
  return { x: point.x, y: point.y * HEX_Y_SCALE };
}

/**
 * @param {Point} center
 * @param {number} size
 * @returns {Point[]}
 */
function cornersOf(center, size) {
  return hexCorners(center, size).map((corner) => ({
    x: corner.x,
    y: center.y + (corner.y - center.y) * HEX_Y_SCALE,
  }));
}

/** @type {Record<string, string>} */
const POSITION_ICON = { stand: '🧍', crouch: '🧎', run: '🏃', cover: '🛡️' };
const FORAGE_ANIM_KEYS = new Set(['wild_mushroom', 'wild_herbs', 'scrap_cache']);
const SPRITE_FRAME_MS = 140;
const COMBAT_FX_FRAME_MS = 80;
const CAST_FX_FRAME_MS = 90;
const ZONE_ORDER = ['head', 'torso', 'arms', 'legs'];
// v0.2-A2: screen angle for each facing index (E, NE, NW, W, SW, SE).
const FACING_ANGLE_DEG = [0, -60, -120, 180, 120, 60];

/**
 * @param {{ hp: number, hpMax: number } | null | undefined} zone
 * @returns {string}
 */
function zoneHpClass(zone) {
  const ratio = zone && zone.hpMax > 0 ? zone.hp / zone.hpMax : 0;
  if (ratio <= 0) return 'zone-hp-broken';
  if (ratio < 0.3) return 'zone-hp-low';
  if (ratio < 0.6) return 'zone-hp-mid';
  return 'zone-hp-ok';
}

/**
 * @param {string} tag
 * @param {Record<string, any>} [attrs]
 * @returns {SVGElement}
 */
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/**
 * @param {string[]} sources
 * @param {string} className
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @returns {SVGImageElement}
 */
function svgSprite(sources, className, x, y, size) {
  const image = svgEl('image', {
    class: className,
    x, y,
    width: size,
    height: size,
    preserveAspectRatio: 'xMidYMid meet',
  });
  let index = 0;
  image.addEventListener('error', () => {
    index += 1;
    if (index < sources.length) image.setAttribute('href', sources[index]);
    else image.remove();
  });
  image.setAttribute('href', sources[0]);
  return /** @type {SVGImageElement} */ (image);
}

/**
 * @param {SVGElement} svg
 * @param {RenderBounds} bounds
 * @param {TerrainPalette} palette
 * @param {string | number} seed
 * @param {boolean} hasBackground
 */
function drawTerrain(svg, bounds, palette, seed, hasBackground) {
  const defs = svgEl('defs');
  const pattern = svgEl('pattern', {
    id: 'terrain-grain',
    width: 48,
    height: 48,
    patternUnits: 'userSpaceOnUse',
  });
  for (const mark of makePatternMarks(palette, seed)) {
    if (mark.type === 'dot') {
      pattern.append(
        svgEl('circle', {
          cx: mark.x,
          cy: mark.y,
          r: mark.r,
          fill: palette.accent,
          opacity: 0.58,
        }),
      );
    } else {
      pattern.append(
        svgEl('path', {
          d: `M${mark.x.toFixed(1)} ${mark.y.toFixed(1)}L${mark.x2.toFixed(1)} ${mark.y2.toFixed(1)}`,
          stroke: palette.accent,
          'stroke-width': 1.4,
          'stroke-linecap': 'round',
          opacity: 0.42,
        }),
      );
    }
  }
  defs.append(pattern);
  svg.append(defs);
  if (!hasBackground) {
    svg.append(
      svgEl('rect', {
        x: bounds.left,
        y: bounds.top,
        width: bounds.width,
        height: bounds.height,
        fill: palette.base,
        class: 'terrain-bg',
      }),
    );
  }
  svg.append(
    svgEl('rect', {
      x: bounds.left,
      y: bounds.top,
      width: bounds.width,
      height: bounds.height,
      fill: 'url(#terrain-grain)',
      class: 'terrain-grain',
    }),
  );
}

// v0.8: a caravan interception must show the thing being intercepted. The
// truck is decorative (no collision/HP): guards are still normal mobs.
/**
 * @param {SVGElement} svg
 * @param {{ width: number, height: number }} map
 * @param {number} hexSize
 */
function drawCaravanTruck(svg, map, hexSize) {
  const anchor = {
    q: Math.max(0, map.width - 2),
    r: Math.max(0, map.height - 2),
  };
  const center = pixelOf(anchor, hexSize);
  const size = hexSize * 2.2;
  const image = svgEl('image', {
    class: 'caravan-truck',
    'data-caravan-truck': '1',
    x: center.x - size / 2,
    y: center.y - size * 0.62,
    width: size,
    height: size,
    preserveAspectRatio: 'xMidYMid meet',
    href: '/assets/repair/repair_caravan_truck.png',
  });
  image.setAttribute('pointer-events', 'none');
  image.addEventListener('error', () => image.remove());
  svg.append(image);
}

/**
 * @param {SVGElement} svg
 * @param {RenderBounds} bounds
 * @param {string} url
 */
function drawBackground(svg, bounds, url) {
  const image = svgEl('image', {
    x: bounds.left,
    y: bounds.top,
    width: bounds.width,
    height: bounds.height,
    preserveAspectRatio: 'xMidYMid slice',
    href: url,
    class: 'battle-bg',
  });
  image.addEventListener('error', () => {
    image.remove();
    svg.classList.remove('has-bg');
  });
  svg.append(image);
  svg.classList.add('has-bg');
}

// v0.5-fix: status effects are drawn procedurally in SVG. An atlas would need
// a fixed frame grid for every effect, direction and duration; these shapes
// scale with the hex and follow the live TTL without any extra assets.
/**
 * @param {number} x
 * @param {number} baseY
 * @param {number} width
 * @param {number} height
 * @returns {string}
 */
function flamePath(x, baseY, width, height) {
  const half = width / 2;
  const top = baseY - height;
  return [
    `M ${(x - half).toFixed(2)} ${baseY.toFixed(2)}`,
    `C ${(x - half * 0.9).toFixed(2)} ${(baseY - height * 0.4).toFixed(2)},`,
    `${(x + half * 0.2).toFixed(2)} ${(baseY - height * 0.55).toFixed(2)},`,
    `${x.toFixed(2)} ${top.toFixed(2)}`,
    `C ${(x + half * 0.9).toFixed(2)} ${(baseY - height * 0.4).toFixed(2)},`,
    `${(x + half * 0.85).toFixed(2)} ${(baseY - height * 0.2).toFixed(2)},`,
    `${(x + half).toFixed(2)} ${baseY.toFixed(2)} Z`,
  ].join(' ');
}

/**
 * @param {SVGElement} group
 * @param {number} size
 * @param {boolean} [compact]
 */
function appendFireFx(group, size, compact = false) {
  group.append(
    svgEl('ellipse', {
      cx: 0,
      cy: size * 0.28,
      rx: size * (compact ? 0.36 : 0.55),
      ry: size * (compact ? 0.12 : 0.2),
      class: 'burn-glow',
    }),
  );
  const flames = compact
    ? [
        [-0.2, 0.22, 0.3],
        [0.02, 0.28, 0.42],
        [0.21, 0.18, 0.26],
      ]
    : [
        [-0.3, 0.2, 0.46],
        [0.02, 0.26, 0.62],
        [0.3, 0.18, 0.4],
      ];
  flames.forEach(([x, width, height], index) => {
    group.append(
      svgEl('path', {
        d: flamePath(x * size, size * 0.42, width * size, height * size),
        class: `burn-flame flame-${'abc'[index]}`,
      }),
    );
  });
  for (let index = 0; index < 3; index += 1) {
    group.append(
      svgEl('circle', {
        cx: (index - 1) * size * 0.22,
        cy: size * 0.16,
        r: Math.max(0.7, size * 0.035),
        class: `burn-ember ember-${'abc'[index]}`,
      }),
    );
  }
}

/**
 * @param {SVGElement} group
 * @param {number} size
 * @param {number} [variant]
 */
function appendSmokeFx(group, size, variant = 0) {
  const puffs = [
    [-0.22, -0.08, 0.38],
    [0.18, -0.2, 0.32],
    [-0.04, -0.36, 0.28],
    [0.26, 0.12, 0.24],
  ];
  puffs.forEach(([x, y, radius], index) => {
    const puff = svgEl('circle', {
      cx: x * size,
      cy: y * size,
      r: radius * size,
      class: `smoke-puff puff-${index}`,
    });
    puff.style.animationDelay = `${-((variant + index) * 0.35).toFixed(2)}s`;
    group.append(puff);
  });
}

/**
 * @param {SVGElement} svg
 * @param {{ hex: Hex, center: Point }[]} hexes
 * @param {BattleArea[]} areas
 * @param {number} size
 */
function drawAreaEffects(svg, hexes, areas, size) {
  const active = (areas ?? []).filter((area) => area.ttlRounds > 0);
  if (active.length === 0) return;
  const layer = svgEl('g', { class: 'area-fx-layer', 'pointer-events': 'none' });
  for (const area of active) {
    hexes.forEach(({ hex, center }, index) => {
      if (hexDistance(area.center, hex) > area.radius) return;
      const group = svgEl('g', {
        class: `area-fx area-fx-${area.kind}`,
        transform: `translate(${center.x.toFixed(2)},${center.y.toFixed(2)})`,
      });
      if (area.kind === 'burn') appendFireFx(group, size);
      else appendSmokeFx(group, size, (hex.q * 3 + hex.r * 5 + index) % 4);
      layer.append(group);
    });
  }
  svg.append(layer);
}

/**
 * @param {SVGElement} group
 * @param {RenderParticipant} participant
 * @param {number} size
 */
function appendTokenEffects(group, participant, size) {
  const active = (participant.effects ?? []).filter((effect) => effect.ttlRounds > 0);
  // Art 49: painted 4-frame status overlays (burn/poison/stun/buff) over the
  // token. The frames cycle in the hexRender sprite timer; `flash` stays a
  // procedural ring because it has no atlas row.
  /** @type {string[]} */
  const overlayKinds = [];
  for (const effect of active) {
    const kind = effect.kind === 'stun' || effect.id?.includes('stun')
      ? 'stun'
      : effect.kind === 'burn' || effect.kind === 'poison' || effect.kind === 'buff'
        ? effect.kind
        : null;
    if (kind && !overlayKinds.includes(kind)) overlayKinds.push(kind);
  }
  for (const kind of overlayKinds) {
    const fx = svgEl('g', { class: `token-fx token-fx-${kind}` });
    const spriteSize = size * 1.65;
    const image = svgEl('image', {
      class: 'token-fx-sprite',
      href: `/assets/fx/status/${kind}_0.png`,
      x: -spriteSize / 2,
      y: -spriteSize * 0.62,
      width: spriteSize,
      height: spriteSize,
      preserveAspectRatio: 'xMidYMid meet',
    });
    image.setAttribute('data-fx-kind', kind);
    image.setAttribute('data-frame', '0');
    fx.append(image);
    group.append(fx);
  }
  if (active.some((effect) => effect.kind === 'flash')) {
    const fx = svgEl('g', { class: 'token-fx token-fx-flash' });
    fx.append(
      svgEl('ellipse', {
        cx: 0,
        cy: -size * 0.22,
        rx: size * 0.46,
        ry: size * 0.26,
        class: 'flash-ring',
      }),
    );
    [
      [-0.28, -0.72],
      [0.02, -0.88],
      [0.3, -0.62],
    ].forEach(([x, y], index) => {
      const spark = svgEl('text', {
        x: x * size,
        y: y * size,
        'text-anchor': 'middle',
        'font-size': size * 0.28,
        class: `flash-spark spark-${'abc'[index]}`,
      });
      spark.textContent = '✦';
      fx.append(spark);
    });
    group.append(fx);
  }
}

/**
 * @param {HTMLElement} container
 * @param {HexRenderParams} params
 * @returns {any}
 */
export function hexRender(container, params) {
  let current = params;
  // Throw preview: centre + blast radius. Kept here so a redraw triggered by a
  // WS update does not lose the player's pending target.
  /** @type {{q: number, r: number, radius: number} | null} */
  let previewArea = null;
  const view = document.createElement('div');
  view.className = 'battle-map-view';
  const svg = svgEl('svg', { class: 'battle-map-svg', role: 'img' });
  // v0.37: projectiles, tracers, blasts and ground scorch live in a separate
  // SVG overlay. `draw()` rebuilds the map SVG, so effects must not be children
  // of it or every WS update would erase a rocket in flight.
  const fxSvg = svgEl('svg', { class: 'battle-fx-layer', 'aria-hidden': 'true' });
  const floatingLayer = document.createElement('div');
  floatingLayer.className = 'battle-floating-layer';
  view.append(svg, fxSvg, floatingLayer);
  container.replaceChildren(view);
  // key → polygon, for direct hover toggling without a full redraw
  // (rebuilding the SVG under the cursor would retrigger mouseover in a loop).
  /** @type {Map<string, SVGElement>} */
  let polyByKey = new Map();
  /** @type {string | null} */
  let hoverKeyInternal = null;
  // v1.99: HoMM3 reach shading applied per-polygon (no redraw — rebuilding
  // the SVG mid-walk snaps tokens to their destination hex).
  /** @type {{ reach: Set<string>, actorKey: string } | null} */
  let reachShade = null;
  /** True while the last draw already applied reach classes from highlight. */
  let reachShadeDrawn = false;

  /** Toggles the dim/reachable classes in place, never rebuilding the SVG. */
  function applyReachShade() {
    for (const [key, poly] of polyByKey) {
      if (!reachShade) {
        poly.classList.remove('dim', 'reachable');
        continue;
      }
      const lit =
        reachShade.reach.has(key) || key === reachShade.actorKey;
      poly.classList.toggle('reachable', reachShade.reach.has(key));
      poly.classList.toggle('dim', !lit);
    }
  }
  /** @type {RenderBounds | null} */
  let bounds = null;
  let currentHexSize = 28;
  // v0.79: ground decals must sit under the tokens, not over them. The map
  // SVG is rebuilt on every draw, so keep the marks as data and re-render them
  // in a dedicated layer before obstacles/tokens are appended.
  /** @type {Array<{ hex: Hex, kind: string }>} */
  const impactDecals = [];
  /** @type {SVGElement | null} */
  let decalLayer = null;

  // v0.5: player battle sprite. draw() rebuilds the whole SVG, so the frame
  // loop writes the current frame onto the live <image> node instead of
  // triggering another redraw.
  const ANIM_TICK_MS = 100;
  /**
   * @typedef {object} PlayerAnimState
   * @property {string} clip
   * @property {number} frame
   * @property {number} accum
   * @property {string} base
   * @property {boolean} oneShot
   * @property {number} facing
   * @property {number} stanceFacing
   * @property {string} dir
   * @property {boolean} dead
   */
  // Every player participant (host and joined LAN allies) owns its own
  // animation state; one shared state made two tokens replay each other's clips.
  /** @type {Map<string, PlayerAnimState>} */
  const playerAnims = new Map();
  /** @param {string} participantId @returns {PlayerAnimState} */
  function ensurePlayerAnim(participantId) {
    let anim = playerAnims.get(participantId);
    if (!anim) {
      anim = {
        clip: 'idle',
        frame: 0,
        accum: 0,
        base: 'idle',
        oneShot: false,
        facing: 1,
        stanceFacing: 1,
        dir: 'player',
        dead: false,
      };
      playerAnims.set(participantId, anim);
    }
    return anim;
  }
  /** @type {ReturnType<typeof setInterval> | null} */
  let animTimer = null;
  let animLast = 0;
  // Art 48/49: forage props and token status overlays share one frame timer.
  /** @type {ReturnType<typeof setInterval> | null} */
  let spriteTimer = null;
  let spriteFrame = 0;
  function ensureSpriteTimer() {
    if (spriteTimer !== null) return;
    spriteTimer = setInterval(() => {
      if (!svg.isConnected) return;
      spriteFrame = (spriteFrame + 1) % 4;
      for (const image of fxSvg.querySelectorAll('.token-fx-sprite')) {
        const kind = image.getAttribute('data-fx-kind');
        if (!kind) continue;
        image.setAttribute('data-frame', String(spriteFrame));
        image.setAttribute('href', `/assets/fx/status/${kind}_${spriteFrame}.png`);
      }
      for (const image of svg.querySelectorAll('.battle-forage-sprite[data-forage-key]')) {
        const key = image.getAttribute('data-forage-key');
        if (!key) continue;
        image.setAttribute('data-frame', String(spriteFrame));
        image.setAttribute('href', `/assets/forage/anim/${key}_ready_${spriteFrame}.png`);
      }
    }, SPRITE_FRAME_MS);
  }
  // v0.5: each player token tweens from its own previous hex to the new one.
  // One shared "lastPlayerHex" made two players animate between each other's
  // positions on every redraw after a LAN player joined.
  /** @type {Map<string, Hex>} */
  const lastPlayerHexById = new Map();
  /** @type {Map<string, number>} */
  const playerMoveRafs = new Map();
  // v0.5: enemy-turn routes. Humanoid NPCs walk along the route; monsters are
  // placed at the destination immediately, but both leave a visible trail.
  /** @type {Map<string, number>} */
  const mobMoveRafs = new Map();
  /** @type {Map<string, number>} */
  const lastMobSeq = new Map();
  let mobSeqReady = false;

  // v0.7: one animation controller per visible boss participant. The map lives
  // for the whole hexRender instance, so a WS update that rebuilds the SVG does
  // not restart the current clip (spec 6.6).
  /**
   * @typedef {Object} BossController
   * @property {string} participantId
   * @property {string} mobId
   * @property {string} clip
   * @property {number} frame
   * @property {number} accum
   * @property {number} lastTick
   * @property {boolean} oneShot
   * @property {number} facing
   * @property {number} walkUntil
   * @property {ReturnType<typeof setInterval> | null} timer
   */
  /** @type {Map<string, BossController>} */
  const bossControllers = new Map();

  // v0.8: the first animated robot race. The same controller shape as bosses,
  // but its own map/URLs so a mob cannot accidentally fall into boss art.
  /** @type {Map<string, BossController>} */
  const robotControllers = new Map();

  // v0.21: animated ordinary mobs (the generated 4x4 sheets through bear_alpha).
  // Same controller shape as bosses/robots, but a separate map and frame URLs.
  /** @type {Map<string, BossController>} */
  const mobControllers = new Map();

  /**
   * Live robot image for a participant, if the current SVG has one.
   * @param {string} participantId
   */
  /** @param {string} participantId */
  function bossImageFor(participantId) {
    return /** @type {SVGImageElement | null} */ (
      svg.querySelector(`.participant[data-participant="${participantId}"] .boss-sprite`)
    );
  }

  /** @param {BossController} controller */
  /** @param {BossController} controller */
  function writeBossFrame(controller) {
    const image = bossImageFor(controller.participantId);
    if (!image) return;
    const url = bossFrameUrl(controller.mobId, controller.clip, controller.frame);
    if (url) image.setAttribute('href', url);
    if (controller.facing < 0) image.setAttribute('transform', 'scale(-1,1)');
    else image.removeAttribute('transform');
  }

  /**
   * @param {BossController} controller
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  /**
   * @param {BossController} controller
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  function startBossClip(controller, clip, options = {}) {
    const def = bossClipDef(controller.mobId, clip);
    if (!def) return;
    controller.clip = clip;
    controller.frame = 0;
    controller.accum = 0;
    controller.oneShot = !def.loop;
    controller.lastTick = Date.now();
    controller.walkUntil = clip === 'walk'
      ? controller.lastTick + (options.durationMs ?? (def.frames * 1000) / def.fps)
      : 0;
    writeBossFrame(controller);
  }

  /** @param {BossController} controller */
  /** @param {BossController} controller */
  function tickBoss(controller) {
    const now = Date.now();
    const elapsed = controller.lastTick ? now - controller.lastTick : ANIM_TICK_MS;
    controller.lastTick = now;
    if (controller.clip === 'walk' && controller.walkUntil && now >= controller.walkUntil) {
      startBossClip(controller, 'idle');
      return;
    }
    const def = bossClipDef(controller.mobId, controller.clip);
    if (!def) return;
    controller.accum += elapsed;
    const step = 1000 / def.fps;
    if (controller.accum < step) return;
    controller.accum = Math.min(controller.accum - step, step);
    controller.frame += 1;
    if (controller.frame >= def.frames) {
      if (controller.oneShot && controller.clip === 'death') {
        // Death holds its last frame and stops ticking for this boss.
        controller.frame = def.frames - 1;
        if (controller.timer !== null) {
          clearInterval(controller.timer);
          controller.timer = null;
        }
        writeBossFrame(controller);
        return;
      }
      if (controller.oneShot) {
        startBossClip(controller, 'idle');
        return;
      }
      controller.frame = 0;
    }
    writeBossFrame(controller);
  }

  /**
   * @param {{ id: string, refId: string }} participant
   * @returns {BossController | null}
   */
  /** @param {RenderParticipant} participant */
  function ensureBossController(participant) {
    const mobId = participant.refId;
    if (!bossArt(mobId)) return null;
    const existing = bossControllers.get(participant.id);
    if (existing && existing.mobId === mobId) return existing;
    if (existing && existing.timer !== null) clearInterval(existing.timer);
    /** @type {BossController} */
    const controller = {
      participantId: participant.id,
      mobId,
      clip: 'idle',
      frame: 0,
      accum: 0,
      lastTick: Date.now(),
      oneShot: false,
      facing: 1,
      walkUntil: 0,
      timer: null,
    };
    controller.timer = setInterval(() => tickBoss(controller), ANIM_TICK_MS);
    bossControllers.set(participant.id, controller);
    return controller;
  }

  /**
   * Public trigger used by the battle screen for log-derived clips. Walk is
   * also called from draw() when a fresh movePath arrives.
   * @param {string} participantId
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  /**
   * @param {string} participantId
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  function triggerBossClip(participantId, clip, options = {}) {
    const controller = bossControllers.get(participantId);
    if (!controller) return;
    if (controller.clip === 'death') return;
    if (clip === 'death' || bossClipPriority(clip) >= bossClipPriority(controller.clip)) {
      startBossClip(controller, clip, options);
    }
  }

  /**
   * Drops controllers for participants that left the battlefield.
   * @param {Set<string>} activeIds
   */
  /** @param {Set<string>} activeIds */
  function pruneBossControllers(activeIds) {
    for (const [id, controller] of bossControllers) {
      if (activeIds.has(id)) continue;
      if (controller.timer !== null) clearInterval(controller.timer);
      bossControllers.delete(id);
    }
  }

  /** @param {string} participantId */
  /** @param {string} participantId */
  function robotImageFor(participantId) {
    return /** @type {SVGImageElement | null} */ (
      svg.querySelector(`.participant[data-participant="${participantId}"] .robot-sprite`)
    );
  }

  /** @param {BossController} controller */
  /** @param {BossController} controller */
  function writeRobotFrame(controller) {
    const image = robotImageFor(controller.participantId);
    if (!image) return;
    const url = robotFrameUrl(controller.mobId, controller.clip, controller.frame);
    if (url) image.setAttribute('href', url);
    if (controller.facing < 0) image.setAttribute('transform', 'scale(-1,1)');
    else image.removeAttribute('transform');
  }

  /**
   * @param {BossController} controller
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  /**
   * @param {BossController} controller
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  function startRobotClip(controller, clip, options = {}) {
    const def = robotClipDef(controller.mobId, clip);
    if (!def) return;
    controller.clip = clip;
    controller.frame = 0;
    controller.accum = 0;
    controller.oneShot = !def.loop;
    controller.lastTick = Date.now();
    controller.walkUntil = clip === 'walk'
      ? controller.lastTick + (options.durationMs ?? (def.frames * 1000) / def.fps)
      : 0;
    writeRobotFrame(controller);
  }

  /** @param {BossController} controller */
  /** @param {BossController} controller */
  function tickRobot(controller) {
    const now = Date.now();
    const elapsed = controller.lastTick ? now - controller.lastTick : ANIM_TICK_MS;
    controller.lastTick = now;
    if (controller.clip === 'walk' && controller.walkUntil && now >= controller.walkUntil) {
      startRobotClip(controller, 'idle');
      return;
    }
    const def = robotClipDef(controller.mobId, controller.clip);
    if (!def) return;
    controller.accum += elapsed;
    const step = 1000 / def.fps;
    if (controller.accum < step) return;
    controller.accum = Math.min(controller.accum - step, step);
    controller.frame += 1;
    if (controller.frame >= def.frames) {
      if (controller.oneShot && controller.clip === 'death') {
        controller.frame = def.frames - 1;
        if (controller.timer !== null) {
          clearInterval(controller.timer);
          controller.timer = null;
        }
        writeRobotFrame(controller);
        return;
      }
      if (controller.oneShot) {
        startRobotClip(controller, 'idle');
        return;
      }
      controller.frame = 0;
    }
    writeRobotFrame(controller);
  }

  /** @param {{ id: string, refId: string }} participant */
  /** @param {RenderParticipant} participant */
  function ensureRobotController(participant) {
    if (!robotArt(participant.refId)) return null;
    const existing = robotControllers.get(participant.id);
    if (existing && existing.mobId === participant.refId) return existing;
    if (existing && existing.timer !== null) clearInterval(existing.timer);
    /** @type {BossController} */
    const controller = {
      participantId: participant.id,
      mobId: participant.refId,
      clip: 'idle',
      frame: 0,
      accum: 0,
      lastTick: Date.now(),
      oneShot: false,
      facing: 1,
      walkUntil: 0,
      timer: null,
    };
    controller.timer = setInterval(() => tickRobot(controller), ANIM_TICK_MS);
    robotControllers.set(participant.id, controller);
    return controller;
  }

  /**
   * @param {string} participantId
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  /**
   * @param {string} participantId
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  function triggerRobotClip(participantId, clip, options = {}) {
    const controller = robotControllers.get(participantId);
    if (!controller || controller.clip === 'death') return;
    if (
      clip === 'death'
      || robotClipPriority(clip) >= robotClipPriority(controller.clip)
    ) {
      startRobotClip(controller, clip, options);
    }
  }

  /** @param {Set<string>} activeIds */
  /** @param {Set<string>} activeIds */
  function pruneRobotControllers(activeIds) {
    for (const [id, controller] of robotControllers) {
      if (activeIds.has(id)) continue;
      if (controller.timer !== null) clearInterval(controller.timer);
      robotControllers.delete(id);
    }
  }

  /** @param {string} participantId */
  /** @param {string} participantId */
  function mobImageFor(participantId) {
    return /** @type {SVGImageElement | null} */ (
      svg.querySelector(`.participant[data-participant="${participantId}"] .mob-sprite`)
    );
  }

  /** @param {BossController} controller */
  /** @param {BossController} controller */
  function writeMobFrame(controller) {
    const image = mobImageFor(controller.participantId);
    if (!image) return;
    const url = mobFrameUrl(controller.mobId, controller.clip, controller.frame);
    if (url) image.setAttribute('href', url);
    if (controller.facing < 0) image.setAttribute('transform', 'scale(-1,1)');
    else image.removeAttribute('transform');
  }

  /**
   * @param {BossController} controller
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  /**
   * @param {BossController} controller
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  function startMobClip(controller, clip, options = {}) {
    const def = mobClipDef(controller.mobId, clip);
    if (!def) return;
    controller.clip = clip;
    controller.frame = 0;
    controller.accum = 0;
    controller.oneShot = !def.loop;
    controller.lastTick = Date.now();
    controller.walkUntil = clip === 'walk'
      ? controller.lastTick + (options.durationMs ?? (def.frames * 1000) / def.fps)
      : 0;
    writeMobFrame(controller);
  }

  /** @param {BossController} controller */
  /** @param {BossController} controller */
  function tickMob(controller) {
    const now = Date.now();
    const elapsed = controller.lastTick ? now - controller.lastTick : ANIM_TICK_MS;
    controller.lastTick = now;
    if (controller.clip === 'walk' && controller.walkUntil && now >= controller.walkUntil) {
      startMobClip(controller, 'idle');
      return;
    }
    const def = mobClipDef(controller.mobId, controller.clip);
    if (!def) return;
    controller.accum += elapsed;
    const step = 1000 / def.fps;
    if (controller.accum < step) return;
    controller.accum = Math.min(controller.accum - step, step);
    controller.frame += 1;
    if (controller.frame >= def.frames) {
      if (controller.oneShot && controller.clip === 'death') {
        controller.frame = def.frames - 1;
        if (controller.timer !== null) {
          clearInterval(controller.timer);
          controller.timer = null;
        }
        writeMobFrame(controller);
        return;
      }
      if (controller.oneShot) {
        startMobClip(controller, 'idle');
        return;
      }
      controller.frame = 0;
    }
    writeMobFrame(controller);
  }

  /** @param {{ id: string, refId: string }} participant */
  /** @param {RenderParticipant} participant */
  function ensureMobController(participant) {
    if (!mobArt(participant.refId)) return null;
    const existing = mobControllers.get(participant.id);
    if (existing && existing.mobId === participant.refId) return existing;
    if (existing && existing.timer !== null) clearInterval(existing.timer);
    /** @type {BossController} */
    const controller = {
      participantId: participant.id,
      mobId: participant.refId,
      clip: 'idle',
      frame: 0,
      accum: 0,
      lastTick: Date.now(),
      oneShot: false,
      facing: 1,
      walkUntil: 0,
      timer: null,
    };
    controller.timer = setInterval(() => tickMob(controller), ANIM_TICK_MS);
    mobControllers.set(participant.id, controller);
    return controller;
  }

  /**
   * @param {string} participantId
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  /**
   * @param {string} participantId
   * @param {string} clip
   * @param {{ durationMs?: number }} [options]
   */
  function triggerMobClip(participantId, clip, options = {}) {
    const controller = mobControllers.get(participantId);
    if (!controller || controller.clip === 'death') return;
    if (clip === 'death' || mobClipPriority(clip) >= mobClipPriority(controller.clip)) {
      startMobClip(controller, clip, options);
    }
  }

  /** @param {Set<string>} activeIds */
  /** @param {Set<string>} activeIds */
  function pruneMobControllers(activeIds) {
    for (const [id, controller] of mobControllers) {
      if (activeIds.has(id)) continue;
      if (controller.timer !== null) clearInterval(controller.timer);
      mobControllers.delete(id);
    }
  }

  /** @param {string} participantId */
  function playerImage(participantId) {
    return /** @type {SVGImageElement | null} */ (
      svg.querySelector(
        `.participant[data-participant="${participantId}"] .player-sprite`,
      )
    );
  }

  /** @param {string} participantId */
  function applyPlayerFrame(participantId) {
    const anim = playerAnims.get(participantId);
    const image = playerImage(participantId);
    if (!anim || !image) return;
    image.setAttribute('href', playerFrameUrl(anim.clip, anim.frame, anim.dir));
    if (anim.facing < 0) image.setAttribute('transform', 'scale(-1,1)');
    else image.removeAttribute('transform');
  }

  /** @returns {string | null} */
  function localPlayerId() {
    if (current.localPlayerId) return current.localPlayerId;
    return (current.participants ?? []).find((p) => p.kind === 'player')?.id ?? null;
  }

  /** @param {string} participantId */
  function stopPlayerMove(participantId) {
    const raf = playerMoveRafs.get(participantId);
    if (raf === undefined) return;
    cancelAnimationFrame(raf);
    playerMoveRafs.delete(participantId);
  }

  function stopPlayerMoves() {
    for (const raf of playerMoveRafs.values()) cancelAnimationFrame(raf);
    playerMoveRafs.clear();
  }

  function stopMobMoves() {
    for (const raf of mobMoveRafs.values()) cancelAnimationFrame(raf);
    mobMoveRafs.clear();
  }

  /**
   * Moves a humanoid NPC token along the server-recorded route, cycling the
   * existing walk clip. Monsters never call this: they appear at the final hex
   * and only the trail shows where they came from.
   * @param {SVGGElement} group
   * @param {Array<{q: number, r: number}>} path
   * @param {SVGImageElement | null} image
   * @param {number} facingSign
   * @param {string} directory
   * @param {number} hexSize
   * @param {number} stepMs
   */
  /**
   * @param {any} group
   * @param {Hex[]} path
   * @param {any} image
   * @param {number} facingSign
   * @param {string} directory
   * @param {number} hexSize
   * @param {number} stepMs
   */
  function animateNpcPath(group, path, image, facingSign, directory, hexSize, stepMs) {
    if (path.length < 2 || typeof requestAnimationFrame !== 'function') return;
    const points = path.map((hex) => pixelOf(hex, hexSize));
    const id = group.dataset.participant;
    const clip = playerClip('walk');
    const frameMs = 1000 / clip.fps;
    const totalMs = (points.length - 1) * stepMs;
    const start = performance.now();
    group.setAttribute('transform', `translate(${points[0].x},${points[0].y})`);

    /** @param {number} now */
    const step = (now) => {
      // A frame timestamp can sit slightly before performance.now(); clamping
      // keeps the segment index valid instead of crashing the first frame.
      const elapsed = Math.max(0, now - start);
      const segment = Math.min(points.length - 2, Math.floor(elapsed / stepMs));
      const local = Math.min(1, (elapsed - segment * stepMs) / stepMs);
      const from = points[segment];
      const to = points[segment + 1];
      const x = from.x + (to.x - from.x) * local;
      const y = from.y + (to.y - from.y) * local;
      group.setAttribute('transform', `translate(${x},${y})`);
      if (image) {
        const sign = to.x < from.x ? -1 : 1;
        image.setAttribute('href', playerFrameUrl('walk', Math.floor(elapsed / frameMs), directory));
        if (sign < 0) image.setAttribute('transform', 'scale(-1,1)');
        else image.removeAttribute('transform');
      }
      if (elapsed < totalMs) {
        mobMoveRafs.set(id, requestAnimationFrame(step));
      } else {
        mobMoveRafs.delete(id);
        const last = points[points.length - 1];
        group.setAttribute('transform', `translate(${last.x},${last.y})`);
        if (image) {
          image.setAttribute('href', playerFrameUrl('idle', 0, directory));
          if (facingSign < 0) image.setAttribute('transform', 'scale(-1,1)');
          else image.removeAttribute('transform');
        }
      }
    };
    mobMoveRafs.set(id, requestAnimationFrame(step));
  }

  /**
   * @param {Array<{q: number, r: number}>} path
   * @param {number} hexSize
   * @param {number} durationMs
   */
  /**
   * @param {Hex[]} path
   * @param {number} hexSize
   * @param {number} durationMs
   */
  function drawNpcPath(path, hexSize, durationMs) {
    if (path.length < 2) return;
    const points = path.map((hex) => pixelOf(hex, hexSize));
    const group = svgEl('g', { class: 'npc-path-group' });
    group.style.animationDuration = `${durationMs}ms`;
    group.append(
      svgEl('polyline', {
        points: points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' '),
        class: 'npc-path',
      }),
    );
    for (let i = 1; i < points.length - 1; i += 1) {
      group.append(
        svgEl('circle', {
          cx: points[i].x,
          cy: points[i].y,
          r: 2.2,
          class: 'npc-path-dot',
        }),
      );
    }
    svg.append(group);
  }

  /**
   * @param {any} group
   * @param {Point} from
   * @param {Point} to
   * @param {number} duration
   */
  function animateTokenMove(group, from, to, duration) {
    const id = /** @type {string | undefined} */ (group.dataset?.participant);
    if (id) stopPlayerMove(id);
    if (typeof requestAnimationFrame !== 'function') return;
    group.setAttribute('transform', `translate(${from.x},${from.y})`);
    const start = performance.now();
    /** @param {number} now */
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const x = from.x + (to.x - from.x) * p;
      const y = from.y + (to.y - from.y) * p;
      group.setAttribute('transform', `translate(${x},${y})`);
      if (p < 1) {
        if (id) playerMoveRafs.set(id, requestAnimationFrame(step));
      } else if (id) {
        playerMoveRafs.delete(id);
      }
    };
    const raf = requestAnimationFrame(step);
    if (id) playerMoveRafs.set(id, raf);
  }

  /**
   * Moves an animated monster token along its fresh route. Without this the
   * token stayed on the start hex while its walk clip played in place and only
   * snapped to the destination on the next unrelated redraw.
   * @param {any} group
   * @param {Hex[]} path
   * @param {number} hexSize
   * @param {number} stepMs
   */
  function animateMobPath(group, path, hexSize, stepMs) {
    if (path.length < 2 || typeof requestAnimationFrame !== 'function') return;
    const points = path.map((hex) => pixelOf(hex, hexSize));
    const id = group.dataset.participant;
    const totalMs = (points.length - 1) * stepMs;
    const start = performance.now();
    group.setAttribute('transform', `translate(${points[0].x},${points[0].y})`);
    /** @param {number} now */
    const step = (now) => {
      const elapsed = Math.max(0, now - start);
      const segment = Math.min(points.length - 2, Math.floor(elapsed / stepMs));
      const local = Math.min(1, (elapsed - segment * stepMs) / stepMs);
      const from = points[segment];
      const to = points[segment + 1];
      const x = from.x + (to.x - from.x) * local;
      const y = from.y + (to.y - from.y) * local;
      group.setAttribute('transform', `translate(${x},${y})`);
      if (elapsed < totalMs) {
        mobMoveRafs.set(id, requestAnimationFrame(step));
      } else {
        mobMoveRafs.delete(id);
        const last = points[points.length - 1];
        group.setAttribute('transform', `translate(${last.x},${last.y})`);
      }
    };
    mobMoveRafs.set(id, requestAnimationFrame(step));
  }

  /** @param {string | null} [participantId] */
  function resetPlayerClip(participantId = null) {
    const id = participantId ?? localPlayerId();
    if (!id) return;
    const anim = playerAnims.get(id);
    if (!anim || anim.dead) return;
    anim.oneShot = false;
    anim.clip = anim.base;
    anim.frame = 0;
    anim.accum = 0;
    anim.facing = anim.stanceFacing;
    applyPlayerFrame(id);
  }

  // v1.99.7: walk clips started by a batch route fall back to the stance base
  // when the route tween finishes, even if no further redraw arrives.
  /** @type {Map<string, number>} */
  const walkResetTimers = new Map();

  /**
   * @param {string} id
   * @param {number} durationMs
   */
  function scheduleWalkReset(id, durationMs) {
    const prior = walkResetTimers.get(id);
    if (prior) clearTimeout(prior);
    walkResetTimers.set(
      id,
      setTimeout(() => {
        walkResetTimers.delete(id);
        resetPlayerClip(id);
      }, durationMs + 50),
    );
  }

  function animTick() {
    const now = Date.now();
    const elapsed = animLast ? now - animLast : ANIM_TICK_MS;
    animLast = now;
    for (const [id, anim] of playerAnims) {
      const clip = playerClipFor(anim.dir, anim.clip);
      anim.accum += elapsed;
      const step = 1000 / clip.fps;
      if (anim.accum < step) continue;
      anim.accum = Math.min(anim.accum - step, step);
      if (anim.oneShot) {
        if (anim.dead && anim.frame >= clip.frames - 1) {
          anim.frame = clip.frames - 1;
        } else {
          anim.frame += 1;
          if (anim.frame >= clip.frames) {
            if (anim.dead) {
              anim.frame = clip.frames - 1;
            } else {
              anim.oneShot = false;
              anim.clip = anim.base;
              anim.frame = 0;
              anim.accum = 0;
              anim.facing = anim.stanceFacing;
            }
          }
        }
      } else {
        anim.frame = (anim.frame + 1) % clip.frames;
      }
      applyPlayerFrame(id);
    }
  }

  function ensureAnimTimer() {
    if (animTimer !== null) return;
    animLast = 0;
    animTimer = setInterval(animTick, ANIM_TICK_MS);
  }

  /**
   * Plays a one-shot action clip (walk step, shot, melee swing) and returns to
   * the stance loop when it ends. `facingSign` is -1 for left, 1 for right.
   * @param {string} name
   * @param {number | null} [facingSign]
   */
  /**
   * @param {string} name
   * @param {number | null} [facingSign]
   * @param {string | null} [participantId]
   */
  function playPlayerClip(name, facingSign = null, participantId = null) {
    const id = participantId ?? localPlayerId();
    if (!id) return;
    const anim = ensurePlayerAnim(id);
    if (anim.dead) return;
    anim.clip = name;
    anim.frame = 0;
    anim.accum = 0;
    anim.oneShot = true;
    if (facingSign !== null) anim.facing = facingSign < 0 ? -1 : 1;
    applyPlayerFrame(id);
  }

  /**
   * v0.65: human NPCs share the player sprite but had no one-shot clips, so an
   * enemy shot looked like a frozen idle frame. Swap the frame briefly and
   * restore the stored idle href.
   * @param {string} participantId
   * @param {string} name
   */
  function playHumanClip(participantId, name = 'shoot') {
    const image = /** @type {SVGImageElement | null} */ (
      svg.querySelector(`[data-participant="${participantId}"] .npc-sprite`)
    );
    if (!image) return;
    const dir = image.dataset.dir ?? 'player';
    const idle = image.dataset.idle;
    image.setAttribute('href', playerFrameUrl(name, 0, dir));
    setTimeout(() => {
      if (image.isConnected && idle) image.setAttribute('href', idle);
    }, 260);
  }

  /** @param {string | null} key */
  function setHover(key) {
    if (hoverKeyInternal === key) return;
    if (hoverKeyInternal) polyByKey.get(hoverKeyInternal)?.classList.remove('hover');
    hoverKeyInternal = key;
    if (key) polyByKey.get(key)?.classList.add('hover');
  }

  function draw() {
    const { map, participants, areas = [], highlight = {}, hexSize = 28 } = current;
    currentHexSize = hexSize;
    stopPlayerMoves();
    stopMobMoves();

    // Lay out all hexes and compute the bounding box.
    const hexes = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let r = 0; r < map.height; r++) {
      for (let q = 0; q < map.width; q++) {
        const center = pixelOf({ q, r }, hexSize);
        const corners = cornersOf(center, hexSize);
        for (const c of corners) {
          minX = Math.min(minX, c.x);
          minY = Math.min(minY, c.y);
          maxX = Math.max(maxX, c.x);
          maxY = Math.max(maxY, c.y);
        }
        hexes.push({ hex: { q, r }, key: `${q},${r}`, center, corners });
      }
    }
    const centerByKey = new Map(hexes.map((h) => [h.key, h.center]));
    const left = minX - PADDING;
    const top = minY - PADDING;
    const width = maxX - minX + 2 * PADDING;
    const height = maxY - minY + 2 * PADDING;
    bounds = { left, top, width, height };
    svg.setAttribute('viewBox', `${left} ${top} ${width} ${height}`);
    fxSvg.setAttribute('viewBox', `${left} ${top} ${width} ${height}`);
    // v1.97.5: the battlefield must fill the whole window on any screen
    // (desktop, laptop, non-maximized browser), with no background bands.
    // The hex is the larger of: 30 columns across the screen width, all map
    // rows across the screen height. Both dimensions are then fully covered;
    // any overflow scrolls (the player allows scrolling).
    // Rows are vertically squashed (HEX_Y_SCALE 0.8): row pitch is 1.5 * 0.8
    // = 1.2 hex heights, plus the half-hex caps (0.5 * 0.8).
    const hexUnit = 28;
    const screenHexSize = Math.max(
      window.innerWidth / (30 * Math.sqrt(3)),
      window.innerHeight / (map.height * 1.2 + 0.4),
    );
    const fitScale = screenHexSize / hexUnit;
    view.style.setProperty(
      '--map-height-ratio',
      String(Math.max(0.25, (height * fitScale) / window.innerHeight)),
    );
    const wide = map.width > 20;
    svg.classList.toggle('battle-map-wide', wide);
    // v0.21-fix: the floating damage layer must span the whole wide field, not
    // the visible viewport. Otherwise labels are positioned as a percentage of
    // the viewport and land in the top-right corner after horizontal scrolling.
    view.classList.toggle('battle-map-wide', wide);
    if (wide) {
      svg.style.width = `${width}px`;
      svg.style.height = `${height}px`;
      // The media queries cap .battle-map-view at 760-840px. Inline width alone
      // is not enough when max-width still wins, and the floating damage layer
      // then spans only the viewport: labels for the right half of a 32x16
      // field land outside the visible strip.
      view.style.maxWidth = 'none';
      view.style.width = `${width}px`;
      view.style.height = `${height}px`;
      floatingLayer.style.width = `${width}px`;
      floatingLayer.style.height = `${height}px`;
    } else {
      svg.style.width = '';
      svg.style.height = '';
      view.style.maxWidth = '';
      view.style.width = '';
      view.style.height = '';
      floatingLayer.style.width = '';
      floatingLayer.style.height = '';
    }

    svg.replaceChildren();
    polyByKey = new Map();

    const palette = terrainPalette(current.location);
    const seed = current.seed ?? current.battleId ?? 'battlefield';
    if (current.backgroundUrl) {
      drawBackground(svg, bounds, current.backgroundUrl);
    } else {
      svg.classList.remove('has-bg');
    }
    drawTerrain(svg, bounds, palette, seed, Boolean(current.backgroundUrl));

    const obstacleByKey = new Map(map.obstacles.map((o) => [hexKey(o.hex), o]));
    const selectedKey = highlight.selected ? hexKey(highlight.selected) : null;
    const hoverKey = highlight.hover ? hexKey(highlight.hover) : null;
    // v1.99: HoMM3-style reach shading. In move mode every hex the actor
    // cannot afford with the remaining AP (and the current stance — the
    // server's battleHighlight already prices movement per stance) is dimmed;
    // the actor's own hex stays lit alongside the reachable set.
    const dimByKey = highlight.reachable
      ? new Set(hexes.map((entry) => entry.key).filter((key) => !highlight.reachable.has(key)))
      : null;
    const currentActor = current.currentActorId
      ? participants.find((p) => p.id === current.currentActorId && p.hp > 0)
      : null;
    const currentActorKey = currentActor ? hexKey(currentActor.hex) : null;

    // Hex layer.
    // v1.94: the leftmost column carries a soft green glow so the escape exit
    // reads before the player steps into it. The glow lives in its own layer
    // above the hex fills, so the terrain colour and the reachable/LOS
    // highlights on the base hex stay untouched.
    const escapeGlowLayer = svgEl('g', {
      class: 'escape-zone-layer',
      'pointer-events': 'none',
    });
    for (const { hex, key, corners } of hexes) {
      const classes = ['hex'];
      // v1.89: the leftmost column is the escape zone — stand there for two
      // round-end turns to leave the fight.
      if (hex.q === 0) classes.push('escape-zone');
      const obstacle = obstacleByKey.get(key);
      if (obstacle) classes.push(`obstacle-${obstacle.type}`);
      if (highlight.reachable?.has(key)) classes.push('reachable');
      if (dimByKey?.has(key) && key !== currentActorKey) classes.push('dim');
      if (highlight.los?.has(key)) classes.push('los');
      if (key === selectedKey) classes.push('selected');
      if (key === hoverKey) classes.push('hover');
      if (
        previewArea &&
        hexDistance(previewArea, hex) <= previewArea.radius
      ) {
        classes.push('throw-preview');
      }
      for (const area of areas) {
        if (hexDistance(area.center, hex) <= area.radius) {
          classes.push(`area-${area.kind}`);
        }
      }
      for (const p of participants) {
        if (p.hp <= 0) continue;
        const pendingList =
          Array.isArray(p.pendingAbilities) && p.pendingAbilities.length > 0
            ? p.pendingAbilities
            : p.pendingAbility
              ? [p.pendingAbility]
              : [];
        for (const pending of pendingList) {
          const onLine =
            pending.shape === 'line' &&
            Array.isArray(pending.path) &&
            pending.path.some((cell) => cell.q === hex.q && cell.r === hex.r);
          const inCircle =
            pending.shape !== 'line' &&
            hexDistance(pending.targetHex, hex) <= (pending.radius ?? 0);
          if (onLine || inCircle) {
            const explosive = pending.explosive === true;
            classes.push(
              pending.harmless
                ? 'ability-support'
                : explosive
                  ? 'ability-danger-explosive'
                  : 'ability-danger',
            );
            if (
              explosive &&
              pending.targetHex &&
              pending.targetHex.q === hex.q &&
              pending.targetHex.r === hex.r
            ) {
              classes.push('ability-epicenter');
            }
          }
        }
      }
      const poly = svgEl('polygon', {
        points: corners.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(' '),
        class: classes.join(' '),
        'data-hex': key,
      });
      poly.style.setProperty('--hex-fill', colorForHex(palette, seed, hex.q, hex.r));
      polyByKey.set(key, poly);
      svg.append(poly);
      if (hex.q === 0) {
        escapeGlowLayer.append(
          svgEl('polygon', {
            points: corners.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(' '),
            class: 'escape-zone-glow',
          }),
        );
      }
    }
    // A light grain pass above the hex fills keeps the ground readable without
    // covering the tokens and obstacle sprites that are appended next.
    svg.append(
      svgEl('rect', {
        x: bounds.left,
        y: bounds.top,
        width: bounds.width,
        height: bounds.height,
        fill: 'url(#terrain-grain)',
        class: 'terrain-grain terrain-grain-overlay',
        opacity: 0.16,
      }),
    );
    // v1.94: the escape glow sits above the hex fills but below obstacles,
    // crates and tokens that are appended next.
    if (escapeGlowLayer.childNodes.length > 0) svg.append(escapeGlowLayer);

    // restore the hover outline after a rebuild
    if (hoverKeyInternal) polyByKey.get(hoverKeyInternal)?.classList.add('hover');

    // v1.99: an explicit highlight (move mode) already carries its own reach
    // classes; otherwise re-apply the persistent reach shading in place.
    reachShadeDrawn = Boolean(highlight.reachable);
    if (reachShade && !reachShadeDrawn) applyReachShade();

    // The current actor's hex keeps a pulsing outline until the next update.
    if (current.currentActorId) {
      const actor = participants.find((p) => p.id === current.currentActorId && p.hp > 0);
      if (actor) polyByKey.get(hexKey(actor.hex))?.classList.add('turn-glow');
    }

    // Painted ground marks live above the hex fill but below obstacles,
    // crates, forage and participant tokens.
    decalLayer = svgEl('g', {
      class: 'battle-decal-layer',
      'pointer-events': 'none',
    });
    svg.append(decalLayer);
    for (const mark of impactDecals) {
      appendDecalMark(decalLayer, mark.hex, mark.kind);
    }

    // v0.5: a fresh route is consumed once via moveSeq. The first draw after
    // a reconnect seeds the counters without replaying old moves.
    // v1.99.7: player routes (batch walk) use the same guard as mob routes.
    /** @type {Map<string, Array<{q: number, r: number}>>} */
    const freshMoves = new Map();
    for (const p of participants) {
      const seq = p.moveSeq ?? 0;
      const previous = lastMobSeq.get(p.id) ?? 0;
      if (
        mobSeqReady &&
        seq > previous &&
        Array.isArray(p.movePath) &&
        p.movePath.length > 1
      ) {
        freshMoves.set(p.id, p.movePath);
      }
      lastMobSeq.set(p.id, seq);
    }
    mobSeqReady = true;

    // Obstacle sprites sit above the hex fill but below the tokens. The
    // polygon keeps its own styling, so it remains a valid fallback.
    // v1.97.2 TZ scale: props are larger than a hex and stand on it (bottom
    // edge at the hex bottom, body rising above the cell), like characters.
    const TALL_OBSTACLES = new Set(['wall', 'tree', 'rock', 'small_building']);
    for (const [key, obstacle] of obstacleByKey) {
      if (!obstacle.image) continue;
      const center = centerByKey.get(key);
      if (!center) continue;
      // v1.99.2: decorative props slightly smaller (bush 0.85, low 1.3) so
      // they stay scenery; a fir is ~2 human heights (a human is 2.2 hexes).
      const size = hexSize * (obstacle.type === 'tree' ? 4.4 : TALL_OBSTACLES.has(obstacle.type) ? 2.2 : obstacle.type === 'bush' ? 0.85 : 1.3);
      svg.append(
        svgSprite(
          [obstacle.image],
          `obstacle-sprite obstacle-${obstacle.type}`,
          center.x - size / 2,
          center.y + hexSize * 0.55 - size,
          size,
        ),
      );
    }

    if (current.context?.caravanId !== undefined) {
      drawCaravanTruck(svg, map, hexSize);
    }

    // v0.6: mine crates sit above obstacles and below tokens. They are only
    // clickable while unopened; the battle screen turns that click into an
    // openCrate action.
    for (const crate of current.crates ?? []) {
      if (crate.opened) continue;
      const key = hexKey(crate.hex);
      const center = centerByKey.get(key) ?? pixelOf(crate.hex, hexSize);
      const size = hexSize * 1.05;
      const g = svgEl('g', {
        class: 'battle-crate',
        'data-hex': key,
        'data-crate-id': crate.id,
        transform: `translate(${center.x},${center.y})`,
      });
      // The map also has many decorative wood crates as obstacles. The loot
      // crate must read as different: metal body, gold pulse and a marker.
      g.append(svgEl('ellipse', {
        cx: 0,
        cy: size * 0.08,
        rx: size * 0.58,
        ry: size * 0.38,
        class: 'battle-crate-glow',
      }));
      const image = svgSprite(
        ['/assets/obstacles/crate_metal.png', '/assets/obstacles/crate_wood.png'],
        'battle-crate-sprite',
        -size / 2,
        -size / 2,
        size,
      );
      image.setAttribute('data-hex', key);
      image.setAttribute('data-crate-id', crate.id);
      const marker = svgEl('text', {
        y: -size * 0.62,
        'text-anchor': 'middle',
        class: 'battle-crate-marker',
        'font-size': size * 0.4,
      });
      marker.textContent = '✦';
      g.append(image, marker);
      svg.append(g);
    }

    // v0.70: wild mushroom patches. Clicking an adjacent patch gathers it.
    for (const patch of current.forageables ?? []) {
      if (patch.gathered) continue;
      const key = hexKey(patch.hex);
      const center = centerByKey.get(key) ?? pixelOf(patch.hex, hexSize);
      // v1.99.2: gatherable patches are slightly taller (~0.48 hex) so they
      // read as clickable resources; the sprite art fills its whole frame.
      const size = hexSize * 0.48;
      const g = svgEl('g', {
        class: 'battle-forage',
        'data-hex': key,
        'data-forage-id': patch.id,
        transform: `translate(${center.x},${center.y})`,
      });
      g.append(svgEl('ellipse', {
        cx: 0,
        cy: size * 0.12,
        rx: size * 0.52,
        ry: size * 0.3,
        class: 'battle-forage-glow',
      }));
      // Art 48: painted forage props; items with an animated row play the
      // 4-frame ready loop at 6 fps via the shared sprite timer.
      const hasAnim = FORAGE_ANIM_KEYS.has(patch.itemId);
      const image = svgSprite(
        [`/assets/forage/${patch.itemId}.png`, `/assets/icons/loot/${patch.itemId}.png`],
        'battle-forage-sprite',
        -size * 0.45,
        -size * 0.78,
        size * 0.9,
      );
      if (hasAnim) {
        image.setAttribute('data-forage-key', patch.itemId);
        image.setAttribute('data-frame', '0');
        image.setAttribute('href', `/assets/forage/anim/${patch.itemId}_ready_0.png`);
      }
      image.setAttribute('data-hex', key);
      image.setAttribute('data-forage-id', patch.id);
      const marker = svgEl('text', {
        y: -size * 0.58,
        'text-anchor': 'middle',
        class: 'battle-forage-marker',
        'font-size': size * 0.32,
      });
      marker.textContent = patch.itemId === 'wood' ? '🪵' : '✿';
      g.append(image, marker);
      svg.append(g);
    }

    // Burning/foggy hexes get an animated effect layer above the ground but
    // under the tokens and NPC trails.
    drawAreaEffects(svg, hexes, areas, hexSize);

    // v1.07: telegraphed robot lasers draw a visible beam line through the
    // centre of their path hexes, under the tokens.
    for (const p of participants) {
      if (p.hp <= 0) continue;
      const pendingList =
        Array.isArray(p.pendingAbilities) && p.pendingAbilities.length > 0
          ? p.pendingAbilities
          : p.pendingAbility
            ? [p.pendingAbility]
            : [];
      for (const pending of pendingList) {
        if (pending.shape !== 'line') continue;
        const axis = pending.axis?.length ? pending.axis : pending.path ?? [];
        if (axis.length === 0) continue;
        const from = pixelOf(p.hex, hexSize);
        const to = pixelOf(axis[axis.length - 1], hexSize);
        svg.append(
          svgEl('line', {
            x1: from.x.toFixed(2),
            y1: from.y.toFixed(2),
            x2: to.x.toFixed(2),
            y2: to.y.toFixed(2),
            class: 'laser-telegraph',
            'data-participant': p.id,
          }),
        );
      }
    }

    // v0.66: assassination stealth. Every enemy shows its perception radius;
    // the circle shrinks while the player crouches, which matches the server's
    // detection range, and turns red once that enemy has spotted a player.
    if (current.context?.missionStealth) {
      const viewer = participants.find(
        (p) => p.kind === 'player' && (p.side ?? 'player') === 'player' && p.hp > 0,
      );
      const crouched = viewer?.position === 'crouch';
      for (const p of participants) {
        if (p.kind !== 'mob' || p.hp <= 0) continue;
        if ((p.side ?? 'enemy') !== 'enemy') continue;
        const base = p.aggroRadius ?? 0;
        if (base <= 0) continue;
        const reach = crouched ? p.aggroRadiusCrouch ?? Math.ceil(base / 2) : base;
        const center = pixelOf(p.hex, hexSize);
        const rx = reach * Math.sqrt(3) * hexSize;
        svg.append(
          svgEl('ellipse', {
            cx: center.x,
            cy: center.y,
            rx,
            ry: rx * HEX_Y_SCALE,
            class: p.aware === true ? 'aggro-ring aware' : 'aggro-ring',
            'data-participant': p.id,
            'data-crouch': crouched ? 'true' : 'false',
          }),
        );
      }
    }

    // v0.5: the NPC trail sits under the tokens. It fades on its own; any
    // subsequent battle redraw rebuilds the SVG and clears it.
    for (const path of freshMoves.values()) {
      drawNpcPath(
        path,
        hexSize,
        Math.max(1400, (path.length - 1) * PLAYER_MOVE_MS + 700),
      );
    }

    // Participant layer. Dead bosses stay on the map to hold their death frame
    // (spec 6.5); every other dead participant is removed as before.
    const activeParticipantIds = new Set(participants.map((p) => p.id));
    for (const p of participants) {
      const boss = p.kind === 'mob' ? bossArt(p.refId) : null;
      const robot = p.kind === 'mob' && !boss ? robotArt(p.refId) : null;
      const mobAnimation = p.kind === 'mob' && !boss && !robot ? mobArt(p.refId) : null;
      if (
        p.hp <= 0 &&
        !boss &&
        !robot &&
        !mobAnimation &&
        !(p.kind === 'player' && playerHasDeath(playerSpriteDir(p.gender, p.armorClass)))
      ) continue;
      const center = pixelOf(p.hex, hexSize);
      const movePath = freshMoves.get(p.id) ?? null;
      const tweenable = Boolean(p.isHuman || mobAnimation || boss || robot);
      const startCenter = movePath && tweenable
        ? pixelOf(movePath[0], hexSize)
        : center;
      const bossFlags = boss && p.isGolden ? ' boss-golden' : boss && p.isElite ? ' boss-elite' : '';
      const g = svgEl('g', {
        class: `participant ${p.kind}${
          p.side === 'player' && p.kind !== 'player' ? ' ally' : ''
        }${
          p.kind === 'mob'
            ? ` mob-${p.refId}${p.isGolden ? ' golden' : ''}${p.isElite ? ' elite' : ''}${bossFlags}`
            : ''
        }`,
        transform: `translate(${startCenter.x},${startCenter.y})`,
        'data-participant': p.id,
        'data-hex': hexKey(p.hex),
      });
      // Contact shadow: a soft ellipse under the token that moves with the
      // group. It is the first child so every sprite, bar and badge paints over
      // it. Bosses are drawn larger than a hex, so the shadow follows their
      // scale instead of staying token-sized.
      const shadowScale = boss ? Math.max(1, Math.min(1.9, (boss.scale ?? 1) / 1.1)) : 1;
      g.append(
        svgEl('ellipse', {
          class: 'token-shadow',
          cx: 0,
          cy: hexSize * 0.4,
          rx: hexSize * 0.32 * shadowScale,
          ry: hexSize * 0.1 * shadowScale,
        }),
      );

      /** @type {SVGImageElement | null} */
      let npcImage = null;
      let npcFacingSign = 1;

      // HP bar (20×2) above the token.
      const barW = 20;
      const hpPct = p.hpMax > 0 ? Math.max(0, Math.min(1, p.hp / p.hpMax)) : 0;
      g.append(svgEl('rect', { x: -barW / 2, y: -hexSize * 0.85, width: barW, height: 2, class: 'hp-bg' }));
      g.append(
        svgEl('rect', {
          x: -barW / 2,
          y: -hexSize * 0.85,
          width: barW * hpPct,
          height: 2,
          class: 'hp-fill',
        }),
      );

      if (p.zoneHp) {
        const barW = 4;
        const gap = 1;
        const totalW = ZONE_ORDER.length * barW + (ZONE_ORDER.length - 1) * gap;
        let x = -totalW / 2;
        const y = hexSize * 0.45;
        for (const zoneName of ZONE_ORDER) {
          const zone = p.zoneHp[zoneName];
          if (!zone) continue;
          g.append(svgEl('rect', {
            x, y, width: barW, height: 2, class: 'zone-hp-bg',
          }));
          const ratio = zone.hpMax > 0 ? Math.max(0, Math.min(1, zone.hp / zone.hpMax)) : 0;
          g.append(svgEl('rect', {
            x,
            y,
            width: barW * ratio,
            height: 2,
            class: `zone-hp-fill ${zoneHpClass(zone)}`,
          }));
          x += barW + gap;
        }
      }

      if (p.kind === 'player') {
        // The stance loop follows the server position; one-shot action clips
        // finish on their own and fall back to it. Faction bundles carry a
        // one-shot death clip and keep the fallen token on the map.
        // v1.04fix: faction skin art belongs to faction NPCs/patrols; the
        // player keeps the normal gender/armor-class sheets.
        const dir = playerSpriteDir(p.gender, p.armorClass);
        const anim = ensurePlayerAnim(p.id);
        anim.base = basePlayerClip(p.position);
        anim.dir = dir;
        anim.stanceFacing = mirrorsFacing(p.facing) ? -1 : 1;
        const canShowDeath = playerHasDeath(dir);
        if (p.hp <= 0 && canShowDeath) {
          anim.dead = true;
          anim.oneShot = true;
          if (anim.clip !== 'death') {
            anim.clip = 'death';
            anim.frame = 0;
            anim.accum = 0;
            anim.facing = anim.stanceFacing;
          }
        } else {
          anim.dead = false;
          if (!anim.oneShot) {
            if (anim.clip !== anim.base) {
              anim.clip = anim.base;
              anim.frame = 0;
              anim.accum = 0;
            }
            anim.facing = anim.stanceFacing;
          }
        }
        // v1.97.2 TZ reference: the hex is a foot tile, not a container. A
        // character stands ~2 hexes tall (feet on their hex, head two rows
        // above), per the TimeZero measurements the player took with a ruler
        // (docs/battle-ux-reference.md). The image box is anchored at the
        // token center: feet slightly below it, body extending upward.
        const size = hexSize * 2.2;
        const image = svgEl('image', {
          class: 'player-sprite',
          x: -size / 2,
          y: hexSize * 0.4 - size,
          width: size,
          height: size,
          preserveAspectRatio: 'xMidYMid meet',
        });
        image.setAttribute(
          'href',
          playerFrameUrl(anim.clip, anim.frame, anim.dir),
        );
        if (anim.facing < 0) image.setAttribute('transform', 'scale(-1,1)');
        g.append(image);
        ensureAnimTimer();

        const previousHex = lastPlayerHexById.get(p.id);
        const movedFrom = previousHex &&
          (previousHex.q !== p.hex.q || previousHex.r !== p.hex.r)
          ? previousHex
          : null;
        lastPlayerHexById.set(p.id, { q: p.hex.q, r: p.hex.r });
        const route = freshMoves.get(p.id) ?? null;
        if (movedFrom && !route) {
          animateTokenMove(g, pixelOf(movedFrom, hexSize), center, PLAYER_MOVE_MS);
        }
        if (route && route.length > 1) {
          // v1.99.7: batch walk — the anim controller supplies walk frames
          // while a plain transform tween replays the server route; the clip
          // falls back to the stance base after arrival.
          anim.clip = 'walk';
          anim.frame = 0;
          anim.accum = 0;
          // applyPlayerFrame queries the DOM, but the token group is not
          // attached to the svg yet at this point — set the frame directly.
          image.setAttribute('href', playerFrameUrl(anim.clip, anim.frame, anim.dir));
          scheduleWalkReset(p.id, (route.length - 1) * PLAYER_MOVE_MS);
          animateMobPath(g, route, hexSize, PLAYER_MOVE_MS);
        }
      } else if (boss) {
        // v0.7: boss check runs before the isHuman branch — bandit_leader has
        // the human tag and must not be drawn with the player atlas.
        const controller = ensureBossController(p);
        if (controller) {
          controller.facing = mirrorsFacing(p.facing) ? -1 : 1;
          if (p.hp <= 0 && controller.clip !== 'death') startBossClip(controller, 'death');
          // v1.97.2 TZ scale: bosses tower over the small hexes too.
          const size = hexSize * boss.scale * 1.4;
          const image = svgEl('image', {
            class: 'boss-sprite',
            x: -size / 2,
            y: hexSize * 0.4 - size,
            width: size,
            height: size,
            preserveAspectRatio: 'xMidYMid meet',
          });
          const frameUrl = bossFrameUrl(controller.mobId, controller.clip, controller.frame);
          if (frameUrl) image.setAttribute('href', frameUrl);
          if (controller.facing < 0) image.setAttribute('transform', 'scale(-1,1)');
          g.append(image);
          // Static icon fallback: a missing atlas hides the image and shows the
          // ordinary mob sprite, so a bad asset never breaks the battle map.
          const files = p.isGolden
            ? [`${p.refId}_golden.png`, `${p.refId}_elite.png`, `${p.refId}.png`]
            : p.isElite
              ? [`${p.refId}_elite.png`, `${p.refId}.png`]
              : [`${p.refId}.png`];
          // v1.97.2 TZ scale: the fallback matches the animated token box.
          const fallbackSize = hexSize * 1.1 * 1.7;
          const fallback = svgSprite(
            files.map((file) => `/assets/mobs/${file}`),
            'mob-icon boss-fallback',
            -fallbackSize / 2,
            -fallbackSize / 2,
            fallbackSize,
          );
          fallback.style.display = 'none';
          image.addEventListener('error', () => {
            image.style.display = 'none';
            fallback.style.display = '';
          });
          g.append(fallback);
        }
      } else if (robot) {
        const controller = ensureRobotController(p);
        if (controller) {
          controller.facing = mirrorsFacing(p.facing) ? -1 : 1;
          if (p.hp <= 0 && controller.clip !== 'death') startRobotClip(controller, 'death');
          const size = hexSize * 1.1 * 1.7;
          const image = svgEl('image', {
            class: 'robot-sprite mob-sprite',
            x: -size / 2,
            y: hexSize * 0.4 - size,
            width: size,
            height: size,
            preserveAspectRatio: 'xMidYMid meet',
          });
          const frameUrl = robotFrameUrl(controller.mobId, controller.clip, controller.frame);
          if (frameUrl) image.setAttribute('href', frameUrl);
          if (controller.facing < 0) image.setAttribute('transform', 'scale(-1,1)');
          g.append(image);
          // v1.97.2 TZ scale: the fallback matches the animated token box.
          const fallbackSize = hexSize * 1.1 * 1.7;
          const fallback = svgSprite(
            [`/assets/mobs/${p.refId}.png`],
            'mob-icon robot-fallback',
            -fallbackSize / 2,
            -fallbackSize / 2,
            fallbackSize,
          );
          fallback.style.display = 'none';
          image.addEventListener('error', () => {
            image.style.display = 'none';
            fallback.style.display = '';
          });
          g.append(fallback);
        }
      } else if (mobAnimation) {
        // v0.21: animated ordinary mobs use their own 4x4 atlas. Golden/elite
        // variants reuse the same frames with the participant CSS filter.
        const controller = ensureMobController(p);
        if (controller) {
          controller.facing = mirrorsFacing(p.facing) ? -1 : 1;
          if (p.hp <= 0 && controller.clip !== 'death') startMobClip(controller, 'death');
          // v1.97.2 TZ scale: mobs render ~2 hexes tall like the tokens.
          const size = hexSize * mobAnimation.scale * 1.7;
          const image = svgEl('image', {
            class: 'mob-sprite',
            x: -size / 2,
            y: hexSize * 0.4 - size,
            width: size,
            height: size,
            preserveAspectRatio: 'xMidYMid meet',
          });
          const frameUrl = mobFrameUrl(p.refId, controller.clip, controller.frame);
          if (frameUrl) image.setAttribute('href', frameUrl);
          if (controller.facing < 0) image.setAttribute('transform', 'scale(-1,1)');
          g.append(image);
          // Static idle frame is a fallback if one atlas frame is missing.
          const fallback = svgSprite(
            [`/assets/mobs/${p.refId}.png`],
            'mob-icon mob-animation-fallback',
            -size / 2,
            -size / 2,
            size,
          );
          fallback.style.display = 'none';
          image.addEventListener('error', () => {
            image.style.display = 'none';
            fallback.style.display = '';
          });
          g.append(fallback);
        }
      } else if (p.isHuman) {
        // v0.5: human NPCs use the player sprite. They stand on the idle frame
        // and switch to the walk clip only while following a fresh move path.
        const size = hexSize * 2.2;
        const image = svgEl('image', {
          class: 'player-sprite npc-sprite',
          x: -size / 2,
          y: hexSize * 0.4 - size,
          width: size,
          height: size,
          preserveAspectRatio: 'xMidYMid meet',
        });
        image.setAttribute('href', playerFrameUrl('idle', 0, playerSpriteDir(p.gender, p.armorClass, p.factionId)));
        image.dataset.dir = playerSpriteDir(p.gender, p.armorClass, p.factionId);
        image.dataset.idle = playerFrameUrl('idle', 0, playerSpriteDir(p.gender, p.armorClass, p.factionId));
        npcFacingSign = mirrorsFacing(p.facing) ? -1 : 1;
        if (npcFacingSign < 0) image.setAttribute('transform', 'scale(-1,1)');
        g.append(image);
        npcImage = /** @type {SVGImageElement} */ (image);
      } else {
        const label = svgEl('text', { y: 6, 'text-anchor': 'middle', class: 'participant-label' });
        label.textContent = (t(p.mobNameKey ?? '') || '?').charAt(0).toUpperCase();
        g.append(label);
      }

      const pos = svgEl('text', {
        x: hexSize * 0.45,
        y: hexSize * 0.75,
        'text-anchor': 'middle',
        class: 'position-icon',
      });
      pos.textContent = POSITION_ICON[p.position] ?? '';
      g.append(pos);

      // v0.2-A2: a small arrow on the token rim shows the facing direction.
      // Purely visual: it has no pointer events and does not affect clicks.
      if (typeof p.facing === 'number') {
        const deg = FACING_ANGLE_DEG[p.facing] ?? 0;
        const rad = (deg * Math.PI) / 180;
        const dist = hexSize * 0.62;
        const arrow = svgEl('polygon', {
          points: '4,0 -3,-3 -3,3',
          class: 'facing-arrow',
          transform: `translate(${(dist * Math.cos(rad)).toFixed(2)},${(
            dist * Math.sin(rad)
          ).toFixed(2)}) rotate(${deg})`,
        });
        g.append(arrow);
      }

      // Static icon fallback for unanimated mobs only. Animated mobs, robots
      // and bosses already append their own hidden fallback; drawing this icon
      // as well put a second, unmirrored sprite on top of the animation.
      if (
        p.kind === 'mob' &&
        p.refId &&
        !p.isHuman &&
        !boss &&
        !robot &&
        !mobAnimation
      ) {
        const spriteRef = p.spriteId ?? p.refId;
        const files = p.isGolden
          ? [`${spriteRef}_golden.png`, `${spriteRef}_elite.png`, `${spriteRef}.png`]
          : p.isElite
            ? [`${spriteRef}_elite.png`, `${spriteRef}.png`]
            : [`${spriteRef}.png`];
        const size = hexSize * 1.1;
        g.append(
          svgSprite(
            files.map((file) => `/assets/mobs/${file}`),
            'mob-icon',
            -size / 2,
            -size / 2,
            size,
          ),
        );
      }

      appendTokenEffects(g, p, hexSize);
      svg.append(g);

      if (mobAnimation && movePath) {
        triggerMobClip(p.id, 'walk', {
          durationMs: Math.max(PLAYER_MOVE_MS, (movePath.length - 1) * PLAYER_MOVE_MS),
        });
      }
      if (p.isHuman && p.kind !== 'player' && !mobAnimation && movePath) {
        animateNpcPath(
          g,
          movePath,
          npcImage,
          npcFacingSign,
          playerSpriteDir(p.gender, p.armorClass, p.factionId),
          hexSize,
          PLAYER_MOVE_MS,
        );
      } else if (movePath && (mobAnimation || boss || robot)) {
        // Boss and robot sprites also walk along the route, not in place.
        animateMobPath(g, movePath, hexSize, PLAYER_MOVE_MS);
      }
      // A fresh server route starts the walk loop; it falls back to idle after
      // the path duration even if no further state update arrives.
      if (boss && movePath) {
        triggerBossClip(p.id, 'walk', {
          durationMs: Math.max(PLAYER_MOVE_MS, (movePath.length - 1) * PLAYER_MOVE_MS),
        });
      }
      if (robot && movePath) {
        triggerRobotClip(p.id, 'walk', {
          durationMs: Math.max(PLAYER_MOVE_MS, (movePath.length - 1) * PLAYER_MOVE_MS),
        });
      }
    }
    if (
      svg.querySelector('.token-fx-sprite') ||
      svg.querySelector('.battle-forage-sprite[data-forage-key]')
    ) {
      ensureSpriteTimer();
    }
    pruneBossControllers(activeParticipantIds);
    pruneRobotControllers(activeParticipantIds);
    pruneMobControllers(activeParticipantIds);
  }

  /** @param {MouseEvent} e */
  function hexFromEvent(e) {
    // v1.47: tokens, crates and forage props contain child elements (sprites,
    // shadows, HP bars, glows) that do not carry data-hex themselves. Walk up
    // to the nearest [data-hex] ancestor so clicking any part of a token or
    // prop selects its hex, not only the exposed polygon edge.
    const raw = /** @type {any} */ (e.target);
    const element = raw instanceof Element ? raw : null;
    const carrier = element?.closest?.('[data-hex]') ?? null;
    const elementData = /** @type {any} */ (element)?.dataset?.hex ?? null;
    const key =
      carrier?.getAttribute('data-hex') ??
      (raw?.dataset?.hex ?? elementData ?? null);
    if (!key) return null;
    const [q, r] = key.split(',').map(Number);
    return { q, r };
  }

  /** @param {MouseEvent} e */
  function onClick(e) {
    const hex = hexFromEvent(e);
    if (hex && current.onHexClick) current.onHexClick(hex, e);
  }

  /** @param {MouseEvent} e */
  function onOver(e) {
    const hex = hexFromEvent(e);
    setHover(hex ? hexKey(hex) : null);
    if (current.onHexHover) current.onHexHover(hex);
  }

  /** @param {MouseEvent} e */
  function onOut(e) {
    const target = /** @type {any} */ (e.target);
    const related = /** @type {any} */ (e.relatedTarget);
    if (!target?.dataset?.hex) return;
    // Moving straight from one hex to a neighbour fires mouseout before
    // mouseover. Treating that as leaving the field flickered the hint and
    // gather cursor; only a real exit clears the hover state.
    if (related?.dataset?.hex) return;
    setHover(null);
    if (current.onHexHover) current.onHexHover(null);
  }

  svg.addEventListener('click', onClick);
  svg.addEventListener('mouseover', onOver);
  svg.addEventListener('mouseout', onOut);

  /**
   * @param {Element | null | undefined} element
   * @param {string} className
   */
  function restart(element, className) {
    if (!element) return;
    element.classList.remove(className);
    // Force a reflow so an identical animation can be replayed.
    void element.getBoundingClientRect();
    element.classList.add(className);
    element.addEventListener('animationend', () => element.classList.remove(className), {
      once: true,
    });
  }

  // Decal art fills different amounts of its 64 px canvas; these factors keep
  // a bullet hole small and a crater large relative to the hex.
  const DECAL_SCALE = {
    bullet_hole: 1.05,
    crack_web: 1.55,
    burn_scorch: 1.35,
    scorch_mark: 1.55,
    explosion_crater: 2.0,
    blood_splatter: 1.35,
  };

  /**
   * @param {SVGElement} layer
   * @param {Hex} hex
   * @param {string} kind
   */
  function appendDecalMark(layer, hex, kind) {
    const decal = decalFor(kind);
    if (!decal) return;
    const center = pixelOf(hex, currentHexSize);
    const r = currentHexSize;
    const g = svgEl('g', {
      class: `fx-impact fx-impact-${kind} battle-decal`,
      transform: `translate(${center.x},${center.y})`,
      'data-kind': kind,
    });
    // The source canvas is 64 px; per-decal scale keeps a bullet hole small
    // and a crater large.
    const size = r * (DECAL_SCALE[/** @type {keyof typeof DECAL_SCALE} */ (decal)] ?? 1.55);
    g.append(
      svgEl('image', {
        href: `/assets/fx/decals/${decal}.png`,
        x: -size / 2,
        y: -size / 2,
        width: size,
        height: size,
        class: `fx-decal fx-decal-${decal}`,
      }),
    );
    layer.append(g);
  }

  /**
   * @param {Hex} hex
   * @param {string} kind
   */
  function appendImpactMark(hex, kind) {
    const decal = decalFor(kind);
    if (decal) {
      impactDecals.push({ hex, kind });
      if (impactDecals.length > 80) impactDecals.shift();
      if (decalLayer) {
        if (decalLayer.childElementCount > 80) decalLayer.firstElementChild?.remove();
        appendDecalMark(decalLayer, hex, kind);
      }
      return;
    }
    if (!fxSvg.isConnected) return;
    const profile = effectProfile(kind);
    const center = pixelOf(hex, currentHexSize);
    const g = svgEl('g', {
      class: `fx-impact fx-impact-${kind}`,
      transform: `translate(${center.x},${center.y})`,
    });
    const r = currentHexSize;
    if (kind === 'rocket' || kind === 'grenade') {
      // A crater, not a black hex. The transient `.fx-blast-cell` shows the
      // radius; this persistent mark only bakes the impact point into the
      // ground so a long fight accumulates soot instead of black blobs.
      g.append(svgEl('circle', { r: r * 0.42, class: 'fx-scorch' }));
      g.append(svgEl('circle', { r: r * 0.2, class: 'fx-scorch-core' }));
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * Math.PI * 2;
        g.append(
          svgEl('line', {
            x1: Math.cos(angle) * r * 0.22,
            y1: Math.sin(angle) * r * 0.22,
            x2: Math.cos(angle) * r * 0.56,
            y2: Math.sin(angle) * r * 0.56,
            class: 'fx-debris',
          }),
        );
      }
    } else if (
      kind === 'laser' ||
      kind === 'plasma' ||
      kind === 'gauss' ||
      kind === 'flare'
    ) {
      g.append(svgEl('circle', { r: r * 0.22, class: 'fx-burn-spot' }));
      g.append(svgEl('circle', { r: r * 0.4, class: 'fx-burn-ring' }));
    } else if (kind === 'melee') {
      g.append(
        svgEl('path', {
          d: `M ${-r * 0.5} ${r * 0.18} Q 0 ${-r * 0.48} ${r * 0.5} ${r * 0.18}`,
          class: 'fx-slash-mark',
        }),
      );
    } else if (kind === 'shotgun') {
      for (const [dx, dy] of [[-0.18, 0.05], [0.1, -0.08], [0.2, 0.16]]) {
        g.append(
          svgEl('circle', {
            cx: r * dx,
            cy: r * dy,
            r: r * 0.055,
            class: 'fx-bullet-hole',
          }),
        );
      }
    } else {
      g.append(svgEl('circle', { r: r * 0.075, class: 'fx-bullet-hole' }));
      g.append(svgEl('circle', { r: r * 0.16, class: 'fx-bullet-ring' }));
    }
    g.dataset.kind = kind;
    g.dataset.color = profile.color;
    fxSvg.append(g);
    // Persistent marks are cheap, but a long fight should not grow the DOM
    // forever. Keep the newest 80; older bullet holes fade out of the cap.
    const marks = fxSvg.querySelectorAll('.fx-impact');
    if (marks.length > 80) marks[0].remove();
  }

  /**
   * @param {Hex} center
   * @param {number} radius
   * @returns {Hex[]}
   */
  function blastCells(center, radius) {
    const cells = [];
    const seen = new Set();
    /** @type {Hex[]} */
    const queue = [center];
    while (queue.length > 0) {
      const hex = queue.shift();
      if (!hex) break;
      const key = hexKey(hex);
      if (seen.has(key)) continue;
      seen.add(key);
      if (hexDistance(center, hex) > radius) continue;
      if (
        hex.q < 0 ||
        hex.r < 0 ||
        hex.q >= current.map.width ||
        hex.r >= current.map.height
      ) {
        continue;
      }
      cells.push(hex);
      for (const next of hexNeighbors(hex)) queue.push(next);
    }
    return cells;
  }

  /**
   * @param {Hex} centerHex
   * @param {number} [radius]
   * @param {string} [kind]
   */
  function addBlast(centerHex, radius = 1, kind = 'rocket') {
    if (!fxSvg.isConnected) return;
    const center = pixelOf(centerHex, currentHexSize);
    const g = svgEl('g', { class: `fx-blast fx-blast-${kind}` });
    for (const hex of blastCells(centerHex, radius)) {
      const c = pixelOf(hex, currentHexSize);
      const points = cornersOf(c, currentHexSize)
        .map((point) => `${point.x},${point.y}`)
        .join(' ');
      g.append(svgEl('polygon', { points, class: 'fx-blast-cell' }));
      // The tracer already marked the centre. Neighbours get a faint soot dot
      // instead of a full crater; seven overlapping craters read as one black
      // blob and hide the battlefield.
      if (hex.q !== centerHex.q || hex.r !== centerHex.r) {
        g.append(
          svgEl('circle', {
            cx: c.x,
            cy: c.y,
            r: currentHexSize * 0.13,
            class: 'fx-soot',
          }),
        );
      }
    }
    g.append(
      svgEl('circle', {
        cx: center.x,
        cy: center.y,
        r: currentHexSize * 0.9,
        class: 'fx-blast-ring',
      }),
    );
    g.append(
      svgEl('circle', {
        cx: center.x,
        cy: center.y,
        r: currentHexSize * 0.35,
        class: 'fx-blast-core',
      }),
    );
    fxSvg.append(g);
    setTimeout(() => g.remove(), 950);
  }

  /**
   * One-shot 4-frame painted effect (art 50 cast schools / art 52 combat vfx)
   * in the FX overlay so the map redraw never erases it.
   * @param {Hex} hex
   * @param {string} basePath
   * @param {string} name
   * @param {string} className
   * @param {number} sizeFactor
   * @param {number} frameMs
   */
  function playFrameFx(hex, basePath, name, className, sizeFactor, frameMs) {
    if (!fxSvg.isConnected) return;
    const center = pixelOf(hex, currentHexSize);
    const size = currentHexSize * sizeFactor;
    const image = svgEl('image', {
      class: className,
      href: `${basePath}/${name}_0.png`,
      x: center.x - size / 2,
      y: center.y - size / 2,
      width: size,
      height: size,
      preserveAspectRatio: 'xMidYMid meet',
    });
    image.setAttribute('pointer-events', 'none');
    fxSvg.append(image);
    let frame = 0;
    const timer = setInterval(() => {
      if (!image.isConnected) {
        clearInterval(timer);
        return;
      }
      frame += 1;
      if (frame >= 4) {
        clearInterval(timer);
        image.remove();
        return;
      }
      image.setAttribute('href', `${basePath}/${name}_${frame}.png`);
    }, frameMs);
  }

  /**
   * @param {Hex} hex
   * @param {string} kind
   */
  function playCombatFx(hex, kind) {
    playFrameFx(hex, '/assets/fx/combat', kind, `fx-combat-sprite fx-combat-${kind}`, 3, COMBAT_FX_FRAME_MS);
  }

  /**
   * @param {Hex} hex
   * @param {string} school
   */
  function playCastFx(hex, school) {
    playFrameFx(hex, '/assets/fx/abilities', school, `fx-cast-sprite fx-cast-${school}`, 2.6, CAST_FX_FRAME_MS);
  }

  /**
   * @param {string} kind
   * @param {string} color
   * @returns {SVGElement}
   */
  function projectileShape(kind, color) {
    const g = svgEl('g', { class: `fx-projectile fx-projectile-${kind}` });
    if (kind === 'rocket') {
      g.append(svgEl('rect', { x: -12, y: -4, width: 18, height: 8, rx: 2, fill: color }));
      g.append(svgEl('polygon', { points: '6,-4 15,0 6,4', fill: '#ffe0a0' }));
      g.append(svgEl('rect', { x: -17, y: -3, width: 5, height: 6, fill: '#5a4a3a' }));
      g.append(svgEl('circle', { cx: -17, cy: 0, r: 3, class: 'fx-rocket-exhaust' }));
    } else if (kind === 'grenade') {
      g.append(svgEl('circle', { r: 4, fill: color, stroke: '#3b4a25', 'stroke-width': 1 }));
      g.append(svgEl('rect', { x: -1.5, y: -7, width: 3, height: 4, fill: '#8a7a55' }));
    } else if (kind === 'molotov') {
      g.append(svgEl('rect', { x: -5, y: -2, width: 10, height: 3, rx: 1, fill: color, stroke: '#5a2a12', 'stroke-width': 1 }));
      g.append(svgEl('rect', { x: 4, y: -1.5, width: 4, height: 2, fill: '#5a2a12' }));
      g.append(svgEl('circle', { cx: 10, cy: 0, r: 3.2, fill: '#ffd15a', class: 'fx-glow-orb' }));
    } else if (kind === 'plasma' || kind === 'flare') {
      g.append(svgEl('circle', { r: 5, fill: color, class: 'fx-glow-orb' }));
      g.append(svgEl('circle', { r: 2.5, fill: '#fff6d8' }));
    } else if (kind === 'laser' || kind === 'gauss') {
      g.append(svgEl('circle', { r: 2.4, fill: color, class: 'fx-glow-orb' }));
    } else {
      g.append(svgEl('circle', { r: 2.2, fill: color, class: 'fx-glow-orb' }));
    }
    return g;
  }

  /**
   * Animate one shot from `fromHex` to `toHex`. Returns the flight duration in
   * ms so the caller can schedule the impact sound. The impact mark and (for
   * explosive profiles) the blast appear when the projectile actually lands.
   */
  /**
   * @param {Hex} fromHex
   * @param {Hex} toHex
   * @param {string} [kind]
   * @param {{ explode?: boolean }} [options]
   * @returns {number}
   */
  function tracer(fromHex, toHex, kind = 'bullet', options = {}) {
    if (!bounds) return 0;
    const profile = effectProfile(kind);
    const from = pixelOf(fromHex, currentHexSize);
    const to = pixelOf(toHex, currentHexSize);
    const explode = options.explode ?? profile.explosive;
    const g = svgEl('g', { class: `fx-tracer fx-tracer-${kind}` });
    if (kind !== 'melee') {
      const line = svgEl('line', {
        x1: from.x,
        y1: from.y,
        x2: to.x,
        y2: to.y,
        class: `fx-tracer-line fx-tracer-line-${kind}`,
      });
      line.style.animationDuration = `${profile.duration}ms`;
      g.append(line);
      if (kind === 'shotgun') {
        for (const offset of [-6, 6]) {
          const spread = svgEl('line', {
            x1: from.x,
            y1: from.y + offset * 0.3,
            x2: to.x,
            y2: to.y + offset,
            class: 'fx-tracer-line fx-tracer-line-shotgun',
          });
          spread.style.animationDuration = `${profile.duration}ms`;
          g.append(spread);
        }
      }
    }
    if (kind === 'melee') {
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      g.append(
        svgEl('path', {
          d: `M ${mid.x - 18} ${mid.y + 10} Q ${mid.x} ${mid.y - 22} ${mid.x + 18} ${mid.y + 10}`,
          class: 'fx-melee-slash',
        }),
      );
    } else {
      g.append(
        svgEl('circle', {
          cx: from.x,
          cy: from.y,
          r: currentHexSize * 0.2,
          class: 'fx-muzzle',
        }),
      );
      const frames = vfxFrames(kind);
      if (frames) {
        // Painted atlas frame. The source art faces right with the exhaust/trail
        // behind the body; anchor the nose slightly ahead of the token centre.
        const spriteWidth = currentHexSize * 3.6;
        const spriteHeight = spriteWidth * 0.5;
        const sprite = svgEl('g', { class: 'fx-projectile fx-projectile-painted' });
        sprite.append(
          svgEl('image', {
            class: 'fx-projectile-sprite',
            href: frames[0],
            x: -spriteWidth * 0.82,
            y: -spriteHeight / 2,
            width: spriteWidth,
            height: spriteHeight,
            preserveAspectRatio: 'xMidYMid meet',
          }),
        );
        sprite.setAttribute('transform', `translate(${from.x},${from.y})`);
        g.append(sprite);
      } else {
        const projectile = projectileShape(kind, profile.color);
        projectile.setAttribute('transform', `translate(${from.x},${from.y})`);
        g.append(projectile);
      }
    }
    fxSvg.append(g);
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    const arc = profile.arc * distance;
    const start = performance.now();
    /** @param {number} now */
    const step = (now) => {
      if (!g.isConnected) return;
      const t = Math.min(1, (now - start) / profile.duration);
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t - Math.sin(Math.PI * t) * arc;
      const projectile = g.querySelector('.fx-projectile');
      if (projectile) {
        const spin = kind === 'grenade' ? t * 720 : kind === 'molotov' ? t * 260 : 0;
        projectile.setAttribute(
          'transform',
          `translate(${x},${y}) rotate(${angle + spin})`,
        );
        const image = projectile.querySelector('.fx-projectile-sprite');
        const frames = vfxFrames(kind);
        if (image && frames) {
          const frame = vfxFrameAt(frames, t);
          if (frame && image.getAttribute('href') !== frame) {
            image.setAttribute('href', frame);
          }
        }
      }
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        g.remove();
        appendImpactMark(toHex, kind);
        if (explode) addBlast(toHex, 1, kind);
      }
    };
    requestAnimationFrame(step);
    return profile.duration;
  }

  draw();

  return {
    /** @param {Partial<HexRenderParams>} next */
    update(next) {
      current = { ...current, ...next };
      draw();
    },
    /** Scroll the horizontal viewport so a hex is roughly centered. */
    /**
     * @param {Hex} hex
     * @param {'auto' | 'smooth'} [behavior]
     */
    centerOn(hex, behavior = 'auto') {
      const point = pixelOf(hex, currentHexSize);
      // v0.90: the SVG is scaled to the viewport height (and v0.90 maps can be
      // 200% tall), so viewBox pixels are not CSS pixels. Convert through the
      // rendered SVG width and clamp to the scrollable range on both axes.
      const scale =
        bounds && bounds.width > 0 && svg.clientWidth > 0
          ? svg.clientWidth / bounds.width
          : 1;
      const left = bounds
        ? (point.x - bounds.left) * scale - container.clientWidth / 2
        : point.x - container.clientWidth / 2;
      const top = bounds
        ? (point.y - bounds.top) * scale - container.clientHeight / 2
        : point.y - container.clientHeight / 2;
      const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);
      const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
      const targetLeft = Math.min(maxLeft, Math.max(0, left));
      const targetTop = Math.min(maxTop, Math.max(0, top));
      // v0.85: a new wave spawns far to the right; a smooth pan avoids a hard
      // horizontal jump while the board already resizes on wave growth.
      if (behavior === 'smooth' && typeof container.scrollTo === 'function') {
        try {
          container.scrollTo({ left: targetLeft, top: targetTop, behavior: 'smooth' });
          return;
        } catch {
          // Fall back to an instant scroll when scrollTo is unavailable.
        }
      }
      container.scrollLeft = targetLeft;
      container.scrollTop = targetTop;
    },
    /**
     * v1.13: the hex centre in viewport (client) pixels plus the rendered hex
     * width, used to anchor the attack zone picker next to the target token.
     * @param {Hex} hex
     * @returns {{ x: number, y: number, size: number } | null}
     */
    clientPoint(hex) {
      if (!bounds) return null;
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const point = pixelOf(hex, currentHexSize);
      const scale = rect.width / bounds.width;
      return {
        x: rect.left + (point.x - bounds.left) * scale,
        y: rect.top + (point.y - bounds.top) * scale,
        size: currentHexSize * scale,
      };
    },
    /**
     * v1.99: update the reach shading without a redraw. `reach` is the
     * server-priced reachable hex set, `actorKey` the actor's own hex (stays
     * lit). Pass null to clear the shading.
     * @param {{ reach: Set<string>, actorKey: string } | null} shade
     */
    setReach(shade) {
      const next = shade && shade.reach instanceof Set
        ? { reach: shade.reach, actorKey: shade.actorKey }
        : null;
      const prev = reachShade;
      if (prev && next &&
        prev.actorKey === next.actorKey &&
        prev.reach.size === next.reach.size &&
        [...next.reach].every((key) => prev.reach.has(key))
      ) {
        return;
      }
      reachShade = next;
      // During an explicit move-mode draw the highlight owns these classes;
      // otherwise (and always when clearing) toggle classes in place.
      if (!next || !reachShadeDrawn) applyReachShade();
    },
    /**
     * @param {Hex} hex
     * @param {string} className
     */
    animateHex(hex, className) {
      restart(polyByKey.get(hexKey(hex)), className);
    },
    /**
     * Highlights the blast area for a pending throw. Pass null to clear.
     * @param {{q: number, r: number} | null} center
     * @param {number} [radius]
     */
    setAreaPreview(center, radius = 1) {
      if (!center && !previewArea) return;
      previewArea = center ? { ...center, radius } : null;
      draw();
    },
    /** @param {string} participantId */
    animateStance(participantId) {
      const group = [...svg.querySelectorAll('[data-participant]')].find(
        (/** @type {any} */ node) => node.dataset.participant === participantId,
      );
      restart(group?.querySelector('.position-icon'), 'anim-stance-pulse');
    },
    playPlayerClip,
    playHumanClip,
    resetPlayerClip,
    /**
     * Plays a boss clip from a fresh battle log trigger.
     * @param {string} participantId
     * @param {string} clip
     */
    playBossClip(participantId, clip) {
      triggerBossClip(participantId, clip);
    },
    /**
     * Plays an animated robot clip from a fresh battle log trigger.
     * @param {string} participantId
     * @param {string} clip
     */
    playRobotClip(participantId, clip) {
      triggerRobotClip(participantId, clip);
    },
    /**
     * Plays an animated ordinary-mob clip from a fresh battle log trigger.
     * @param {string} participantId
     * @param {string} clip
     */
    playMobClip(participantId, clip) {
      triggerMobClip(participantId, clip);
    },
    /**
     * @param {Hex} hex
     * @param {string} text
     * @param {string} className
     */
    floatingLabel(hex, text, className) {
      if (!bounds) return;
      const center = pixelOf(hex, currentHexSize);
      const label = document.createElement('span');
      label.className = className;
      label.textContent = text;
      label.style.left = `${((center.x - bounds.left) / bounds.width) * 100}%`;
      label.style.top = `${((center.y - bounds.top) / bounds.height) * 100}%`;
      floatingLayer.append(label);
      label.addEventListener('animationend', () => label.remove(), { once: true });
    },
    /**
     * Projectile/tracer from one hex to another. Returns the flight time so the
     * caller can line up the impact sound with the visual.
     */
    /**
     * @param {Hex} fromHex
     * @param {Hex} toHex
     * @param {string} [kind]
     * @param {{ explode?: boolean }} [options]
     */
    tracer(fromHex, toHex, kind = 'bullet', options = {}) {
      return tracer(fromHex, toHex, kind, options);
    },
    /** Persistent ground mark (bullet hole, laser burn, rocket scorch). */
    /**
     * @param {Hex} hex
     * @param {string} [kind]
     */
    impact(hex, kind = 'bullet') {
      appendImpactMark(hex, kind);
    },
    /** Transient one-hex-radius blast area plus persistent scorch marks. */
    /**
     * @param {Hex} centerHex
     * @param {number} [radius]
     * @param {string} [kind]
     */
    blast(centerHex, radius = 1, kind = 'rocket') {
      addBlast(centerHex, radius, kind);
    },
    /**
     * @param {Hex} hex
     * @param {string} kind
     */
    combatFx(hex, kind) {
      playCombatFx(hex, kind);
    },
    /**
     * @param {Hex} hex
     * @param {string} school
     */
    castAbility(hex, school) {
      playCastFx(hex, school);
    },
    destroy() {
      if (animTimer !== null) {
        clearInterval(animTimer);
        animTimer = null;
      }
      if (spriteTimer !== null) {
        clearInterval(spriteTimer);
        spriteTimer = null;
      }
      for (const controller of bossControllers.values()) {
        if (controller.timer !== null) clearInterval(controller.timer);
      }
      bossControllers.clear();
      for (const controller of robotControllers.values()) {
        if (controller.timer !== null) clearInterval(controller.timer);
      }
      robotControllers.clear();
      for (const controller of mobControllers.values()) {
        if (controller.timer !== null) clearInterval(controller.timer);
      }
      mobControllers.clear();
      stopPlayerMoves();
      stopMobMoves();
      svg.removeEventListener('click', onClick);
      svg.removeEventListener('mouseover', onOver);
      svg.removeEventListener('mouseout', onOut);
      view.remove();
    },
  };
}
