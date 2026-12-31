// v0.6: Diablo 2-style perk screen. One branch is shown at a time; perk
// prerequisites are drawn as SVG links, rank chains share one node, and the
// detail pane owns the description/requirements/take button.

import { getPerks, takePerk } from '../api.js';
import { t } from '../i18n.js';

/**
 * @typedef {object} PerkRequirements
 * @property {number} level
 * @property {number} [str]
 * @property {number} [agi]
 * @property {number} [int]
 * @property {number} [end]
 * @property {number} [per]
 * @property {number} [intel]
 * @property {number} [rank]
 * @property {boolean} [psi]
 * @property {string[]} [previousPerks]
 */

/**
 * @typedef {object} PerkRow
 * @property {string} perkId
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {string} branch
 * @property {number} tier
 * @property {string} [chainId]
 * @property {number} [rank]
 * @property {PerkRequirements} [requirements]
 * @property {boolean} isTaken
 * @property {boolean} canTake
 * @property {string} [reason]
 * @property {{ type: string, value?: number }[]} [effects]
 */

/**
 * @typedef {object} PerkGroup
 * @property {string} id
 * @property {string} branch
 * @property {PerkRow[]} perks
 * @property {PerkRow} base
 * @property {PerkRow} active
 * @property {number} rank
 * @property {number} rankCount
 * @property {string} status
 * @property {number} tier
 */

/**
 * @typedef {object} PerkState
 * @property {PerkRow[]} available
 * @property {string[]} takenIds
 * @property {number} perkPoints
 * @property {{ rank?: { rank: number, nameKey: string } | null, totalMissions: number, next?: { requiredMissions: number } | null, ranks?: { rank: number, nameKey: string }[] }} [military]
 * @property {{ unlocked: boolean, questNameKey?: string | null }} [psi]
 */

/**
 * @typedef {object} PerkLayout
 * @property {number} width
 * @property {number} height
 * @property {Map<string, { x: number, y: number }>} positions
 */

/**
 * @typedef {object} PerkOptions
 * @property {() => void} [onBack]
 * @property {(character: any) => void} [onCharacterUpdated]
 * @property {{ branch?: string }} [initialState]
 * @property {(patch: { branch?: string }) => void} [onStateChange]
 * @property {boolean} [embedded]
 */

/** @type {string[]} */
const BRANCHES = ['combat', 'survival', 'social', 'military', 'psi'];
/** @type {Record<string, string>} */
const BRANCH_ART = {
  combat: '/assets/icons/ui/compact/branch_combat.png',
  survival: '/assets/icons/ui/compact/branch_survival.png',
  social: '/assets/icons/ui/compact/branch_social.png',
  military: '/assets/icons/ui/compact/branch_military.png',
  psi: '/assets/icons/ui/compact/branch_psi.png',
};
/** @type {Record<string, string>} */
const BRANCH_ACCENTS = {
  combat: '#e0784f',
  survival: '#7bc47a',
  social: '#d9b95c',
  military: '#79a4d6',
  psi: '#5cc9c1',
};
/** @type {Record<string, string>} */
const BRANCH_BACKGROUNDS = {
  combat: '/assets/perks/bg_combat.png',
  survival: '/assets/perks/bg_survival.png',
  social: '/assets/perks/bg_social.png',
  military: '/assets/perks/bg_military.png',
  psi: '/assets/perks/bg_psi.png',
};
/** @type {string[]} */
/** @type {Array<'str'|'agi'|'int'|'end'|'per'|'intel'>} */
const STAT_KEYS = ['str', 'agi', 'int', 'end', 'per', 'intel'];
const KNOWN_ERRORS = ['no_points', 'taken', 'requirements', 'not_found'];
// v1.99.5: rank labels are plain numbers now; the Roman table is retired.

const NODE_W = 90;
const NODE_H = 100;
const COL_GAP = 20;
const ROW_GAP = 28;
const ROW_COUNT = 4;

/** Perk icon files cut from the generated 4x4 atlas. */
const PERK_ICON_BASE = '/assets/icons/perks';
/**
 * v1.99.5: dedicated icon per perk chain, cut from the three generated
 * 5x5/5x6 atlases (art_extraction/64-perk-board-art.md). rank_private has no
 * dedicated icon yet and falls back to the effect icon.
 * @type {Set<string>}
 */
