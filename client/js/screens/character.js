// Character screen (stage 2): stats, HP/AP, money, location. Display only.

import { t } from '../i18n.js';
import {
  getInventory,
  getCharacter,
  getQuests,
  spendStatPoint,
  respecCharacter,
  getFactionState,
  collectTerritoryIncome,
} from '../api.js';
import { characterPortrait, itemIcon } from '../icons.js';
import { professionIconHtml } from '../profession-icons.js';
import { playerFrameUrl, playerSpriteDir } from '../battle/player-sprites.js';
import { armorStatsHtml, armorTotals, isOverLevel, itemStatsText, requiredLevel, statBuffed, statDebuffed } from '../item-stats.js';
import { setById, setPreviewEntries } from '../armor-set-lines.js';
import { hideGameTooltip, scheduleGameTooltip } from '../tooltip.js';
import { renderInventoryPanel } from './inventory.js';
import { renderPerks } from './perks.js';
import { renderAchievements } from './achievements.js';
import { highlightLocationNav, shouldShowStartOnboarding } from './onboarding.js';


/**
 * @typedef {object} StatBreakdown
 * @property {number} base
 * @property {number} [equipment]
 * @property {number} [armorSet]
 * @property {number} [profession]
 * @property {number} [perk]
 * @property {number} [set]
 * @property {number} [food]
 * @property {number} total
 */

/**
 * @typedef {object} SkillRow
 * @property {string} skillType
 * @property {number} value
 * @property {number} uses
 * @property {number} [cap]
 * @property {number} [percent]
 * @property {number} [need]
 * @property {boolean} [maxed]
 * @property {number} [bonus]
 * @property {number} [damageBonus]
 */

/**
 * @typedef {object} CharacterSheet
 * @property {string} name
 * @property {string} gender
 * @property {number} level
 * @property {number} xp
 * @property {number | null} [xpNext]
 * @property {number} hp_current
 * @property {number} hp_max
 * @property {number} ap_max
 * @property {number} [psi_max]
 * @property {number} [psi_current]
 * @property {number} money
 * @property {string} location_id
 * @property {number} str
 * @property {number} agi
 * @property {number} int
 * @property {number} end
 * @property {number} per
 * @property {number} intel
 * @property {number} perk_points
 * @property {number} stat_points
 * @property {string | null} [profession]
 * @property {number} [respecCost]
 * @property {boolean} [psi_awakened]
 * @property {string | null} [faction_id]
 * @property {string | null} [armorClass]
 * @property {StatBreakdown} [hpBreakdown]
 * @property {StatBreakdown} [apBreakdown]
 * @property {Record<string, StatBreakdown>} [statBreakdown]
 * @property {{ setFlat?: number, perkFlat?: number, professionFlat?: number }} [armorBreakdown]
 * @property {SkillRow[]} [skills]
 * @property {{ perMinute: number, multiplier: number }} regen
 * @property {{ range?: { min: number, max: number } | null, protection: number, damage: number }} [radiation]
 * @property {{ rank: { nameKey: string } | null, totalMissions: number, next: { requiredMissions: number } | null }} [military]
 * @property {{ rank: number, titleKey: string, points: number, nextRankPoints: number | null }} [professionRank]
 * @property {{ captures: Array<{ locationId: string, nameKey: string, incomePerDay: number, active: boolean }>, totalPerDay: number, pending?: number, notice: number }} [territory]
 * @property {Array<{ kind: string, itemId: string, nameKey: string, iconImage?: string, stats?: Record<string, number>, hpFlat?: number, apFlat?: number, expiresAt: string, remainingSeconds: number }>} [activeBuffs]
 */

/**
 * @typedef {object} InventoryItem
 * @property {string} nameKey
 * @property {string} [id]
 * @property {string} [descriptionKey]
 * @property {string} [type]
 * @property {number} [level]
 * @property {number} [armorLevel]
 * @property {string} [setId]
 * @property {number} price
 * @property {string} [icon]
 * @property {string} [iconImage]
 * @property {{ level?: number }} [requirements]
 * @property {{ head?: number, torso?: number, arms?: number, legs?: number }} [armor]
 * @property {{ min: number, max: number }} [damage]
 * @property {number} [burst]
 * @property {number} [apCost]
 * @property {number} [range]
 * @property {number} [charges]
 * @property {{ cells: number, capacityKg: number, loadReduction?: number }} [backpack]
 */

/**
 * @typedef {object} InventoryEntry
 * @property {number} inventoryId
 * @property {string} [itemId]
 * @property {string} [quality]
 * @property {string | null} [equippedSlot]
 * @property {string | null} [boundTo]
 * @property {{ current: number, max: number, base: number }} [condition]
 * @property {InventoryItem} item
 * @property {InventoryItem} [baseItem]
 */

/**
 * @typedef {object} InventoryPayload
 * @property {InventoryEntry[]} items
 * @property {Record<string, { inventoryId: number }>} [equipped]
 * @property {any} [armorSets]
 */

/**
 * @typedef {object} FactionStatePayload
 * @property {string | null} [membership]
 * @property {{ id: string, icon?: string, nameKey: string, reputation: number }[]} [factions]
 * @property {number} [reputationMax]
 */

/**
 * @typedef {object} CharacterOptions
 * Legacy nav hooks: v0.22 moved these shortcuts into the persistent game nav, so
 * the screen no longer renders them, but the router and tests still pass them.
 * @property {() => void} [onOpenMap]
 * @property {() => void} [onLocation]
 * @property {() => void} [onOpenQuests]
 * @property {() => void} [onOpenPerks]
 * @property {() => void} [onOpenFaction]
 * @property {() => void} [onOpenLobby]
 * @property {(character: any) => void} [onCharacterUpdated]
 * @property {{ tab?: string, perkBranch?: string, achievementGroup?: string }} [initialState]
 * @property {(patch: { tab?: string, perkBranch?: string, achievementGroup?: string }) => void} [onStateChange]
 */

/** @type {('weapon'|'head'|'torso'|'jacket'|'legs'|'boots'|'backpack')[]} */
const SLOT_ORDER = ['weapon', 'head', 'torso', 'jacket', 'legs', 'boots', 'backpack'];
// Emoji fallbacks make an empty doll slot readable without generating another
// icon atlas. Equipped items always use their real 32x32 sprite.
const SLOT_GLYPHS = {
  weapon: '🔫',
  head: '🪖',
  torso: '🦺',
  jacket: '🧥',
  legs: '👖',
  boots: '🥾',
  backpack: '🎒',
};
// v0.37: Equipment and inventory are one screen. The inventory tab is gone;
// the doll owns the top of the tab and the item grid sits below it.
const CHARACTER_TABS = [
  { id: 'overview', labelKey: 'ui.character.tab.overview' },
  { id: 'equipment', labelKey: 'ui.character.tab.equipment' },
  { id: 'perks', labelKey: 'ui.character.tab.perks' },
  { id: 'achievements', labelKey: 'ui.character.tab.achievements' },
];
/** @type {Record<string, string>} */
const QUALITY_COLORS = {
  common: '#d4c9b8',
  blue: '#4a9eff',
  yellow: '#e0c341',
  purple: '#b56cff',
};

