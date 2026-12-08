// Character screen (stage 2): stats, HP/AP, money, location. Display only.

import { t } from '../i18n.js';
import {
  getInventory,
  getCharacter,
  getQuests,
  spendStatPoint,
  getActiveBattle,
  getFactionState,
  unequipItem,
} from '../api.js';
import { characterPortrait, itemIcon, spriteIcon } from '../icons.js';
import { professionIconHtml } from '../profession-icons.js';
import { playerFrameUrl, playerSpriteDir } from '../battle/player-sprites.js';
import { armorTotals, itemStatsText, statBuffed, statDebuffed } from '../item-stats.js';
import { setById, setPreviewLines } from '../armor-set-lines.js';
import { renderInventoryPanel } from './inventory.js';

const SLOT_ORDER = ['weapon', 'head', 'torso', 'jacket', 'legs', 'boots'];
const QUALITY_COLORS = {
  common: '#d4c9b8',
  blue: '#4a9eff',
  yellow: '#e0c341',
  purple: '#b56cff',
};

function escapeAttr(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function statBreakdownText(breakdown) {
  if (!breakdown) return '';
  const lines = [`${t('ui.stat.source.base')}: ${breakdown.base}`];
  if (breakdown.equipment) {
    lines.push(`${t('ui.stat.source.gear')}: ${breakdown.equipment > 0 ? '+' : ''}${breakdown.equipment}`);
  }
  if (breakdown.armorSet) {
    lines.push(`${t('ui.stat.source.armor_set')}: ${breakdown.armorSet > 0 ? '+' : ''}${breakdown.armorSet}`);
  }
  if (breakdown.profession) {
    lines.push(`${t('ui.stat.source.profession')}: ${breakdown.profession > 0 ? '+' : ''}${breakdown.profession}`);
  }
  lines.push(`${t('ui.stat.total')}: ${breakdown.total}`);
  return lines.join('\n');
}

function bindStatTooltips(host) {
  let tooltip = null;
  let timer = null;
  let active = null;
  const hide = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    active = null;
    tooltip?.classList.remove('visible');
  };
  const show = (row) => {
    const text = row?.dataset?.tooltip;
    const html = row?.dataset?.tooltipHtml;
    if (!text && !html) return;
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.className = 'char-stat-tooltip';
      document.body.append(tooltip);
    }
    if (html) tooltip.innerHTML = html;
    else tooltip.textContent = text;
    tooltip.classList.add('visible');
    const rect = row.getBoundingClientRect();
    const width = tooltip.offsetWidth || 220;
    const height = tooltip.offsetHeight || 80;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left - width - 10));
    const top = rect.top + height > window.innerHeight - 8
      ? Math.max(8, window.innerHeight - height - 8)
      : rect.top;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  };
  host.addEventListener('mouseover', (event) => {
    const row = event.target instanceof Element
      ? event.target.closest('[data-tooltip], [data-tooltip-html]')
      : null;
    if (!row || row === active) return;
    hide();
    active = row;
    timer = setTimeout(() => {
      timer = null;
      if (active === row) show(row);
    }, 280);
  });
  host.addEventListener('mouseout', (event) => {
    const next = event.relatedTarget instanceof Element
      ? event.relatedTarget.closest('[data-tooltip], [data-tooltip-html]')
      : null;
    if (next && next === active) return;
    hide();
  });
}

function lifeBreakdownText(breakdown) {
  if (!breakdown) return '';
  const lines = [`${t('ui.stat.source.base')}: ${breakdown.base}`];
  for (const [key, labelKey] of [
    ['equipment', 'ui.stat.source.gear'],
    ['perk', 'ui.stat.source.perk'],
    ['profession', 'ui.stat.source.profession'],
    ['set', 'ui.stat.source.set'],
  ]) {
    const value = breakdown[key] ?? 0;
    if (value) lines.push(`${t(labelKey)}: ${value > 0 ? '+' : ''}${value}`);
  }
  lines.push(`${t('ui.stat.total')}: ${breakdown.total}`);
  return lines.join('\n');
}