const CHAIN_ICONS = new Set([
  'aimed_shot', 'angel_of_death', 'assassin', 'battle_focus', 'billy_kid',
  'blade_master', 'charm', 'come_here', 'coupe_de_grace', 'demolitionist',
  'duelist', 'eagle_eye', 'evasion', 'executioner', 'fast_legs', 'fixer',
  'give_me_more', 'healer', 'here_you_are', 'high_agressive', 'immortal',
  'iron_grip', 'killer_instinct', 'lucky_star', 'magnate',
  'marksman', 'mastery_heavy', 'mastery_light', 'mastery_medium',
  'mastery_sniper', 'negotiator', 'poison_addict', 'psi_ascension',
  'psi_attack', 'psi_attunement', 'psi_barrier', 'psi_focus', 'psi_healer',
  'psi_overload', 'quick_hands', 'radiation_immunity', 'rank_captain',
  'rank_corporal', 'rank_lieutenant', 'rank_sergeant', 'regeneration',
  'restoration', 'rich_man',
  'rifle_precision', 'rifleman', 'second_wind', 'sharp_eye', 'silver_tongue',
  'skillfull_digger', 'snake_eater', 'steel_aura', 'steel_skin', 'strong_back',
  'survivor', 'swift_learner', 'thick_hide', 'tough_skin', 'trader',
  'veteran_toughness', 'wasteland_king', 'wasteland_legend', 'well_fed',
]);
/** @type {Record<string, string>} */
const EFFECT_ICON_FILES = {
  damage_mult: 'crossed_swords',
  weapon_damage_bonus: 'rifle',
  firearm_damage_mult: 'rifle',
  weapon_range_bonus: 'rifle',
  melee_max_damage: 'axe',
  hit_bonus_flat: 'crosshair',
  weapon_hit_bonus: 'crosshair',
  crit_chance_flat: 'burst',
  ap_flat: 'lightning',
  initiative_bonus_flat: 'lightning',
  armor_bonus_flat: 'shield',
  max_hp_flat: 'heart',
  regen_mult: 'medkit',
  dodge_bonus_flat: 'boot',
  sell_price_mult: 'coin',
  buy_price_mult: 'coin',
  skill_growth_mult: 'book',
  xp_bonus_mult: 'book',
  psi_heal_mult: 'psi',
  psi_damage_mult: 'psi',
  death_keep_ratio: 'backpack',
  mine_resource_mult: 'pickaxe',
  resource_qty_mult: 'pickaxe',
};
/** Effects that reuse an existing thematic icon. */
/** @type {Record<string, string>} */
const EFFECT_ICON_URLS = {
  poison_resist_flat: '/assets/icons/loot/chemicals.png',
  poison_immune: '/assets/icons/loot/filter_cartridge.png',
  radiation_resist: '/assets/icons/ui/stats/radiation.png',
  encounter_size_mult: '/assets/icons/ui/guide/mech_travel.png',
  golden_chance_bonus: '/assets/icons/ui/leaderboard/trophy.png',
  monster_damage_mult: '/assets/icons/ui/guide/contract_kill.png',
};

/**
 * @param {PerkRow} perk
 * @param {string} [chainId] perk chain id when known (board groups).
 * @returns {string}
 */
function perkIconUrl(perk, chainId) {
  if (chainId && CHAIN_ICONS.has(chainId)) {
    return `${PERK_ICON_BASE}/${chainId}.png`;
  }
  for (const effect of perk.effects ?? []) {
    const file = EFFECT_ICON_FILES[effect.type];
    if (file) return `${PERK_ICON_BASE}/${file}.png`;
    const existing = EFFECT_ICON_URLS[effect.type];
    if (existing) return existing;
  }
  return BRANCH_ART[perk.branch] ?? BRANCH_ART.combat;
}

/**
 * @param {PerkRow} perk
 * @returns {string}
 */
function reasonText(perk) {
  if (!perk.reason) return '';
  if (perk.reason === 'level') {
    return t('ui.perk.reason.level', { level: perk.requirements?.level ?? '?' });
  }
  return t(`ui.perk.reason.${perk.reason}`);
}

