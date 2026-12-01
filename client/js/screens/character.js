// Character screen (stage 2): stats, HP/AP, money, location. Display only.

import { t } from '../i18n.js';
import { getInventory, getQuests, getActiveBattle } from '../api.js';
import { characterPortrait, itemIcon } from '../icons.js';

const SLOT_ORDER = ['weapon', 'head', 'torso', 'jacket', 'legs', 'boots'];

function statRow(key, value) {
  return `
    <div class="stat-row">
      <span class="stat-name" data-i18n="ui.stat.${key}">${t(`ui.stat.${key}`)}</span>
      <span class="stat-value">${value}</span>
    </div>`;
}

// v0.2-B3/B4: all 7 skills (5 weapons + armor + medicine), display only.
function skillsPanel(skills) {
  if (!Array.isArray(skills) || skills.length === 0) return '';
  const rows = skills
    .map(
      (s) => `
      <div class="stat-row">
        <span class="stat-name">${t(`ui.skill.${s.skillType}`)}</span>
        <span class="stat-value">${t('ui.skill.value', { value: s.value })}</span>
        <span class="stat-value muted">${t('ui.skill.progress', { uses: s.uses })}</span>
      </div>`,
    )
    .join('');
  return `
    <div class="panel char-skills">
      <p class="equip-title">${t('ui.skills.title')}</p>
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
          ? `<p>${t('ui.profession.current', { name: t(`profession.${character.profession}.name`) })}</p>`
          : `<p class="muted">${t('ui.profession.none')}</p>`}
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
      </div>
    </div>
  `;
  if (options.onOpenMap || options.onOpenInventory || options.onOpenPerks || options.onOpenQuests || options.onOpenFaction || options.onOpenLobby || options.onArena || options.onOpenCharacters) {
    const nav = document.createElement('div');
    nav.className = 'screen-buttons char-controls';
    // v0.5: the one-time Arena trial after wake_up.
    if (options.onArena) {
      const battleBtn = document.createElement('button');
      battleBtn.className = 'btn btn-danger';
      battleBtn.textContent = t('ui.battle.test.start');
      battleBtn.addEventListener('click', () => options.onArena());
      nav.append(battleBtn);
    }
    if (options.onOpenInventory) {
      const invBtn = document.createElement('button');
      invBtn.className = 'btn btn-secondary';
      invBtn.textContent = t('ui.inventory.title');
      invBtn.addEventListener('click', () => options.onOpenInventory());
      nav.append(invBtn);
    }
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
    // v0.4: back to the character list (and logout) without losing this save.
    if (options.onOpenCharacters) {
      const charsBtn = document.createElement('button');
      charsBtn.className = 'btn btn-secondary';
      charsBtn.textContent = t('ui.character.button.characters');
      charsBtn.addEventListener('click', () => options.onOpenCharacters());
      nav.append(charsBtn);
    }
    el.append(nav);
  }

  // Equipment block (loaded async — inventory may not exist yet).
  const equipPanel = document.createElement('div');
  equipPanel.className = 'panel char-equipment';
  el.append(equipPanel);
  el.insertAdjacentHTML('beforeend', skillsPanel(character.skills));
  (async () => {
    const { status, data } = await getInventory();
    if (status !== 200) return;
    equipPanel.replaceChildren();
    const title = document.createElement('p');
    title.className = 'equip-title';
    title.textContent = t('ui.inventory.slot.title');
    equipPanel.append(title);
    for (const slot of SLOT_ORDER) {
      const row = document.createElement('div');
      row.className = 'stat-row';
      const name = document.createElement('span');
      name.className = 'stat-name';
      name.textContent = t(`ui.inventory.slot.${slot}`);
      const value = document.createElement('span');
      value.className = 'stat-value';
      const eq = data.equipped[slot];
      const entry = eq ? data.items.find((i) => i.inventoryId === eq.inventoryId) : null;
      if (entry) {
        const icon = itemIcon(entry.item, '❓', 'item-icon');
        const label = document.createElement('span');
        label.textContent = t(entry.item.nameKey);
        value.replaceChildren(icon, document.createTextNode(' '), label);
      } else {
        value.textContent = t('ui.inventory.slot.empty');
      }
      row.append(name, value);
      equipPanel.append(row);
    }
  })();
  el.querySelector('.char-portrait-placeholder')?.replaceWith(characterPortrait(character));
  root.replaceChildren(el);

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