/**
 * @param {string | number} value
 * @returns {string}
 */
function escapeAttr(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * @param {StatBreakdown | null | undefined} breakdown
 * @returns {string}
 */
function statBreakdownText(breakdown) {
  if (!breakdown) return '';
  const lines = [`${t('ui.stat.source.base')}: ${breakdown.base}`];
  if (breakdown.equipment) {
    lines.push(`${t('ui.stat.source.gear')}: ${breakdown.equipment > 0 ? '+' : ''}${breakdown.equipment}`);
  }
  if (breakdown.armorSet) {
    lines.push(`${t('ui.stat.source.armor_set')}: ${breakdown.armorSet > 0 ? '+' : ''}${breakdown.armorSet}`);
  }
  if (breakdown.food) {
    lines.push(`${t('ui.stat.source.food')}: ${breakdown.food > 0 ? '+' : ''}${breakdown.food}`);
  }
  if (breakdown.profession) {
    lines.push(`${t('ui.stat.source.profession')}: ${breakdown.profession > 0 ? '+' : ''}${breakdown.profession}`);
  }
  lines.push(`${t('ui.stat.total')}: ${breakdown.total}`);
  return lines.join('\n');
}

/** @param {HTMLElement} host */
function bindStatTooltips(host) {
  host.addEventListener('mouseover', (event) => {
    const row = /** @type {HTMLElement | null} */ (
      event.target instanceof Element
        ? event.target.closest('[data-tooltip], [data-tooltip-html]')
        : null
    );
    if (!row) return;
    const text = row.dataset.tooltip;
    const html = row.dataset.tooltipHtml;
    if (!text && !html) return;
    scheduleGameTooltip(row, { text, html, placement: 'left' }, 280);
  });
  host.addEventListener('mouseout', (event) => {
    const row = event.target instanceof Element
      ? event.target.closest('[data-tooltip], [data-tooltip-html]')
      : null;
    if (!row) return;
    const next = /** @type {HTMLElement | null} */ (
      event.relatedTarget instanceof Element
        ? event.relatedTarget.closest('[data-tooltip], [data-tooltip-html]')
        : null
    );
    if (next && next === row) return;
    hideGameTooltip(row);
  });
}

/**
 * @param {StatBreakdown | null | undefined} breakdown
 * @returns {string}
 */
function lifeBreakdownText(breakdown) {
  if (!breakdown) return '';
  const lines = [`${t('ui.stat.source.base')}: ${breakdown.base}`];
  /** @type {[keyof StatBreakdown, string][]} */
  const sources = [
    ['equipment', 'ui.stat.source.gear'],
    ['perk', 'ui.stat.source.perk'],
    ['profession', 'ui.stat.source.profession'],
    ['set', 'ui.stat.source.set'],
    ['food', 'ui.stat.source.food'],
  ];
  for (const [key, labelKey] of sources) {
    const value = breakdown[key] ?? 0;
    if (value) lines.push(`${t(labelKey)}: ${value > 0 ? '+' : ''}${value}`);
  }
  lines.push(`${t('ui.stat.total')}: ${breakdown.total}`);
  return lines.join('\n');
}

/**
 * @param {HTMLElement} host
 * @param {HTMLElement} root
 * @param {CharacterOptions} options
 */
function bindStatButtons(host, root, options) {
  host.addEventListener('click', async (event) => {
    // v1.83: captured ground earns into an unclaimed bucket, and this button is
    // the only way it reaches the balance.
    const collect =
      event.target instanceof Element
        ? /** @type {HTMLButtonElement | null} */ (
            event.target.closest('.char-territory-collect')
          )
        : null;
    if (collect) {
      collect.disabled = true;
      const reply = await collectTerritoryIncome().catch(() => ({ status: 0, data: null }));
      if (reply.status !== 200 || !reply.data?.character) {
        collect.disabled = false;
        const errorEl = /** @type {HTMLElement | null} */ (
          host.querySelector('.char-territory-error')
        );
        if (errorEl) {
          errorEl.textContent = t('ui.character.territory.nothing');
          errorEl.hidden = false;
        }
        return;
      }
      // Re-read the sheet so the notice line and the emptied bucket agree.
      const refreshed = await getCharacter().catch(() => ({ status: 0, data: null }));
      const next = refreshed.data?.character ?? reply.data.character;
      options.onCharacterUpdated?.(next);
      renderCharacter(root, next, options);
      return;
    }
    const button = /** @type {HTMLButtonElement | null} */ (
      event.target instanceof Element
        ? event.target.closest('.stat-add, .char-respec-btn')
        : null
    );
    if (!button) return;
    const respec = button.dataset.respec;
    if (respec === 'stats' || respec === 'perks') {
      button.disabled = true;
      const reply = await respecCharacter(respec).catch(() => ({ status: 0, data: null }));
      if (reply.status !== 200) {
        button.disabled = false;
        const errorEl = /** @type {HTMLElement | null} */ (
          host.querySelector('.char-respec-error')
        );
        const errorCode = typeof reply.data?.error === 'string' ? reply.data.error : 'error';
        if (errorEl) {
          errorEl.textContent =
            errorCode === 'not_enough_money'
              ? t('ui.character.respec.error.not_enough_money')
              : errorCode === 'active_battle'
                ? t('ui.character.respec.error.active_battle')
                : t('ui.error.data');
          errorEl.hidden = false;
        }
        return;
      }
      const refreshed = await getCharacter().catch(() => ({ status: 0, data: null }));
      if (refreshed.status === 200 && refreshed.data?.character) {
        options.onCharacterUpdated?.(refreshed.data.character);
        renderCharacter(root, refreshed.data.character, options);
      } else if (reply.data?.character) {
        options.onCharacterUpdated?.(reply.data.character);
        renderCharacter(root, reply.data.character, options);
      }
      return;
    }
    button.disabled = true;
    const res = await spendStatPoint(button.dataset.stat ?? '').catch(() => ({
      status: 0,
      data: null,
    }));
    if (res.status !== 200) {
      button.disabled = false;
      return;
    }
    const refreshed = await getCharacter().catch(() => ({ status: 0, data: null }));
    if (refreshed.status === 200 && refreshed.data?.character) {
      options.onCharacterUpdated?.(refreshed.data.character);
      renderCharacter(root, refreshed.data.character, options);
    }
  });
}

const STAT_CAP = 50;

/**
 * @param {string} key
 * @param {number} value
 * @param {StatBreakdown | null} [breakdown]
 * @param {boolean} [canSpend]
 * @returns {string}
 */
function statRow(key, value, breakdown = null, canSpend = false) {
  const buffed = breakdown && breakdown.total !== breakdown.base;
  const tip = buffed ? statBreakdownText(breakdown) : '';
  const baseValue = breakdown?.base ?? value;
  return `
    <div class="stat-row${buffed ? ' buffed' : ''}"${tip ? ` data-tooltip="${escapeAttr(tip)}"` : ''}>
      <span class="stat-name-wrap">
        <span class="stat-name-line"><img class="stat-icon" src="/assets/icons/buffs/stat_${key}.png" alt=""><span class="stat-name" data-i18n="ui.stat.${key}">${t(`ui.stat.${key}`)}</span></span>
        <small class="stat-desc">${t(`ui.stat.${key}.desc`)}</small>
      </span>
      <span class="stat-value">${value}</span>
      ${canSpend && baseValue < STAT_CAP ? `<button type="button" class="stat-add" data-stat="${key}" data-tooltip="${t('ui.stat.add')}">+</button>` : baseValue >= STAT_CAP ? `<span class="stat-cap" data-tooltip="${t('ui.stat.cap')}">MAX</span>` : ''}
    </div>`;
}

// v0.5-fix: TZ/Reborn skill model. A skill is a point pool whose cap is
// `level × 10`, so the bar shows the share of the current cap (it drops after a
// level-up until the skill is retrained), the head shows the raw points and the
// footer shows the cost of the next point plus the effect it buys.
/**
 * @param {string} skillType
 * @returns {string}
 */
function skillKind(skillType) {
  return skillType.startsWith('weapon_') ? 'weapon' : skillType;
}

/**
 * @param {SkillRow} skill
 * @returns {string}
 */
function skillUsesText(skill) {
  if (skill.maxed) return t('ui.skill.max');
  return t(`ui.skill.uses.${skillKind(skill.skillType)}`, {
    uses: skill.uses,
    need: skill.need ?? 0,
  });
}

/**
 * @param {SkillRow} skill
 * @returns {string}
 */
function skillBonusText(skill) {
  const bonus =
    typeof skill.bonus === 'number' && Number.isFinite(skill.bonus)
      ? skill.bonus
      : 0;
  const texts = [t(`ui.skill.bonus.${skillKind(skill.skillType)}`, { bonus })];
  if (typeof skill.damageBonus === 'number' && Number.isFinite(skill.damageBonus)) {
    texts.push(t('ui.skill.bonus.damage', { damage: Math.round(skill.damageBonus * 100) }));
  }
  return texts.join(' · ');
}

// v0.2-B3/B4: all 7 skills (5 weapons + armor + medicine), display only.
/**
 * @param {SkillRow[] | null | undefined} skills
 * @returns {string}
 */
function skillsPanel(skills) {
  if (!Array.isArray(skills) || skills.length === 0) return '';
  const rows = skills
    .map((s) => {
      const uses = Number.isFinite(s.uses) ? s.uses : 0;
      const cap =
        typeof s.cap === 'number' && Number.isFinite(s.cap) ? s.cap : 100;
      const percent = typeof s.percent === 'number' && Number.isFinite(s.percent)
        ? Math.max(0, Math.min(100, s.percent))
        : 0;
      return `
      <div class="skill-row" data-skill="${s.skillType}">
        <div class="skill-head">
          <span class="skill-name-wrap"><img class="skill-icon" src="/assets/icons/skills/skill_${s.skillType}.png" alt=""><span class="skill-name">${t(`ui.skill.${s.skillType}`)}</span></span>
          <span class="skill-level">${t('ui.skill.points', {
            value: s.value,
            cap,
            percent,
          })}</span>
        </div>
        <div class="skill-track" role="progressbar" aria-valuemin="0" aria-valuemax="${cap}" aria-valuenow="${s.value}">
          <span class="skill-fill" style="width: ${percent}%"></span>
        </div>
        <div class="skill-meta">
          <span class="skill-uses">${skillUsesText({ ...s, uses })}</span>
          <span class="skill-bonus">${skillBonusText(s)}</span>
        </div>
      </div>`;
    })
    .join('');
  return `
    <div class="panel char-skills">
      <p class="equip-title">${t('ui.skills.title')}</p>
      <p class="skill-hint">${t('ui.skills.cap_hint')}</p>
      ${rows}
    </div>`;
}

/**
 * @param {HTMLElement} root
 * @param {CharacterSheet} character
 * @param {CharacterOptions} [options]
 */
export function renderCharacter(root, character, options = {}) {
  const hpTotal = character.hpBreakdown?.total ?? character.hp_max;
  const apTotal = character.apBreakdown?.total ?? character.ap_max;
  const hpPct = hpTotal > 0
    ? Math.round((character.hp_current / hpTotal) * 100)
    : 0;
  const psiMax = character.psi_max ?? 0;
  const psiCurrent = character.psi_current ?? 0;
  const showPsi = Boolean(character.psi_awakened) && psiMax > 0;
  const psiPct = psiMax > 0
    ? Math.max(0, Math.min(100, Math.round((psiCurrent / psiMax) * 100)))
    : 0;
  const hpBuffed = character.hpBreakdown && hpTotal !== character.hpBreakdown.base;
  const apBuffed = character.apBreakdown && apTotal !== character.apBreakdown.base;
  const hpTip = hpBuffed ? lifeBreakdownText(character.hpBreakdown) : '';
  const apTip = apBuffed ? lifeBreakdownText(character.apBreakdown) : '';
  const xpNext = character.xpNext === null ? null : character.xpNext ?? 600 * character.level;
  const locationName = t(`location.${character.location_id}.name`);
  const requestedTab = options.initialState?.tab;
  /** @type {string} */
  let activeTab = CHARACTER_TABS.some((tab) => tab.id === requestedTab)
    ? /** @type {string} */ (requestedTab)
    : 'equipment';
  // Re-renders after a stat spend or equip change reuse the same options object;
  // keep the active tab there so the sheet does not jump back to equipment.
  options.initialState = { ...(options.initialState ?? {}), tab: activeTab };

  const el = document.createElement('div');
  el.className = 'char-sheet';
  el.dataset.activeTab = activeTab;
  el.innerHTML = `
    <div class="char-tabs" role="tablist" aria-label="${t('ui.character.tabs')}">
      ${CHARACTER_TABS.map((tab) => `
        <button type="button" class="char-tab" id="char-tab-${tab.id}" data-char-tab="${tab.id}" role="tab" aria-controls="char-panel-${tab.id}" aria-selected="false" tabindex="-1"${tab.id === 'equipment' ? ` title="${t(tab.labelKey)} (I)"` : ''}>
          ${t(tab.labelKey)}
        </button>`).join('')}
    </div>
    <div class="onboarding-callout char-onboarding" data-onboarding="go_location" hidden>
      <p class="onboarding-title">${t('ui.onboarding.title')}</p>
      <p class="onboarding-step">${t('ui.onboarding.go_location')}</p>
      <p class="onboarding-step">${t('ui.onboarding.talk_koval')}</p>
      <button type="button" class="btn onboarding-go-location">${t('ui.onboarding.open_location')}</button>
    </div>
    <div class="char-tab-panel" id="char-panel-overview" data-tab-panel="overview" role="tabpanel" aria-labelledby="char-tab-overview">
      <div class="char-top">
      <div class="panel char-identity char-vitals">
        <span class="char-portrait-placeholder"></span>
        <div class="hp-bar${hpTip ? ' buffed' : ''}"${hpTip ? ` data-tooltip="${escapeAttr(hpTip)}"` : ''}><div class="hp-bar-fill" style="width:${hpPct}%"></div>
          <span class="bar-label">${t('ui.character.hp', { cur: character.hp_current, max: hpTotal })}</span>
        </div>
        <div class="ap-bar${apTip ? ' buffed' : ''}"${apTip ? ` data-tooltip="${escapeAttr(apTip)}"` : ''}><div class="ap-bar-fill" style="width:100%"></div>
          <span class="bar-label">${t('ui.character.ap', { cur: apTotal, max: apTotal })}</span>
        </div>
        ${showPsi
          ? `<div class="psi-bar"><div class="psi-bar-fill" style="width:${psiPct}%"></div>
          <span class="bar-label">${t('ui.character.psi', { cur: psiCurrent, max: psiMax })}</span>
        </div>`
          : ''}
      </div>
      <div class="panel char-summary">
        <h2 class="char-name">${character.name}</h2>
        <p>${t('ui.character.level', { level: character.level })}</p>
        <p>${t('ui.character.gender', {
          gender: t(`ui.character.create.gender.${character.gender === 'female' ? 'female' : 'male'}`),
        })}</p>
        <p>${xpNext === null
          ? t('ui.character.max_level', { level: character.level })
          : t('ui.character.xp', { xp: character.xp, next: xpNext })}</p>
        <p data-tooltip="${t('ui.character.money_tooltip')}">🪖 ${t('ui.character.money', { money: character.money })}</p>
        <p>${t('ui.character.location', { name: locationName })}</p>
        ${character.profession
          ? `<p class="char-profession">${professionIconHtml(character.profession, 'char-profession-icon')} ${t('ui.profession.current', { name: t(`profession.${character.profession}.name`) })}</p>`
          : `<p class="muted">${t('ui.profession.none')}</p>`}
        ${character.profession && character.professionRank
          ? `<p class="char-profession-rank">${t('ui.profession.rank', {
              rank: character.professionRank.rank,
              title: t(character.professionRank.titleKey),
            })} · ${
              character.professionRank.nextRankPoints === null
                ? t('ui.profession.max_rank')
                : t('ui.profession.rank_progress', {
                    points: character.professionRank.points,
                    next: character.professionRank.nextRankPoints,
                  })
            }</p>`
          : ''}
        ${character.military?.rank
          ? `<p class="char-military">${t('ui.character.military_rank', {
              rank: t(character.military.rank.nameKey),
              count: character.military.totalMissions,
            })}${
              character.military.next
                ? ` <span class="muted">— ${t('ui.character.military_next', {
                    count: character.military.next.requiredMissions,
                  })}</span>`
                : ''
            }</p>`
          : ''}
        <p class="char-faction muted">${t('ui.character.faction_none')}</p>
        ${character.regen?.perMinute > 0
          ? `<p class="char-regen">${t('ui.character.regen', {
              hp: character.regen.perMinute,
            })}${
              character.regen.multiplier > 1
                ? ` · ${t('ui.character.regen_bonus', {
                    mult: character.regen.multiplier,
                  })}`
                : ''
            }</p>`
          : ''}
        ${character.radiation?.range
          ? `<p class="char-radiation">${t('ui.character.radiation', {
              min: character.radiation.range.min,
              max: character.radiation.range.max,
              protection: character.radiation.protection,
            })}${character.radiation.damage > 0
              ? ` · ${t('ui.character.radiation_tick', { hp: character.radiation.damage })}`
              : ''}</p>`
          : ''}
        ${character.territory && character.territory.captures.length > 0
          ? `<p class="char-territory">${t('ui.character.territory', {
              count: character.territory.captures.filter((entry) => entry.active).length,
              income: character.territory.totalPerDay,
            })}${
              // v1.83: income waits here until the player collects it.
              (character.territory.pending ?? 0) > 0
                ? ` · <span class="char-territory-pending">${t('ui.character.territory.pending', {
                    money: character.territory.pending ?? 0,
                  })}</span>
                   <button type="button" class="btn btn-small char-territory-collect">${t(
                    'ui.character.territory.collect',
                  )}</button>`
                : ''
            }${
              character.territory.notice > 0
                ? ` · ${t('ui.character.territory_paid', { money: character.territory.notice })}`
                : ''
            }</p>
             <p class="char-territory-error inline-error" hidden></p>`
          : ''}
        ${character.perk_points > 0
          ? `<p>${t('ui.character.perk_points', { n: character.perk_points })}
               <span class="muted">— ${t('ui.character.perk_points_note')}</span></p>`
          : ''}
        <p class="char-quests-counter" hidden></p>
      </div>
      <div class="panel char-stats">
        ${character.stat_points > 0
          ? `<p class="char-free-points">${t('ui.character.stat_points', { n: character.stat_points })}</p>`
          : ''}
        ${statRow('str', character.str, character.statBreakdown?.str, character.stat_points > 0)}
        ${statRow('agi', character.agi, character.statBreakdown?.agi, character.stat_points > 0)}
        ${statRow('int', character.int, character.statBreakdown?.int, character.stat_points > 0)}
        ${statRow('end', character.end, character.statBreakdown?.end, character.stat_points > 0)}
        ${statRow('per', character.per, character.statBreakdown?.per, character.stat_points > 0)}
        ${statRow('intel', character.intel, character.statBreakdown?.intel, character.stat_points > 0)}
        <div class="char-respec">
          <button type="button" class="char-respec-btn" data-respec="stats" aria-label="${escapeAttr(t('ui.character.respec.stats', { cost: character.respecCost ?? 50 * Math.max(1, character.level) }))}" title="${escapeAttr(t('ui.character.respec.stats', { cost: character.respecCost ?? 50 * Math.max(1, character.level) }))}"><img class="char-respec-icon" src="/assets/icons/buffs/stat_str.png" alt=""></button>
          <button type="button" class="char-respec-btn" data-respec="perks" aria-label="${escapeAttr(t('ui.character.respec.perks', { cost: character.respecCost ?? 50 * Math.max(1, character.level) }))}" title="${escapeAttr(t('ui.character.respec.perks', { cost: character.respecCost ?? 50 * Math.max(1, character.level) }))}"><img class="char-respec-icon" src="/assets/icons/ui/nav_perks.png" alt=""></button>
          <p class="char-respec-error inline-error" hidden></p>
        </div>
      </div>
      </div>
    </div>
    <div class="char-tab-panel" id="char-panel-equipment" data-tab-panel="equipment" role="tabpanel" aria-labelledby="char-tab-equipment"></div>
    <div class="char-tab-panel" id="char-panel-perks" data-tab-panel="perks" role="tabpanel" aria-labelledby="char-tab-perks"></div>
    <div class="char-tab-panel" id="char-panel-achievements" data-tab-panel="achievements" role="tabpanel" aria-labelledby="char-tab-achievements"></div>
  `;
  const onboardingGo = /** @type {HTMLButtonElement | null} */ (
    el.querySelector('.onboarding-go-location')
  );
  onboardingGo?.addEventListener('click', () => options.onLocation?.());
  // v1.74: the parental-control settings entry moved to the character-select
  // (account) screen behind a PIN — no visible affordance inside the game.
  const equipmentTab = el.querySelector('[data-tab-panel="equipment"]');
  const perksPanel = el.querySelector('[data-tab-panel="perks"]');
  let perksMounted = false;
  const mountPerks = () => {
    if (perksMounted || !(perksPanel instanceof HTMLElement)) return;
    perksMounted = true;
    renderPerks(perksPanel, {
      embedded: true,
      initialState: { branch: options.initialState?.perkBranch },
      onStateChange: (patch) => {
        if (!patch.branch) return;
        options.initialState = { ...(options.initialState ?? {}), perkBranch: patch.branch };
        options.onStateChange?.({ perkBranch: patch.branch });
      },
      onCharacterUpdated: (updated) => {
        options.onCharacterUpdated?.(updated);
        void refreshSheet();
      },
    });
  };

  // v1.77: achievements moved from the top bar into a character-sheet tab so the
  // nav row stays a single line. Mounted lazily like perks (it fetches its own
  // data).
  const achievementsPanel = el.querySelector('[data-tab-panel="achievements"]');
  let achievementsMounted = false;
  const mountAchievements = () => {
    if (achievementsMounted || !(achievementsPanel instanceof HTMLElement)) return;
    achievementsMounted = true;
    renderAchievements(achievementsPanel, {
      embedded: true,
      initialState: { group: options.initialState?.achievementGroup },
      onStateChange: (patch) => {
        if (!patch.group) return;
        options.initialState = { ...(options.initialState ?? {}), achievementGroup: patch.group };
        options.onStateChange?.({ achievementGroup: patch.group });
      },
    });
  };

  // Equipment block (loaded async — inventory may not exist yet). The doll and
  // the item grid share one tab: a player should see the equipped weapon and
  // the backpack contents without switching screens.
  const equipPanel = document.createElement('div');
  equipPanel.className = 'panel char-equipment';
  const equipBody = document.createElement('div');
  equipBody.className = 'char-equipment-body';
  const inventoryPanel = document.createElement('div');
  inventoryPanel.className = 'panel char-inventory';
  const inventoryBody = document.createElement('div');
  inventoryBody.className = 'char-inventory-body';
  inventoryPanel.append(inventoryBody);
  const gearStage = document.createElement('div');
  gearStage.className = 'char-gear-stage';
  gearStage.append(equipPanel, inventoryPanel);
  equipmentTab?.append(gearStage);

  /**
   * v1.78: a filled doll slot opens that instance's card in the inventory panel
   * below (repair price, «Починить», «Снять») instead of unequipping it in one
   * click. Worn gear was otherwise unreachable for maintenance: the backpack
   * grid never lists it, and taking it off needs a free cell.
   * @param {{ inventoryId: number }} entry
   */
  function openDollCard(entry) {
    if (inventoryController?.selectEntry(entry.inventoryId)) {
      // The card sits in the panel below the doll; bring it into view when the
      // viewport supports it (jsdom has no scrollIntoView).
      if (typeof inventoryPanel.scrollIntoView === 'function') {
        inventoryPanel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      return;
    }
    const hint = root.querySelector('.char-doll-hint');
    if (hint) hint.textContent = t('ui.error.data');
  }

  /** @type {InventoryPayload | null} */
  let inventoryData = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let buffTimer = null;

  async function refreshSheet() {
    const refreshed = await getCharacter().catch(() => ({ status: 0, data: null }));
    if (refreshed.status === 200 && refreshed.data?.character) {
      options.onCharacterUpdated?.(refreshed.data.character);
      if (!root.isConnected) return;
      renderCharacter(root, refreshed.data.character, options);
    }
  }

  /** @param {InventoryPayload} data */
  function renderDoll(data) {
    inventoryData = { ...(inventoryData ?? {}), ...data };
    const armorSets = inventoryData.armorSets;

    /** @type {InventoryItem[]} */
    const equippedItems = [];
    const entriesBySlot = new Map();
    for (const slot of SLOT_ORDER) {
      const eq = data.equipped?.[slot];
      const entry = eq ? data.items.find((i) => i.inventoryId === eq.inventoryId) : null;
      if (entry) {
        entriesBySlot.set(slot, entry);
        equippedItems.push(entry.item);
      }
    }

    // One tooltip builder for the doll slots; the inventory grid has its own
    // richer hover card.
    /** @param {InventoryEntry} entry */
    function itemTip(entry) {
      const tip = [];
      const color = QUALITY_COLORS[entry.quality ?? 'common'] ?? QUALITY_COLORS.common;
      tip.push(
        `<div class="tooltip-title" style="color:${color}">${escapeAttr(
          t(entry.item.nameKey),
        )}</div>`,
      );
      if (entry.item.descriptionKey) {
        tip.push(
          `<div class="tooltip-desc">${escapeAttr(t(entry.item.descriptionKey))}</div>`,
        );
      }
      if (entry.boundTo) {
        tip.push(
          `<div class="tooltip-line tooltip-bound">${escapeAttr(
            t('ui.inventory.detail.bound_to', { name: entry.boundTo }),
          )}</div>`,
        );
      }
      if (entry.item?.type === 'armor' && entry.item.armor) {
        tip.push(
          `<div class="tooltip-line">${escapeAttr(
            t('ui.item.level', { level: requiredLevel(entry.item) }),
          )}</div>`,
        );
        tip.push(armorStatsHtml(entry.item, entry.baseItem));
      } else {
        const stats = itemStatsText(entry.item, entry.baseItem);
        if (stats) {
          const tone = statBuffed(entry.item, entry.baseItem)
            ? ' stat-buffed'
            : statDebuffed(entry.item, entry.baseItem)
              ? ' stat-debuffed'
              : '';
          tip.push(`<div class="tooltip-line${tone}">${escapeAttr(stats)}</div>`);
        }
      }
      if (entry.condition) {
        tip.push(
          `<div class="tooltip-line">${escapeAttr(
            t('ui.inventory.detail.durability', {
              cur: entry.condition.current,
              max: entry.condition.max,
              base: entry.condition.base,
            }),
          )}</div>`,
        );
      }
      const set = setById(armorSets, entry.item.setId ?? null);
      if (set) {
        const pieces = equippedItems.filter(
          (piece) => piece.setId === entry.item.setId,
        ).length;
        for (const entry of setPreviewEntries(
          set,
          armorSets,
          pieces,
          set.items?.length ?? 5,
        )) {
          const tone = entry.kind === 'tier'
            ? ` set-tier-${entry.active ? 'active' : 'inactive'}`
            : ' set-tier-summary';
          tip.push(
            `<div class="tooltip-set${tone}">${escapeAttr(entry.text)}</div>`,
          );
        }
      }
      tip.push(
        `<div class="tooltip-price">${escapeAttr(
          t('ui.inventory.detail.price', { price: entry.item.price }),
        )}</div>`,
      );
      // v1.78: say what the click does — the slot opens the card, it no longer
      // strips the piece off.
      tip.push(
        `<div class="tooltip-line tooltip-hint">${escapeAttr(
          t('ui.character.doll.open_hint'),
        )}</div>`,
      );
      return tip.join('');
    }

    const doll = document.createElement('div');
    doll.className = 'char-doll';

    const figure = document.createElement('div');
    figure.className = 'char-doll-figure-wrap';
    const caption = document.createElement('div');
    caption.className = 'char-doll-caption';
    const captionName = document.createElement('span');
    captionName.className = 'char-doll-caption-name';
    captionName.textContent = character.name;
    const captionMeta = document.createElement('span');
    captionMeta.className = 'char-doll-caption-meta';
    captionMeta.textContent = `${t('ui.character.level', {
      level: character.level,
    })} · ${t('ui.character.hp', {
      cur: character.hp_current,
      max: hpTotal,
    })}`;
    caption.append(captionName, captionMeta);
    const img = document.createElement('img');
    img.className = 'char-doll-figure';
    img.src = playerFrameUrl('idle', 0, playerSpriteDir(character.gender, character.armorClass));
    img.alt = t('ui.character.doll.alt');
    figure.append(caption, img);

    // v0.70: compact live bar on the doll showing active timed effects and a
    // real-time countdown. One food effect can be active at a time.
    const activeBuffs = Array.isArray(character.activeBuffs) ? character.activeBuffs : [];
    const buffBar = document.createElement('div');
    buffBar.className = 'char-doll-buffs';
    if (activeBuffs.length === 0) {
      buffBar.classList.add('empty');
      const empty = document.createElement('span');
      empty.className = 'char-doll-buff-empty';
      empty.textContent = t('ui.character.buff.empty');
      buffBar.append(empty);
    } else {
      const title = document.createElement('span');
      title.className = 'char-doll-buff-title';
      const titleIcon = document.createElement('img');
      titleIcon.className = 'char-doll-buff-title-icon';
      titleIcon.src = '/assets/icons/buffs/buff_food.png';
      titleIcon.alt = '';
      title.append(titleIcon, t('ui.character.buff.title'));
      buffBar.append(title);
    }
    // Art 53: the four cooked dishes have a 4-frame steam/highlight loop.
    const DISH_ANIM_IDS = new Set(['mushroom_stew', 'meat_stew', 'herb_tea', 'root_flatbread']);
    /** @type {Array<{ el: HTMLElement, expiresAt: number, timer: HTMLElement, dish: HTMLImageElement | null }>} */
    const buffRows = [];
    for (const buff of activeBuffs) {
      const row = document.createElement('div');
      row.className = 'char-doll-buff';
      row.dataset.buffKind = buff.kind;
      row.dataset.itemId = buff.itemId;
      const dishAnim = DISH_ANIM_IDS.has(buff.itemId);
      /** @type {HTMLElement} */
      let icon;
      /** @type {HTMLImageElement | null} */
      let dishImage = null;
      if (dishAnim) {
        dishImage = document.createElement('img');
        dishImage.className = 'char-doll-buff-icon item-icon char-doll-buff-dish';
        dishImage.src = `/assets/fx/food/${buff.itemId}_0.png`;
        dishImage.alt = '';
        dishImage.dataset.dish = buff.itemId;
        dishImage.dataset.frame = '0';
        icon = dishImage;
      } else {
        icon = itemIcon(
          { iconImage: buff.iconImage ?? `/assets/icons/loot/${buff.itemId}.png`, icon: '🍲' },
          '🍲',
          'char-doll-buff-icon item-icon',
        );
      }
      const main = document.createElement('span');
      main.className = 'char-doll-buff-main';
      const name = document.createElement('span');
      name.className = 'char-doll-buff-name';
      name.textContent = t(buff.nameKey);
      const buffStats = buff.stats ?? {};
      const statTexts = Object.entries(buffStats)
        .filter(([, value]) => typeof value === 'number' && value !== 0)
        .map(([key, value]) => `${t(`ui.stat.${key}`)} ${value > 0 ? '+' : ''}${value}`);
      if ((buff.hpFlat ?? 0) > 0) statTexts.push(`HP +${buff.hpFlat}`);
      if ((buff.apFlat ?? 0) > 0) statTexts.push(`${t('ui.stat.ap')} +${buff.apFlat}`);
      if (statTexts.length > 0) {
        const stats = document.createElement('span');
        stats.className = 'char-doll-buff-stats';
        for (const key of Object.keys(buffStats)) {
          if (!buffStats[key]) continue;
          const statIcon = document.createElement('img');
          statIcon.className = 'char-doll-buff-stat-icon';
          statIcon.src = `/assets/icons/buffs/stat_${key}.png`;
          statIcon.alt = '';
          stats.append(statIcon);
        }
        stats.append(document.createTextNode(t('ui.character.buff.stats', { stats: statTexts.join(' · ') })));
        main.append(name, stats);
      } else {
        main.append(name);
      }
      const timer = document.createElement('span');
      timer.className = 'char-doll-buff-time';
      const expiresAt = Date.now() + Math.max(0, Number(buff.remainingSeconds ?? 0)) * 1000;
      row.append(icon, main, timer);
      buffBar.append(row);
      buffRows.push({ el: row, expiresAt, timer, dish: dishImage });
    }
    const updateBuffTimers = () => {
      if (buffTimer) {
        clearInterval(buffTimer);
        buffTimer = null;
      }
      if (buffRows.length === 0) return;
      const started = Date.now();
      const tick = () => {
        if (!buffBar.isConnected) {
          if (buffTimer) clearInterval(buffTimer);
          buffTimer = null;
          return;
        }
        const now = Date.now();
        const frame = Math.floor((now - started) / 166) % 4;
        for (const entry of buffRows) {
          const left = Math.max(0, Math.ceil((entry.expiresAt - now) / 1000));
          const minutes = Math.floor(left / 60);
          const seconds = left % 60;
          entry.timer.textContent = t('ui.character.buff.remaining', {
            time: `${minutes}:${String(seconds).padStart(2, '0')}`,
          });
          if (left <= 0) entry.el.classList.add('expired');
          if (entry.dish) {
            entry.dish.dataset.frame = String(frame);
            entry.dish.src = `/assets/fx/food/${entry.dish.dataset.dish}_${frame}.png`;
          }
        }
      };
      tick();
      buffTimer = setInterval(tick, 140);
    };
    figure.append(buffBar);

    const totals = armorTotals(equippedItems);
    const setFlat = character.armorBreakdown?.setFlat ?? 0;
    const perkFlat = character.armorBreakdown?.perkFlat ?? 0;
    const professionFlat = character.armorBreakdown?.professionFlat ?? 0;
    const flatArmor = setFlat + perkFlat + professionFlat;
    const totalsEl = document.createElement('div');
    totalsEl.className = 'char-doll-totals';
    const totalsTitle = document.createElement('p');
    totalsTitle.className = 'char-doll-totals-title';
    totalsTitle.textContent = t('ui.character.doll.title');
    totalsEl.append(totalsTitle);
    /** @type {Array<'head'|'torso'|'arms'|'legs'>} */
    const zones = ['head', 'torso', 'arms', 'legs'];
    for (const zone of zones) {
      const row = document.createElement('div');
      row.className = 'char-doll-total-row';
      const base = totals[zone];
      if (flatArmor > 0) {
        row.classList.add('buffed');
        const lines = [`${t('ui.stat.source.gear')}: ${base}`];
        if (setFlat) lines.push(`${t('ui.stat.source.set_flat')}: +${setFlat}`);
        if (perkFlat) lines.push(`${t('ui.stat.source.perk')}: +${perkFlat}`);
        if (professionFlat) lines.push(`${t('ui.stat.source.profession')}: +${professionFlat}`);
        lines.push(`${t('ui.stat.total')}: ${base + flatArmor}`);
        row.dataset.tooltip = lines.join('\n');
      }
      const label = document.createElement('span');
      label.textContent = t(`ui.battle.zone.${zone}`);
      const value = document.createElement('span');
      value.className = 'char-doll-total-value';
      value.textContent = String(base + flatArmor);
      row.append(label, value);
      totalsEl.append(row);
    }
    const side = document.createElement('div');
    side.className = 'char-gear-side';
    side.append(totalsEl);
    // The right half of the old centered doll was dead space. Put the skill
    // summary there instead of forcing a tab switch for the same numbers.
    const skills = document.createElement('div');
    skills.className = 'char-gear-skills';
    skills.innerHTML = skillsPanel(character.skills);
    side.append(skills);
    const error = document.createElement('p');
    error.className = 'char-doll-hint';
    side.append(error);

    doll.append(figure);

    for (const slot of SLOT_ORDER) {
      const entry = entriesBySlot.get(slot);
      const cell = document.createElement('div');
      cell.className = 'equip-slot char-doll-slot';
      cell.style.gridArea = slot;
      cell.dataset.slot = slot;

      const label = document.createElement('span');
      label.className = 'equip-slot-label';
      label.textContent = t(`ui.inventory.slot.${slot}`);
      cell.append(label);

      if (entry) {
        cell.classList.add('filled');
        if (isOverLevel(entry.item, character.level)) cell.classList.add('item-over-level');
        if (entry.quality) cell.dataset.quality = entry.quality;
        if (entry.item?.type) cell.dataset.itemType = entry.item.type;
        const iconWrap = document.createElement('span');
        iconWrap.className = 'equip-slot-icon-wrap';
        iconWrap.append(
          itemIcon(entry.item, SLOT_GLYPHS[slot] ?? '❓', 'equip-slot-icon item-icon'),
        );
        const name = document.createElement('span');
        name.className = 'equip-slot-name';
        name.textContent = t(entry.item.nameKey);
        name.style.color =
          QUALITY_COLORS[entry.quality ?? 'common'] ?? QUALITY_COLORS.common;
        cell.append(iconWrap, name);

        const stats = itemStatsText(entry.item, entry.baseItem);
        if (stats) {
          const statsEl = document.createElement('span');
          statsEl.className = 'equip-slot-stats';
          if (statBuffed(entry.item, entry.baseItem)) statsEl.classList.add('buffed');
          else if (statDebuffed(entry.item, entry.baseItem)) statsEl.classList.add('debuffed');
          statsEl.textContent = stats;
          cell.append(statsEl);
        }

        // v1.96.2: compact condition strip under the slot. Green >= 60% — no
        // penalty; yellow 30-60% — armor -10%; red < 30% — armor -50% and a
        // firearm can jam. Bands mirror battle.json itemCondition.
        if (entry.condition) {
          const ratio = Math.max(
            0,
            Math.min(1, entry.condition.current / Math.max(1, entry.condition.base)),
          );
          const pct = Math.round(ratio * 100);
          const band = ratio >= 0.6 ? 'good' : ratio >= 0.3 ? 'worn' : 'damaged';
          const bar = document.createElement('div');
          bar.className = `doll-cond-bar doll-cond-${band}`;
          const fill = document.createElement('i');
          fill.style.width = `${pct}%`;
          bar.append(fill);
          bar.dataset.tooltip = t(`ui.doll.cond.${band}`, { pct });
          cell.append(bar);
        }

        cell.dataset.tooltipHtml = itemTip(entry);
        cell.classList.add('clickable');
        cell.addEventListener('click', () => {
          openDollCard(entry);
        });
      } else {
        cell.classList.add('empty');
        const glyph = document.createElement('span');
        glyph.className = 'equip-slot-glyph';
        glyph.textContent = SLOT_GLYPHS[slot] ?? '·';
        const empty = document.createElement('span');
        empty.className = 'equip-slot-empty';
        empty.textContent = t('ui.inventory.slot.empty');
        cell.append(glyph, empty);
      }
      doll.append(cell);
    }

    // The left stack gets a currency slot opposite the backpack: army tags are
    // the UI currency (`characters.money`), but they deserve the same art slot.
    const tag = document.createElement('div');
    tag.className = 'equip-slot char-doll-slot char-doll-tag';
    tag.style.gridArea = 'army_tag';
    tag.dataset.slot = 'army_tag';
    const tagIcon = document.createElement('span');
    tagIcon.className = 'equip-slot-icon-wrap';
    tagIcon.append(
      itemIcon(
        { icon: '🪖', iconImage: '/assets/icons/loot/army_tag.png' },
        '🪖',
        'equip-slot-icon item-icon',
      ),
    );
    tag.append(tagIcon);
    // The tag is a named placeholder, not a second money counter. The amount
    // belongs to the inventory/shop UI; this slot only carries the character.
    tag.dataset.tooltip = t('ui.character.dog_tag', { name: character.name });
    doll.append(tag);

    if (!equipBody.isConnected) equipPanel.append(equipBody);
    equipBody.replaceChildren(doll, side);
    updateBuffTimers();
  }

  (async () => {
    const { status, data } = await getInventory();
    if (status !== 200) return;
    renderDoll(data);
  })();
  const inventoryController = renderInventoryPanel(inventoryBody, {
    /** @param {InventoryPayload} next */
    onChanged: (next) => {
      renderDoll(next);
      setTimeout(() => {
        void refreshSheet();
      }, 0);
    },
  });
  // Trades from the right-rail nearby panel (and other non-character screens)
  // change the inventory without re-rendering this sheet; refresh it live
  // instead of waiting for a page reload.
  const onInventoryChanged = () => {
    if (!el.isConnected) {
      window.removeEventListener('tw:inventory-changed', onInventoryChanged);
      return;
    }
    void refreshSheet();
  };
  window.addEventListener('tw:inventory-changed', onInventoryChanged);
  el.querySelector('.char-portrait-placeholder')?.replaceWith(characterPortrait(character));
  const tabButtons = /** @type {HTMLButtonElement[]} */ ([
    ...el.querySelectorAll('[data-char-tab]'),
  ]);
  const tabPanels = /** @type {HTMLElement[]} */ ([
    ...el.querySelectorAll('[data-tab-panel]'),
  ]);
  /**
   * @param {string} tab
   * @param {boolean} [persist]
   */
  const setTab = (tab, persist = true) => {
    if (!CHARACTER_TABS.some((entry) => entry.id === tab)) return;
    activeTab = tab;
    el.dataset.activeTab = tab;
    options.initialState = { ...(options.initialState ?? {}), tab };
    for (const button of tabButtons) {
      const selected = button.dataset.charTab === tab;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    for (const panel of tabPanels) {
      panel.hidden = panel.dataset.tabPanel !== tab;
    }
    if (tab === 'perks') mountPerks();
    if (tab === 'achievements') mountAchievements();
    if (persist) options.onStateChange?.({ tab });
  };
  for (const button of tabButtons) {
    button.addEventListener('click', () => setTab(button.dataset.charTab ?? ''));
  }
  el.querySelector('.char-tabs')?.addEventListener('keydown', (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    const order = CHARACTER_TABS.map((entry) => entry.id);
    const current = order.indexOf(activeTab);
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % order.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + order.length) % order.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = order.length - 1;
    else return;
    event.preventDefault();
    setTab(order[next]);
    tabButtons.find((button) => button.dataset.charTab === order[next])?.focus();
  });
  setTab(activeTab, false);
  root.replaceChildren(el);
  if (activeTab === 'perks') mountPerks();
  if (activeTab === 'achievements') mountAchievements();
  bindStatTooltips(el);
  bindStatButtons(el, root, options);

  // v0.5-fix: membership and standing with the faction, right below the
  // profession line. The payload also carries the reputation cap.
  (async () => {
    const factionEl = /** @type {HTMLElement | null} */ (el.querySelector('.char-faction'));
    if (!factionEl) return;
    const { status, data } = await getFactionState().catch(() => ({ status: 0, data: null }));
    if (status !== 200 || !data) return;
    const state = /** @type {FactionStatePayload} */ (data);
    const membership = state.membership ?? character.faction_id ?? null;
    const faction = membership
      ? (state.factions ?? []).find((entry) => entry.id === membership)
      : null;
    if (!faction) {
      factionEl.textContent = t('ui.character.faction_none');
      return;
    }
    const max = state.reputationMax ?? 100;
    factionEl.classList.remove('muted');
    factionEl.textContent = t('ui.character.faction_reputation', {
      faction: `${faction.icon} ${t(faction.nameKey)}`,
      rep: faction.reputation,
      max,
    });
    factionEl.dataset.tooltip = t('ui.faction.member_desc');
  })();

  // v0.2-C1b: active quest counter next to the other character stats.
  // v1.08: also drives the first-steps callout and the highlighted Location
  // nav button while the prologue talk to Koval is still unfinished.
  (async () => {
    const { status, data } = await getQuests();
    if (status !== 200 || !data) return;
    const activeCount = (data.active ?? []).length;
    const counter = /** @type {HTMLElement | null} */ (el.querySelector('.char-quests-counter'));
    if (activeCount > 0 && counter) {
      counter.textContent = t('ui.quests.counter', { n: activeCount });
      counter.hidden = false;
    }
    const onboarding = /** @type {HTMLElement | null} */ (
      el.querySelector('.char-onboarding')
    );
    if (onboarding && shouldShowStartOnboarding(character, data)) {
      onboarding.hidden = false;
      highlightLocationNav(true);
    }
  })();
}
