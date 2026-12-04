// Character screen (stage 2): stats, HP/AP, money, location. Display only.

import { t } from '../i18n.js';
import {
  getInventory,
  getQuests,
  getActiveBattle,
  getFactionState,
  unequipItem,
} from '../api.js';
import { characterPortrait, itemIcon } from '../icons.js';
import { professionIconHtml } from '../profession-icons.js';
import { playerFrameUrl, playerSpriteDir } from '../battle/player-sprites.js';
import { armorTotals, itemStatsText } from '../item-stats.js';
import { renderInventoryPanel } from './inventory.js';

const SLOT_ORDER = ['weapon', 'head', 'torso', 'jacket', 'legs', 'boots'];

function statRow(key, value) {
  return `
    <div class="stat-row">
      <span class="stat-name" data-i18n="ui.stat.${key}">${t(`ui.stat.${key}`)}</span>
      <span class="stat-value">${value}</span>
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
  const hpPct = character.hp_max > 0
    ? Math.round((character.hp_current / character.hp_max) * 100)
    : 0;
  const xpNext = 600 * character.level;
  const locationName = t(`location.${character.location_id}.name`);

  const el = document.createElement('div');
  el.className = 'char-sheet';
  el.innerHTML = `
    <div class="char-top">
      <div class="panel char-identity char-vitals">
        <span class="char-portrait-placeholder"></span>
        <div class="hp-bar"><div class="hp-bar-fill" style="width:${hpPct}%"></div>
          <span class="bar-label">${t('ui.character.hp', { cur: character.hp_current, max: character.hp_max })}</span>
        </div>
        <div class="ap-bar"><div class="ap-bar-fill" style="width:100%"></div>
          <span class="bar-label">${t('ui.character.ap', { cur: character.ap_max, max: character.ap_max })}</span>
        </div>
      </div>
      <div class="panel char-summary">
        <h2 class="char-name">${character.name}</h2>
        <p>${t('ui.character.level', { level: character.level })}</p>
        <p>${t('ui.character.gender', {
          gender: t(`ui.character.create.gender.${character.gender === 'female' ? 'female' : 'male'}`),
        })}</p>
        <p>${t('ui.character.xp', { xp: character.xp, next: xpNext })}</p>
        <p title="${t('ui.character.money_tooltip')}">🪖 ${t('ui.character.money', { money: character.money })}</p>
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
        ${character.perk_points > 0
          ? `<p>${t('ui.character.perk_points', { n: character.perk_points })}
               <span class="muted">— ${t('ui.character.perk_points_note')}</span></p>`
          : ''}
        <p class="char-quests-counter" hidden></p>
      </div>
      <div class="panel char-stats">
        ${statRow('str', character.str)}
        ${statRow('agi', character.agi)}
        ${statRow('int', character.int)}
        ${statRow('end', character.end)}
        ${statRow('per', character.per)}
        ${statRow('intel', character.intel)}
        ${(character.setBonuses?.active ?? []).map((entry) => {
          const label = entry.type === 'stat'
            ? t(`ui.stat.${entry.stat ?? 'str'}`)
            : t(`ui.set.bonus.${entry.type}`);
          return `<p class="char-set-bonus" data-set="${entry.id}">${t(entry.nameKey)}: +${entry.value} ${label}</p>`;
        }).join('')}
      </div>
    </div>
  `;
  if (options.onOpenMap || options.onOpenPerks || options.onOpenQuests || options.onOpenFaction || options.onOpenLobby) {
    const nav = document.createElement('div');
    nav.className = 'screen-buttons char-controls';
    if (options.onOpenFaction) {
      const factionBtn = document.createElement('button');
      factionBtn.className = 'btn btn-secondary';
      factionBtn.textContent = t('ui.location.button.faction');
      factionBtn.addEventListener('click', () => options.onOpenFaction());
      nav.append(factionBtn);
    }
    if (options.onOpenPerks) {
      const perksBtn = document.createElement('button');
      perksBtn.className = 'btn btn-secondary';
      perksBtn.textContent = t('ui.character.button.perks');
      perksBtn.addEventListener('click', () => options.onOpenPerks());
      nav.append(perksBtn);
    }
    if (options.onOpenQuests) {
      const questsBtn = document.createElement('button');
      questsBtn.className = 'btn btn-secondary';
      questsBtn.textContent = t('ui.quests.button.log');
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
  el.insertAdjacentHTML('beforeend', skillsPanel(character.skills));

  async function unequipFromDoll(entry) {
    const res = await unequipItem(entry.inventoryId);
    if (res.status !== 200 || !res.data) return;
    renderDoll({ items: res.data.inventory, equipped: res.data.equipped });
    await inventoryController?.refresh();
  }

  function renderDoll(data) {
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
    const totalsEl = document.createElement('div');
    totalsEl.className = 'char-doll-totals';
    const totalsTitle = document.createElement('p');
    totalsTitle.className = 'char-doll-totals-title';
    totalsTitle.textContent = t('ui.character.doll.title');
    totalsEl.append(totalsTitle);
    for (const zone of ['head', 'torso', 'arms', 'legs']) {
      const row = document.createElement('div');
      row.className = 'char-doll-total-row';
      const label = document.createElement('span');
      label.textContent = t(`ui.battle.zone.${zone}`);
      const value = document.createElement('span');
      value.className = 'char-doll-total-value';
      value.textContent = String(totals[zone]);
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
        cell.append(icon, name);

        const stats = itemStatsText(entry.item);
        if (stats) {
          const statsEl = document.createElement('span');
          statsEl.className = 'equip-slot-stats';
          statsEl.textContent = stats;
          cell.append(statsEl);
        }

        const tip = [t(entry.item.nameKey)];
        if (entry.item.descriptionKey) tip.push(t(entry.item.descriptionKey));
        if (stats) tip.push(stats);
        if (entry.condition) {
          tip.push(t('ui.inventory.detail.durability', {
            cur: entry.condition.current,
            max: entry.condition.max,
            base: entry.condition.base,
          }));
        }
        tip.push(t('ui.inventory.detail.price', { price: entry.item.price }));
        cell.title = tip.filter(Boolean).join('\n');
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
      renderDoll({ items: next.items, equipped: next.equipped });
    },
  });
  el.querySelector('.char-portrait-placeholder')?.replaceWith(characterPortrait(character));
  root.replaceChildren(el);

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
    factionEl.title = t('ui.faction.member_desc');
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