/**
 * @param {PerkRow} perk
 * @param {Map<string, string>} nameById
 * @param {Map<number, string>} [rankNames]
 * @returns {string[]}
 */
function requirementParts(perk, nameById, rankNames = new Map()) {
  const req = perk.requirements;
  /** @type {string[]} */
  const parts = [];
  if (!req) return parts;
  if (req.rank !== undefined) {
    parts.push(
      t('ui.perks.req_rank', {
        rank: rankNames.get(req.rank) ?? req.rank,
      }),
    );
  }
  if (req.psi) parts.push(t('ui.perks.req_psi'));
  if (req.level !== undefined) parts.push(t('ui.perks.req_level', { level: req.level }));
  for (const key of STAT_KEYS) {
    if (req[key] !== undefined) {
      parts.push(t('ui.perks.req_stat', { stat: t(`ui.stat.${key}`), value: req[key] }));
    }
  }
  if (Array.isArray(req.previousPerks) && req.previousPerks.length > 0) {
    const names = req.previousPerks.map((id) => {
      const nameKey = nameById.get(id);
      return nameKey ? t(nameKey) : id;
    });
    parts.push(t('ui.perks.req_previous', { perks: names.join(', ') }));
  }
  return parts;
}

/**
 * Collapses explicit chain members into one node. A chain's first rank owns
 * the tree position; the active member is the first rank not taken yet (or the
 * last rank once the chain is complete).
 */
/**
 * @param {PerkRow[]} perks
 * @returns {{ groups: PerkGroup[], byId: Map<string, PerkGroup> }}
 */
function buildGroups(perks) {
  /** @type {Map<string, { id: string, branch: string, perks: PerkRow[] }>} */
  const grouped = new Map();
  for (const perk of perks) {
    const id = perk.chainId ?? perk.perkId;
    const group =
      grouped.get(id) ??
      /** @type {{ id: string, branch: string, perks: PerkRow[] }} */ ({
        id,
        branch: perk.branch,
        perks: [],
      });
    group.perks.push(perk);
    grouped.set(id, group);
  }

  /** @type {PerkGroup[]} */
  const groups = [];
  /** @type {Map<string, PerkGroup>} */
  const byId = new Map();
  for (const group of grouped.values()) {
    group.perks.sort(
      (a, b) => (a.rank ?? 1) - (b.rank ?? 1) || a.perkId.localeCompare(b.perkId),
    );
    const base = group.perks[0];
    const taken = group.perks.filter((perk) => perk.isTaken);
    const next = group.perks.find((perk) => !perk.isTaken);
    const active = next ?? group.perks[group.perks.length - 1];
    const status =
      taken.length === group.perks.length
        ? 'taken'
        : active.canTake
          ? 'available'
          : taken.length > 0
            ? 'partial'
            : 'locked';
    const result = {
      id: group.id,
      branch: group.branch,
      perks: group.perks,
      base,
      active,
      // v1.99.5: the badge counts studied ranks (0 when nothing taken), not
      // the rank of the next perk in the chain.
      rank: taken.length,
      rankCount: group.perks.length,
      status,
      tier: base.tier,
    };
    groups.push(result);
    byId.set(result.id, result);
    for (const perk of group.perks) byId.set(perk.perkId, result);
  }
  return { groups, byId };
}


/**
 * @param {PerkGroup[]} groups
 * @param {PerkLayout} layout
 * @param {Map<string, PerkGroup>} byId
 * @param {number} width
 * @param {number} height
 * @returns {SVGElement}
 */