function bindStatButtons(host, root, options) {
  host.addEventListener('click', async (event) => {
    const button = event.target instanceof Element
      ? event.target.closest('.stat-add')
      : null;
    if (!button) return;
    button.disabled = true;
    const res = await spendStatPoint(button.dataset.stat).catch(() => ({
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

function statRow(key, value, breakdown = null, canSpend = false) {
  const buffed = breakdown && breakdown.total !== breakdown.base;
  const tip = buffed ? statBreakdownText(breakdown) : '';
  const baseValue = breakdown?.base ?? value;
  return `
    <div class="stat-row${buffed ? ' buffed' : ''}"${tip ? ` data-tooltip="${escapeAttr(tip)}"` : ''}>
      <span class="stat-name-wrap">
        <span class="stat-name" data-i18n="ui.stat.${key}">${t(`ui.stat.${key}`)}</span>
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
function skillKind(skillType) {
  return skillType.startsWith('weapon_') ? 'weapon' : skillType;
}

function skillUsesText(skill) {
  if (skill.maxed) return t('ui.skill.max');
  return t(`ui.skill.uses.${skillKind(skill.skillType)}`, {
    uses: skill.uses,
    need: skill.need,
  });
}

function skillBonusText(skill) {
  const bonus = Number.isFinite(skill.bonus) ? skill.bonus : 0;
  const texts = [t(`ui.skill.bonus.${skillKind(skill.skillType)}`, { bonus })];
  if (Number.isFinite(skill.damageBonus)) {
    texts.push(t('ui.skill.bonus.damage', { damage: Math.round(skill.damageBonus * 100) }));
  }
  return texts.join(' · ');
}

// v0.2-B3/B4: all 7 skills (5 weapons + armor + medicine), display only.
function skillsPanel(skills) {
  if (!Array.isArray(skills) || skills.length === 0) return '';
  const rows = skills
    .map((s) => {
      const uses = Number.isFinite(s.uses) ? s.uses : 0;
      const cap = Number.isFinite(s.cap) ? s.cap : 100;
      const percent = Number.isFinite(s.percent)
        ? Math.max(0, Math.min(100, s.percent))
        : 0;
      return `
      <div class="skill-row" data-skill="${s.skillType}">
        <div class="skill-head">
          <span class="skill-name">${t(`ui.skill.${s.skillType}`)}</span>
          <span class="skill-level">${t('ui.skill.points', {
            value: s.value,
            cap: s.cap,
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

export function renderCharacter(root, character, options = {}) {
  const hpTotal = character.hpBreakdown?.total ?? character.hp_max;
  const apTotal = character.apBreakdown?.total ?? character.ap_max;
  const hpPct = hpTotal > 0
    ? Math.round((character.hp_current / hpTotal) * 100)
    : 0;
  const hpBuffed = character.hpBreakdown && hpTotal !== character.hpBreakdown.base;
  const apBuffed = character.apBreakdown && apTotal !== character.apBreakdown.base;
  const hpTip = hpBuffed ? lifeBreakdownText(character.hpBreakdown) : '';
  const apTip = apBuffed ? lifeBreakdownText(character.apBreakdown) : '';
  const xpNext = character.xpNext === null ? null : character.xpNext ?? 600 * character.level;
  const locationName = t(`location.${character.location_id}.name`);

  const el = document.createElement('div');
  el.className = 'char-sheet';
  el.innerHTML = `
    <div class="char-top">
      <div class="panel char-identity char-vitals">
        <span class="char-portrait-placeholder"></span>
        <div class="hp-bar${hpTip ? ' buffed' : ''}"${hpTip ? ` data-tooltip="${escapeAttr(hpTip)}"` : ''}><div class="hp-bar-fill" style="width:${hpPct}%"></div>
          <span class="bar-label">${t('ui.character.hp', { cur: character.hp_current, max: hpTotal })}</span>
        </div>
        <div class="ap-bar${apTip ? ' buffed' : ''}"${apTip ? ` data-tooltip="${escapeAttr(apTip)}"` : ''}><div class="ap-bar-fill" style="width:100%"></div>
          <span class="bar-label">${t('ui.character.ap', { cur: apTotal, max: apTotal })}</span>
        </div>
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
        ${(character.profession === 'psionik' || character.psi_awakened) && character.psi_max > 0
          ? `<p>${t('ui.character.psi', {
              cur: character.psi_current ?? 0,
              max: character.psi_max,
            })}</p>`
          : ''}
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
      </div>
    </div>
  `;
  // v0.9: skills sit right below the top dashboard. They used to be appended
  // after the tall inventory panel, where players had to scroll past ~600 px of
  // gear to discover them.
  el.insertAdjacentHTML('beforeend', skillsPanel(character.skills));
  if (options.onOpenMap || options.onOpenPerks || options.onOpenQuests || options.onOpenFaction || options.onOpenLobby || options.onLocation) {
    const nav = document.createElement('div');
    nav.className = 'screen-buttons char-controls';
    if (options.onLocation) {
      const locationBtn = document.createElement('button');
      locationBtn.className = 'btn';
      locationBtn.textContent = t('ui.character.button.location');
      locationBtn.prepend(spriteIcon(['/assets/icons/ui/battle_move.png'], '➜', 'ui-icon'));
      locationBtn.addEventListener('click', () => options.onLocation());
      nav.append(locationBtn);
    }
    if (options.onOpenFaction) {
      const factionBtn = document.createElement('button');
      factionBtn.className = 'btn btn-secondary';
      factionBtn.textContent = t('ui.location.button.faction');
      factionBtn.prepend(spriteIcon(['/assets/icons/ui/nav_faction.png'], '⚑', 'ui-icon'));
      factionBtn.addEventListener('click', () => options.onOpenFaction());
      nav.append(factionBtn);
    }
    if (options.onOpenPerks) {
      const perksBtn = document.createElement('button');
      perksBtn.className = 'btn btn-secondary';
      perksBtn.textContent = t('ui.character.button.perks');
      perksBtn.prepend(spriteIcon(['/assets/icons/ui/nav_perks.png'], '✦', 'ui-icon'));
      perksBtn.addEventListener('click', () => options.onOpenPerks());
      nav.append(perksBtn);
    }
    if (options.onOpenQuests) {
      const questsBtn = document.createElement('button');
      questsBtn.className = 'btn btn-secondary';
      questsBtn.textContent = t('ui.quests.button.log');
      questsBtn.prepend(spriteIcon(['/assets/icons/ui/nav_quests.png'], '📜', 'ui-icon'));
      questsBtn.addEventListener('click', () => options.onOpenQuests());
      nav.append(questsBtn);
    }
    if (options.onOpenLobby) {
      // v0.3-LANa1b: hidden while a battle is active (the lobby must not be
      // entered mid-fight). GET /api/battle/active answers 404 when there is
      // none, so only that status reveals the entry.
      const lobbyBtn = document.createElement('button');
      lobbyBtn.className = 'btn btn-secondary';
      lobbyBtn.textContent = t('ui.lobby.button.open');
      lobbyBtn.prepend(spriteIcon(['/assets/icons/ui/nav_lobby.png'], '👥', 'ui-icon'));
      lobbyBtn.hidden = true;
      lobbyBtn.addEventListener('click', () => options.onOpenLobby());
      nav.append(lobbyBtn);
      getActiveBattle()
        .then(({ status }) => {
          lobbyBtn.hidden = status !== 404;
        })
        .catch(() => {});
    }
    if (options.onOpenMap) {
      const mapBtn = document.createElement('button');
      mapBtn.className = 'btn btn-secondary';
      mapBtn.textContent = t('ui.location.button.map');
      mapBtn.prepend(spriteIcon(['/assets/icons/ui/nav_map.png'], '🗺', 'ui-icon'));
      mapBtn.addEventListener('click', () => options.onOpenMap());
      nav.append(mapBtn);
    }
    el.append(nav);
  }

  // Equipment block (loaded async — inventory may not exist yet).
  const equipPanel = document.createElement('div');
  equipPanel.className = 'panel char-equipment';
  const inventoryPanel = document.createElement('div');
  inventoryPanel.className = 'panel char-inventory';
  const inventoryTitle = document.createElement('p');
  inventoryTitle.className = 'equip-title';
  inventoryTitle.textContent = t('ui.inventory.title');
  const inventoryBody = document.createElement('div');
  inventoryBody.className = 'char-inventory-body';
  inventoryPanel.append(inventoryTitle, inventoryBody);
  el.append(equipPanel, inventoryPanel);

  async function unequipFromDoll(entry) {
    const res = await unequipItem(entry.inventoryId);
    if (res.status !== 200 || !res.data) return;
    renderDoll({
      ...(inventoryData ?? {}),
      items: res.data.inventory,
      equipped: res.data.equipped,
    });
    await inventoryController?.refresh();
    await refreshSheet();
  }

  let inventoryData = null;

  async function refreshSheet() {
    const refreshed = await getCharacter().catch(() => ({ status: 0, data: null }));
    if (refreshed.status === 200 && refreshed.data?.character) {
      options.onCharacterUpdated?.(refreshed.data.character);
      if (!root.isConnected) return;
      renderCharacter(root, refreshed.data.character, options);
    }
  }

  function renderDoll(data) {
    inventoryData = { ...(inventoryData ?? {}), ...data };
    const armorSets = inventoryData.armorSets;
    equipPanel.replaceChildren();
    const title = document.createElement('p');
    title.className = 'equip-title';
    title.textContent = t('ui.inventory.slot.title');
    equipPanel.append(title);

    const equippedItems = [];
    const entriesBySlot = new Map();
    for (const slot of SLOT_ORDER) {
      const eq = data.equipped[slot];
      const entry = eq ? data.items.find((i) => i.inventoryId === eq.inventoryId) : null;
      if (entry) {
        entriesBySlot.set(slot, entry);
        equippedItems.push(entry.item);
      }
    }

    const doll = document.createElement('div');
    doll.className = 'char-doll';

    const figure = document.createElement('div');
    figure.className = 'char-doll-figure-wrap';
    const img = document.createElement('img');
    img.className = 'char-doll-figure';
    img.src = playerFrameUrl('idle', 0, playerSpriteDir(character.gender, character.armorClass));
    img.alt = t('ui.character.doll.alt');
    figure.append(img);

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
    for (const zone of ['head', 'torso', 'arms', 'legs']) {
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
    const hint = document.createElement('p');
    hint.className = 'char-doll-hint';
    hint.textContent = t('ui.character.doll.hint');
    totalsEl.append(hint);
    figure.append(totalsEl);

    doll.append(figure);

    for (const slot of SLOT_ORDER) {
      const entry = entriesBySlot.get(slot);
      const cell = document.createElement('div');
      cell.className = 'equip-slot char-doll-slot';
      cell.style.gridArea = slot;

      const label = document.createElement('span');
      label.className = 'equip-slot-label';
      label.textContent = t(`ui.inventory.slot.${slot}`);
      cell.append(label);

      if (entry) {
        const icon = itemIcon(entry.item, '❓', 'equip-slot-icon item-icon');
        const name = document.createElement('span');
        name.className = 'equip-slot-name';
        name.textContent = t(entry.item.nameKey);
        name.style.color =
          QUALITY_COLORS[entry.quality] ?? QUALITY_COLORS.common;
        cell.append(icon, name);

        const stats = itemStatsText(entry.item, entry.baseItem);
        if (stats) {
          const statsEl = document.createElement('span');
          statsEl.className = 'equip-slot-stats';
          if (statBuffed(entry.item, entry.baseItem)) statsEl.classList.add('buffed');
          else if (statDebuffed(entry.item, entry.baseItem)) statsEl.classList.add('debuffed');
          statsEl.textContent = stats;
          cell.append(statsEl);
        }

        const tip = [];
        const color = QUALITY_COLORS[entry.quality] ?? QUALITY_COLORS.common;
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
        if (stats) {
          const tone = statBuffed(entry.item, entry.baseItem)
            ? ' stat-buffed'
            : statDebuffed(entry.item, entry.baseItem)
              ? ' stat-debuffed'
              : '';
          tip.push(`<div class="tooltip-line${tone}">${escapeAttr(stats)}</div>`);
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
        const set = setById(armorSets, entry.item.setId);
        if (set) {
          const pieces = equippedItems.filter(
            (piece) => piece.setId === entry.item.setId,
          ).length;
          for (const line of setPreviewLines(
            set,
            armorSets,
            pieces,
            set.items?.length ?? 5,
          )) {
            tip.push(`<div class="tooltip-set">${escapeAttr(line)}</div>`);
          }
        }
        tip.push(
          `<div class="tooltip-price">${escapeAttr(
            t('ui.inventory.detail.price', { price: entry.item.price }),
          )}</div>`,
        );
        cell.dataset.tooltipHtml = tip.join('');
        cell.classList.add('clickable');
        cell.addEventListener('click', () => {
          void unequipFromDoll(entry);
        });
      } else {
        cell.classList.add('empty');
        const empty = document.createElement('span');
        empty.className = 'equip-slot-empty';
        empty.textContent = t('ui.inventory.slot.empty');
        cell.append(empty);
      }
      doll.append(cell);
    }

    equipPanel.append(doll);
  }

  (async () => {
    const { status, data } = await getInventory();
    if (status !== 200) return;
    renderDoll(data);
  })();
  const inventoryController = renderInventoryPanel(inventoryBody, {
    onChanged: (next) => {
      renderDoll(next);
      setTimeout(() => {
        void refreshSheet();
      }, 0);
    },
  });
  el.querySelector('.char-portrait-placeholder')?.replaceWith(characterPortrait(character));
  root.replaceChildren(el);
  bindStatTooltips(el);
  bindStatButtons(el, root, options);

  // v0.5-fix: membership and standing with the faction, right below the
  // profession line. The payload also carries the reputation cap.
  (async () => {
    const factionEl = /** @type {HTMLElement | null} */ (el.querySelector('.char-faction'));
    if (!factionEl) return;
    const { status, data } = await getFactionState().catch(() => ({ status: 0, data: null }));
    if (status !== 200 || !data) return;
    const membership = data.membership ?? character.faction_id ?? null;
    const faction = membership
      ? (data.factions ?? []).find((entry) => entry.id === membership)
      : null;
    if (!faction) {
      factionEl.textContent = t('ui.character.faction_none');
      return;
    }
    const max = data.reputationMax ?? 100;
    factionEl.classList.remove('muted');
    factionEl.textContent = t('ui.character.faction_reputation', {
      faction: `${faction.icon} ${t(faction.nameKey)}`,
      rep: faction.reputation,
      max,
    });
    factionEl.dataset.tooltip = t('ui.faction.member_desc');
  })();

  // v0.2-C1b: active quest counter next to the other character stats.
  (async () => {
    const { status, data } = await getQuests();
    if (status !== 200 || !data) return;
    const activeCount = (data.active ?? []).length;
    const counter = /** @type {HTMLElement | null} */ (el.querySelector('.char-quests-counter'));
    if (activeCount > 0 && counter) {
      counter.textContent = t('ui.quests.counter', { n: activeCount });
      counter.hidden = false;
    }
  })();
}