function createSvg(groups, layout, byId, width, height) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'perk-tree-lines');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');

  for (let tier = 1; tier <= ROW_COUNT; tier += 1) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'perk-tier-line');
    const y = (tier - 1) * (NODE_H + ROW_GAP) + NODE_H / 2;
    line.setAttribute('x1', '0');
    line.setAttribute('x2', String(width));
    line.setAttribute('y1', String(y));
    line.setAttribute('y2', String(y));
    svg.append(line);
  }

  for (const group of groups) {
    const child = layout.positions.get(group.id);
    if (!child) continue;
    const previousIds = new Set(
      group.perks.flatMap((perk) => perk.requirements?.previousPerks ?? []),
    );
    for (const previousId of previousIds) {
      const parentGroup = byId.get(previousId);
      if (!parentGroup || parentGroup.id === group.id) continue;
      const parent = layout.positions.get(parentGroup.id);
      if (!parent) continue;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const x1 = parent.x + NODE_W / 2;
      const y1 = parent.y + NODE_H;
      const x2 = child.x + NODE_W / 2;
      const y2 = child.y;
      const bend = Math.max(18, (y2 - y1) / 2);
      path.setAttribute(
        'd',
        `M ${x1} ${y1} C ${x1} ${y1 + bend}, ${x2} ${y2 - bend}, ${x2} ${y2}`,
      );
      path.setAttribute('class', `perk-link ${group.status}`);
      path.dataset.from = parentGroup.id;
      path.dataset.to = group.id;
      svg.append(path);
    }
  }
  return svg;
}

/**
 * @param {PerkGroup} group
 * @param {{ x: number, y: number }} position
 * @param {string | null} selectedId
 * @param {(id: string) => void} onSelect
 * @param {(id: string | null, node: HTMLElement | null) => void} onHover
 * @returns {HTMLButtonElement}
 */
function buildNode(group, position, selectedId, onSelect, onHover) {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = `perk-node ${group.status}${selectedId === group.id ? ' selected' : ''}`;
  node.style.left = `${position.x}px`;
  node.style.top = `${position.y}px`;
  node.dataset.perkId = group.id;
  node.setAttribute(
    'aria-label',
    `${t(group.active.nameKey)} — ${t(`ui.perks.status.${group.status}`)}`,
  );

  node.dataset.branch = group.branch;
  const icon = document.createElement('span');
  icon.className = 'perk-node-icon';
  const iconImg = document.createElement('img');
  iconImg.className = 'perk-node-icon-img';
  iconImg.src = perkIconUrl(group.active, group.id);
  iconImg.alt = '';
  iconImg.draggable = false;
  icon.append(iconImg);
  const name = document.createElement('span');
  name.className = 'perk-node-name';
  name.textContent = t(group.base.nameKey);
  node.append(icon, name);

  // v1.99.5: plain "studied/total" badge on every node — "0/1" when not
  // learned, "1/3" for the first rank of three (no Roman numerals).
  const rank = document.createElement('span');
  rank.className = 'perk-node-rank';
  rank.textContent = `${group.rank}/${group.rankCount}`;
  node.append(rank);

  node.addEventListener('click', () => onSelect(group.id));
  node.addEventListener('mouseenter', () => onHover(group.id, node));
  node.addEventListener('mouseleave', () => onHover(null, null));
  node.addEventListener('focus', () => onHover(group.id, node));
  node.addEventListener('blur', () => onHover(null, null));
  return node;
}

/**
 * @param {HTMLElement} tree
 * @param {Map<string, PerkGroup>} groupsById
 * @param {string | null} groupId
 */
function highlightPath(tree, groupsById, groupId) {
  const treeEl = tree.querySelector('.perk-tree');
  if (!treeEl) return;
  for (const path of treeEl.querySelectorAll('.perk-link')) {
    path.classList.remove('active');
  }
  if (!groupId) return;
  const ancestors = new Set([groupId]);
  const stack = [groupId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (!id) break;
    const group = groupsById.get(id);
    if (!group) continue;
    for (const perk of group.perks) {
      for (const parentId of perk.requirements?.previousPerks ?? []) {
        const parent = groupsById.get(parentId) ?? groupsById.get(parentId);
        if (parent && !ancestors.has(parent.id)) {
          ancestors.add(parent.id);
          stack.push(parent.id);
        }
      }
    }
  }
  for (const path of treeEl.querySelectorAll('.perk-link')) {
    const pathEl = /** @type {any} */ (path);
    if (ancestors.has(pathEl.dataset.from) && ancestors.has(pathEl.dataset.to)) {
      path.classList.add('active');
    }
  }
}

/**
 * @param {HTMLElement} detail
 * @param {PerkGroup | null | undefined} group
 * @param {Map<string, string>} nameById
 * @param {(perkId: string) => void} onTake
 * @param {Map<number, string>} [rankNames]
 */
function renderDetail(detail, group, nameById, onTake, rankNames = new Map()) {
  detail.replaceChildren();
  if (!group) {
    delete detail.dataset.status;
    const empty = document.createElement('p');
    empty.className = 'perk-detail-empty';
    empty.textContent = t('ui.perks.detail.select');
    detail.append(empty);
    return;
  }
  const active = group.active;
  detail.dataset.status = group.status;
  const head = document.createElement('div');
  head.className = 'perk-detail-head';
  const icon = document.createElement('span');
  icon.className = 'perk-detail-icon';
  const detailImg = document.createElement('img');
  detailImg.className = 'perk-detail-icon-img';
  detailImg.src = perkIconUrl(active, group.id);
  detailImg.alt = '';
  detailImg.draggable = false;
  icon.append(detailImg);
  const heading = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'perk-detail-title';
  title.textContent = t(active.nameKey);
  const meta = document.createElement('p');
  meta.className = 'perk-detail-meta';
  meta.textContent = `${t(`ui.perk.branch.${group.branch}`)} · ${t('ui.perks.tier', {
    tier: group.base.tier,
  })}`;
  heading.append(title, meta);
  head.append(icon, heading);

  const desc = document.createElement('p');
  desc.className = 'perk-detail-desc';
  desc.textContent = t(active.descriptionKey);

  detail.append(head, desc);

  if (group.rankCount > 1) {
    const ranks = document.createElement('div');
    ranks.className = 'perk-detail-ranks';
    const rankTitle = document.createElement('span');
    rankTitle.className = 'perk-detail-label';
    rankTitle.textContent = t('ui.perks.rank', {
      current: group.rank,
      total: group.rankCount,
    });
    ranks.append(rankTitle);
    const dots = document.createElement('div');
    dots.className = 'perk-rank-dots';
    for (const [index, perk] of group.perks.entries()) {
      const dot = document.createElement('span');
      dot.className = `perk-rank-dot${perk.isTaken ? ' taken' : ''}${
        perk.perkId === active.perkId ? ' active' : ''
      }`;
      dot.textContent = String(index + 1);
      dots.append(dot);
    }
    ranks.append(dots);
    detail.append(ranks);
  }

  const reqTitle = document.createElement('p');
  reqTitle.className = 'perk-detail-label';
  reqTitle.textContent = t('ui.perks.requirements');
  const requirements = document.createElement('p');
  requirements.className = 'perk-detail-requirements';
  requirements.textContent = requirementParts(active, nameById, rankNames).join(' · ');
  detail.append(reqTitle, requirements);

  const status = document.createElement('p');
  status.className = `perk-detail-status ${group.status}`;
  status.textContent = t(`ui.perks.status.${group.status}`);
  detail.append(status);

  if (active.reason && group.status !== 'taken') {
    const reason = document.createElement('p');
    reason.className = 'perk-detail-reason';
    reason.textContent = reasonText(active);
    detail.append(reason);
  }

  const takeBtn = document.createElement('button');
  takeBtn.type = 'button';
  takeBtn.className = 'btn perk-take';
  takeBtn.disabled = !active.canTake;
  takeBtn.textContent =
    group.status === 'taken'
      ? t('ui.perks.status.taken')
      : t('ui.perks.button.take');
  if (!active.canTake && active.reason) takeBtn.title = reasonText(active);
  takeBtn.addEventListener('click', () => onTake(active.perkId));
  detail.append(takeBtn);
}

/**
 * options: { onBack(), onCharacterUpdated(character) }
 * @param {HTMLElement} root
 * @param {PerkOptions} [options]
 */
export function renderPerks(root, options = {}) {
  const initial = options.initialState ?? {};
  const wrap = document.createElement('div');
  wrap.className = 'perks-screen';

  const points = document.createElement('p');
  points.className = 'perks-points';
  points.title = t('ui.perks.points_hint');
  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error perks-error';
  const tabs = document.createElement('div');
  tabs.className = 'perk-tabs';
  const layout = document.createElement('div');
  layout.className = 'perk-tree-layout';
  const treeFrame = document.createElement('div');
  treeFrame.className = 'perk-tree-frame';
  const detail = document.createElement('aside');
  detail.className = 'perk-detail';
  layout.append(treeFrame, detail);
  if (options.embedded) {
    wrap.classList.add('perks-embedded');
    const toolbar = document.createElement('div');
    toolbar.className = 'perks-toolbar';
    const pointsIcon = document.createElement('img');
    pointsIcon.className = 'perks-title-art';
    pointsIcon.src = '/assets/icons/ui/compact/perks_header.png';
    pointsIcon.alt = '';
    pointsIcon.title = t('ui.perks.title');
    toolbar.append(pointsIcon, points);
    wrap.append(toolbar, errorEl, tabs, layout);
  } else {
    const header = document.createElement('div');
    header.className = 'perks-header';
    const titleArt = document.createElement('img');
    titleArt.className = 'perks-title-art';
    titleArt.src = '/assets/icons/ui/compact/perks_header.png';
    titleArt.alt = '';
    titleArt.title = t('ui.perks.title');
    const title = document.createElement('h2');
    title.className = 'perks-title';
    title.textContent = t('ui.perks.title');
    const buttons = document.createElement('div');
    buttons.className = 'screen-buttons';
    const backBtn = document.createElement('button');
    backBtn.className = 'btn btn-secondary';
    backBtn.textContent = t('ui.perks.button.back');
    backBtn.addEventListener('click', () => options.onBack?.());
    buttons.append(backBtn);
    header.append(titleArt, title, points, buttons);
    wrap.append(header, errorEl, tabs, layout);
  }
  root.replaceChildren(wrap);
  document.querySelector('.perk-hover-tooltip')?.remove();
  points.textContent = t('ui.character.perk_points', { n: 0 });

  /** @type {PerkState | null} */
  let state = null;
  let activeBranch = BRANCHES.includes(initial.branch ?? '') ? initial.branch ?? 'combat' : 'combat';
  /** @type {string | null} */
  let selectedId = null;
  /** @type {PerkGroup[]} */
  let groups = [];
  /** @type {Map<string, PerkGroup>} */
  let groupsById = new Map();
  /** @type {Map<string, string>} */
  let nameById = new Map();
  /** @type {Map<number, string>} */
  let rankNames = new Map();
  /** @type {HTMLElement | null} */
  let tooltipEl = null;

  function renderPoints() {
    points.textContent = t('ui.character.perk_points', { n: state?.perkPoints ?? 0 });
  }

  function renderTabs() {
    tabs.replaceChildren();
    wrap.dataset.branch = activeBranch;
    const built = buildGroups(state?.available ?? []);
    groups = built.groups;
    groupsById = built.byId;
    nameById = new Map((state?.available ?? []).map((perk) => [perk.perkId, perk.nameKey]));
    rankNames = new Map(
      (state?.military?.ranks ?? []).map((rank) => [rank.rank, t(rank.nameKey)]),
    );

    for (const branch of BRANCHES) {
      const branchGroups = groups.filter((group) => group.branch === branch);
      const available = branchGroups.filter((group) => group.status === 'available').length;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `perk-tab${branch === activeBranch ? ' active' : ''}`;
      button.dataset.branch = branch;
      const icon = document.createElement('img');
      icon.className = 'perk-tab-icon';
      icon.src = BRANCH_ART[branch];
      icon.alt = '';
      const name = document.createElement('span');
      name.textContent = t(`ui.perk.branch.${branch}`);
      const count = document.createElement('span');
      count.className = 'perk-tab-count';
      count.textContent = t('ui.perks.tab_count', {
        available,
        total: branchGroups.length,
      });
      button.title = `${t(`ui.perk.branch_hint.${branch}`)} · ${count.textContent}`;
      button.append(icon, name, count);
      button.addEventListener('click', () => {
        if (activeBranch === branch) return;
        activeBranch = branch;
        selectedId = null;
        renderTabs();
        renderTree();
        options.onStateChange?.({ branch });
      });
      tabs.append(button);
    }
  }

  function renderTree() {
    hideTooltip();
    treeFrame.replaceChildren();
    treeFrame.dataset.branch = activeBranch;
    treeFrame.style.setProperty(
      '--perk-branch-bg',
      `url("${BRANCH_BACKGROUNDS[activeBranch] ?? BRANCH_ART[activeBranch]}")`,
    );
    const branchGroups = groups.filter((group) => group.branch === activeBranch);
    const tree = document.createElement('div');
    tree.className = 'perk-tree';
    const placed = layoutBranchWithLookup(branchGroups, groupsById);
    tree.style.width = `${placed.width}px`;
    tree.style.height = `${placed.height}px`;
    tree.append(createSvg(branchGroups, placed, groupsById, placed.width, placed.height));

    for (const group of branchGroups) {
      const position = placed.positions.get(group.id);
      if (!position) continue;
      tree.append(
        buildNode(
          group,
          position,
          selectedId,
          select,
          (hoveredId, node) => {
            highlightPath(treeFrame, groupsById, hoveredId ?? selectedId);
            if (hoveredId && node) showTooltip(node, groupsById.get(hoveredId));
            else hideTooltip();
          },
        ),
      );
    }
    const gate = branchGate();
    if (gate) treeFrame.append(gate);
    treeFrame.append(tree);
    const selected = selectedId ? groupsById.get(selectedId) : null;
    detail.hidden = !selected;
    layout.classList.toggle('no-detail', !selected);
    if (selected) renderDetail(detail, selected, nameById, take, rankNames);
    else detail.replaceChildren();
    highlightPath(treeFrame, groupsById, selectedId);
  }

  function hideTooltip() {
    tooltipEl?.remove();
    tooltipEl = null;
  }

  /**
   * @param {HTMLElement} anchor
   * @param {PerkGroup | null | undefined} group
   */
  function showTooltip(anchor, group) {
    hideTooltip();
    if (!group) return;
    const active = group.active;
    const tip = document.createElement('div');
    tip.className = 'perk-hover-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.dataset.status = group.status;
    tip.dataset.branch = group.branch;
    tip.style.setProperty('--perk-accent', BRANCH_ACCENTS[group.branch] ?? '#c9a227');

    const head = document.createElement('div');
    head.className = 'perk-tooltip-head';
    const icon = document.createElement('img');
    icon.className = 'perk-tooltip-icon';
    icon.src = perkIconUrl(active, group.id);
    icon.alt = '';
    const heading = document.createElement('div');
    const title = document.createElement('strong');
    title.className = 'perk-tooltip-title';
    title.textContent = t(active.nameKey);
    const meta = document.createElement('span');
    meta.className = 'perk-tooltip-meta';
    meta.textContent = `${t(`ui.perk.branch.${group.branch}`)} · ${t('ui.perks.tier', {
      tier: group.base.tier,
    })}`;
    heading.append(title, meta);
    head.append(icon, heading);
    const desc = document.createElement('p');
    desc.className = 'perk-tooltip-desc';
    desc.textContent = t(active.descriptionKey);
    const req = document.createElement('p');
    req.className = 'perk-tooltip-requirements';
    req.textContent = requirementParts(active, nameById, rankNames).join(' · ');
    const status = document.createElement('span');
    status.className = `perk-tooltip-status ${group.status}`;
    status.textContent = t(`ui.perks.status.${group.status}`);
    tip.append(head, desc, req, status);
    document.body.append(tip);

    const rect = anchor.getBoundingClientRect();
    const width = 300;
    let left = rect.right + 10;
    if (left + width > window.innerWidth - 8) {
      left = Math.max(8, rect.left - width - 10);
    }
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - 160));
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    tooltipEl = tip;
  }

  treeFrame.addEventListener('scroll', hideTooltip, { passive: true });

  function branchGate() {
    if (activeBranch !== 'military' && activeBranch !== 'psi') return null;
    const gate = document.createElement('p');
    gate.className = 'perk-gate';
    if (activeBranch === 'military') {
      const military = state?.military;
      if (military?.rank) {
        const need = military.next?.requiredMissions;
        gate.textContent = t('ui.perks.military_hint', {
          rank: t(military.rank.nameKey),
          current: military.totalMissions,
          need: need ?? military.totalMissions,
        });
      } else {
        gate.textContent = t('ui.perks.military_hint_empty');
      }
      return gate;
    }
    const psi = state?.psi;
    if (!psi?.unlocked) {
      gate.textContent = t('ui.perks.psi_locked', {
        quest: psi?.questNameKey ? t(psi.questNameKey) : t('ui.perks.psi'),
      });
    } else {
      gate.textContent = t('ui.perks.psi_hint');
    }
    return gate;
  }

  /** @param {string} groupId */
  function select(groupId) {
    selectedId = groupId;
    hideTooltip();
    detail.hidden = false;
    layout.classList.remove('no-detail');
    const tree = treeFrame.querySelector('.perk-tree');
    if (tree) {
      for (const node of tree.querySelectorAll('.perk-node')) {
        node.classList.toggle(
          'selected',
          node.getAttribute('data-perk-id') === groupId,
        );
      }
    }
    renderDetail(detail, groupsById.get(groupId), nameById, take, rankNames);
    highlightPath(treeFrame, groupsById, groupId);
  }

  /** @param {string} perkId */
  async function take(perkId) {
    errorEl.textContent = '';
    const res = await takePerk(perkId);
    if (res.status === 200) {
      state = {
        ...state,
        available: res.data.perks,
        takenIds: res.data.takenIds,
        perkPoints: res.data.perkPoints,
      };
      options.onCharacterUpdated?.(res.data.character);
      renderPoints();
      renderTabs();
      renderTree();
      return;
    }
    const code = res.data?.error;
    errorEl.textContent = KNOWN_ERRORS.includes(code)
      ? t(`ui.perks.error.${code}`)
      : t('ui.error.data');
  }

  (async () => {
    const { status, data } = await getPerks();
    if (status !== 200) {
      errorEl.textContent = t('ui.error.data');
      return;
    }
    state = data;
    renderPoints();
    renderTabs();
    renderTree();
  })();
}

/**
 * Parent-aware layout. Kept separate from `layoutBranch` so the first call can
 * establish dimensions before the group lookup exists; the second is the one
 * that actually places nodes.
 */
/**
 * @param {PerkGroup[]} groups
 * @param {Map<string, PerkGroup>} groupsById
 * @returns {PerkLayout}
 */
function layoutBranchWithLookup(groups, groupsById) {
  /** @type {Map<number, PerkGroup[]>} */
  const byTier = new Map();
  for (const group of groups) {
    const list = byTier.get(group.tier) ?? [];
    list.push(group);
    byTier.set(group.tier, list);
  }
  const maxCount = Math.max(1, ...[...byTier.values()].map((list) => list.length));
  const width = maxCount * NODE_W + (maxCount - 1) * COL_GAP;
  const height = ROW_COUNT * NODE_H + (ROW_COUNT - 1) * ROW_GAP;
  /** @type {Map<string, { x: number, y: number }>} */
  const positions = new Map();

  /** @param {PerkGroup} group */
  const anchorX = (group) => {
    const parentXs = group.perks
      .flatMap((perk) => perk.requirements?.previousPerks ?? [])
      .map((id) => groupsById.get(id))
      .filter((parent) => parent !== undefined)
      .map((parent) => positions.get(parent.id))
      .filter((position) => position !== undefined)
      .map((position) => position.x + NODE_W / 2);
    if (parentXs.length === 0) return null;
    return parentXs.reduce((sum, value) => sum + value, 0) / parentXs.length;
  };

  for (let tier = 1; tier <= ROW_COUNT; tier += 1) {
    const list = [...(byTier.get(tier) ?? [])];
    if (list.length === 0) continue;
    if (tier === 1) {
      list.sort((a, b) => a.base.perkId.localeCompare(b.base.perkId));
    } else {
      list.sort((a, b) => {
        const ax = anchorX(a);
        const bx = anchorX(b);
        const av = ax ?? Number.POSITIVE_INFINITY;
        const bv = bx ?? Number.POSITIVE_INFINITY;
        return av - bv || a.base.perkId.localeCompare(b.base.perkId);
      });
    }
    const total = list.length * NODE_W + (list.length - 1) * COL_GAP;
    const start = (width - total) / 2;
    list.forEach((group, index) => {
      positions.set(group.id, {
        x: start + index * (NODE_W + COL_GAP),
        y: (tier - 1) * (NODE_H + ROW_GAP),
      });
    });
  }
  return { width, height, positions };
}
