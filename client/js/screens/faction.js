// v0.5: join one of the four factions or stay neutral. Membership gates the
// faction quest chains and is shown next to the reputation counters.

import {
  buyFactionBlueprint,
  getFactionState,
  joinFaction,
  leaveFaction,
} from '../api.js';
import { t } from '../i18n.js';
import { itemIcon, spriteIcon } from '../icons.js';
import { itemStatsText } from '../item-stats.js';

/**
 * @typedef {object} FactionCard
 * @property {string} id
 * @property {string} nameKey
 * @property {string} icon
 * @property {string} [allyId]
 * @property {string} [baseLocationId]
 * @property {string} [kind]
 * @property {number} [reputation]
 * @property {{ progress: number, count: number, repReward: number }} [contract]
 */

/**
 * @typedef {object} BlueprintOffer
 * @property {string} itemId
 * @property {string} weaponNameKey
 * @property {number} tier
 * @property {number} tokenPrice
 * @property {number} reputation
 * @property {string} [iconImage]
 * @property {string} [weaponIconImage]
 * @property {string} [weaponCategory]
 * @property {string | null} [ammoType]
 * @property {{ min: number, max: number }} [damage]
 * @property {number} [burst]
 * @property {number} [range]
 * @property {number} [apCost]
 * @property {string[]} [tags]
 * @property {string} [nameKey]
 * @property {string} [weaponId]
 * @property {string} [factionId]
 * @property {number} [ownedTokens]
 * @property {number} [standing]
 * @property {boolean} canBuy
 * @property {string} [reason]
 */

/**
 * @typedef {object} FactionStatePayload
 * @property {string | null} membership
 * @property {FactionCard[]} available
 * @property {FactionCard[]} factions
 * @property {Record<string, number>} [frontTokens]
 * @property {Record<string, number>} [heat]
 * @property {BlueprintOffer[]} [blueprints]
 */

/**
 * @typedef {object} FactionOptions
 * @property {() => void} [onBack]
 * @property {(character: any) => void} [onCharacterUpdated]
 */

/**
 * @param {HTMLElement} root
 * @param {FactionOptions} [options]
 */
export function renderFaction(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'faction-screen';

  const head = document.createElement('div');
  head.className = 'location-head';
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t('ui.faction.title');
  const back = document.createElement('button');
  back.className = 'btn btn-secondary';
  back.textContent = t('ui.location.button.character');
  back.addEventListener('click', () => options.onBack?.());
  head.append(title, back);

  const subtitle = document.createElement('p');
  subtitle.className = 'location-desc';
  subtitle.textContent = t('ui.faction.subtitle');

  const message = document.createElement('p');
  message.className = 'location-action-message';
  const error = document.createElement('p');
  error.className = 'inline-error';

  const neutral = document.createElement('section');
  neutral.className = 'faction-neutral panel';
  const neutralTitle = document.createElement('h3');
  neutralTitle.textContent = t('ui.faction.neutral');
  const neutralDesc = document.createElement('p');
  neutralDesc.textContent = t('ui.faction.neutral_desc');
  neutral.append(neutralTitle, neutralDesc);

  const grid = document.createElement('div');
  grid.className = 'faction-grid';

  // v0.32: one-use faction weapon blueprints paid in front tokens.
  const blueprintsEl = document.createElement('section');
  blueprintsEl.className = 'faction-blueprints panel';

  wrap.append(head, subtitle, message, error, neutral, grid, blueprintsEl);
  root.replaceChildren(wrap);

  /** @type {FactionStatePayload | null} */
  let state = null;

  function render() {
    if (!state) return;
    grid.replaceChildren();
    neutral.replaceChildren(neutralTitle, neutralDesc);
    const member = state.membership;
    const memberFaction = member
      ? state.available.find((faction) => faction.id === member)
      : null;
    if (member) {
      neutralTitle.textContent = `${t('ui.faction.member')}: ${
        memberFaction ? t(memberFaction.nameKey) : member
      }`;
      neutralDesc.textContent = t('ui.faction.member_desc');
    } else {
      neutralTitle.textContent = t('ui.faction.neutral');
      neutralDesc.textContent = t('ui.faction.neutral_desc');
    }
    neutral.classList.toggle('active', Boolean(member));
    if (member) {
      const leave = document.createElement('button');
      leave.className = 'btn btn-secondary faction-leave-btn';
      leave.textContent = t('ui.faction.leave');
      leave.dataset.confirm = '0';
      leave.addEventListener('click', async () => {
        if (leave.dataset.confirm !== '1') {
          leave.dataset.confirm = '1';
          leave.textContent = t('ui.faction.leave_confirm');
          return;
        }
        leave.disabled = true;
        error.textContent = '';
        const res = await leaveFaction().catch(() => ({ status: 0, data: null }));
        if (res.status === 200) {
          state = /** @type {FactionStatePayload} */ ({
            ...state,
            membership: res.data.membership,
            factions: res.data.factions,
          });
          options.onCharacterUpdated?.(res.data.character);
          render();
        } else {
          leave.disabled = false;
          leave.dataset.confirm = '0';
          leave.textContent = t('ui.faction.leave');
          error.textContent = t('ui.error.data');
        }
      });
      neutral.append(leave);
    }

    for (const faction of state.available) {
      const stats = state.factions.find((entry) => entry.id === faction.id);
      const card = document.createElement('section');
      card.className = 'faction-card panel';
      if (member === faction.id) card.classList.add('active');
      card.dataset.faction = faction.id;

      const icon = spriteIcon(
        [`/assets/icons/factions/${faction.id}.png`],
        faction.icon,
        'faction-card-icon',
      );
      const name = document.createElement('h3');
      name.textContent = t(faction.nameKey);
      const ally = document.createElement('p');
      const allyFaction = state.available.find((entry) => entry.id === faction.allyId);
      ally.textContent = `${t('ui.faction.ally')}: ${allyFaction ? t(allyFaction.nameKey) : faction.allyId}`;
      const base = document.createElement('p');
      base.className = 'location-meta';
      base.textContent = `${t('ui.faction.kind.territorial')} · ${
        faction.baseLocationId ? t(`location.${faction.baseLocationId}.name`) : '—'
      }`;
      const rep = document.createElement('p');
      rep.textContent = t('ui.faction.reputation', { rep: stats?.reputation ?? 0 });
      const contract = document.createElement('p');
      contract.textContent = t('ui.faction.contract', {
        progress: stats?.contract?.progress ?? 0,
        count: stats?.contract?.count ?? 0,
        reward: stats?.contract?.repReward ?? 0,
      });
      const tokens = document.createElement('p');
      tokens.className = 'location-meta faction-tokens';
      tokens.textContent = t('ui.faction.tokens', {
        n: state.frontTokens?.[faction.id] ?? 0,
      });
      const heat = document.createElement('p');
      heat.className = 'location-meta faction-heat';
      heat.textContent = t('ui.faction.heat', { n: state.heat?.[faction.id] ?? 0 });
      card.append(icon, name, base, ally, rep, contract, tokens, heat);

      if (member !== faction.id && faction.baseLocationId) {
        const joinHint = document.createElement('p');
        joinHint.className = 'location-meta';
        joinHint.textContent = t('ui.faction.join_at_base', {
          location: t(`location.${faction.baseLocationId}.name`),
        });
        card.append(joinHint);
      }

      if (member === faction.id) {
        const badge = document.createElement('p');
        badge.className = 'faction-card-member';
        badge.textContent = `${t('ui.faction.member')}: ${t(faction.nameKey)}`;
        card.append(badge);
      } else if (!member) {
        const join = document.createElement('button');
        join.className = 'btn';
        join.textContent = t('ui.faction.join');
        join.addEventListener('click', async () => {
          error.textContent = '';
          const res = await joinFaction(faction.id);
          if (res.status === 200) {
            state = /** @type {FactionStatePayload} */ ({
              ...state,
              membership: res.data.membership,
              factions: res.data.factions,
            });
            options.onCharacterUpdated?.(res.data.character);
            render();
          } else {
            error.textContent = t(`ui.faction.error.${res.data?.error ?? 'unknown_faction'}`);
          }
        });
        card.append(join);
      }
      grid.append(card);
    }

    // v0.6 Spec-15: guilds share the reputation table but are not joined like
    // territorial factions. They are shown as contacts with their own standing.
    for (const guild of state.factions.filter((entry) => entry.kind === 'guild')) {
      const card = document.createElement('section');
      card.className = 'faction-card panel faction-guild';
      card.dataset.faction = guild.id;
      const icon = spriteIcon(
        [`/assets/icons/factions/${guild.id}.png`],
        guild.icon,
        'faction-card-icon',
      );
      const name = document.createElement('h3');
      name.textContent = t(guild.nameKey);
      const kind = document.createElement('p');
      kind.className = 'location-meta';
      kind.textContent = `${t('ui.faction.kind.guild')} · ${
        guild.baseLocationId ? t(`location.${guild.baseLocationId}.name`) : '—'
      }`;
      const rep = document.createElement('p');
      rep.textContent = t('ui.faction.guild_rank', { rep: guild.reputation ?? 0 });
      card.append(icon, name, kind, rep);
      grid.append(card);
    }

    renderBlueprints();
  }

  /** @param {string | null | undefined} code */
  function blueprintReason(code) {
    /** @type {Record<string, string>} */
    const map = {
      not_at_base: 'ui.faction.blueprints.error.not_at_base',
      reputation: 'ui.faction.blueprints.error.reputation',
      front_tokens: 'ui.faction.blueprints.error.front_tokens',
      not_found: 'ui.faction.blueprints.error.not_found',
      inventory_full: 'ui.inventory.error.inventory_full',
      needs_backpack: 'ui.inventory.error.needs_backpack',
    };
    return t((code && map[code]) ?? 'ui.error.data');
  }

  let blueprintSearch = '';
  let blueprintTier = 'all';
  let blueprintOnlyBuyable = false;
  /** @type {HTMLElement | null} */
  let blueprintControls = null;
  /** @type {HTMLElement | null} */
  let blueprintList = null;
  let blueprintNotice = '';
  let blueprintBusy = false;

  /** @param {BlueprintOffer} offer */
  function buildBlueprintRow(offer) {
    const row = document.createElement('div');
    row.className = `faction-blueprint-row${offer.canBuy ? '' : ' locked'}`;
    const icon = itemIcon(
      { iconImage: offer.weaponIconImage ?? offer.iconImage },
      '📜',
      'faction-blueprint-icon',
    );
    const body = document.createElement('div');
    body.className = 'faction-blueprint-body';
    const name = document.createElement('span');
    name.className = 'faction-blueprint-name';
    name.textContent = t(offer.weaponNameKey);
    const statsText = itemStatsText(offer);
    const meta = document.createElement('span');
    meta.className = 'faction-blueprint-meta';
    meta.textContent = [
      t('ui.faction.blueprints.tier', { tier: offer.tier }),
      t('ui.faction.blueprints.price_balance', {
        n: offer.tokenPrice,
        have: offer.ownedTokens ?? 0,
      }),
      t('ui.faction.blueprints.rep_balance', {
        n: offer.reputation,
        have: offer.standing ?? 0,
      }),
    ].join(' · ');
    body.append(name);
    if (statsText) {
      const stats = document.createElement('span');
      stats.className = 'faction-blueprint-stats';
      stats.textContent = statsText;
      body.append(stats);
    }
    body.append(meta);
    if (!offer.canBuy) {
      const reason = document.createElement('span');
      reason.className = 'faction-blueprint-reason';
      reason.textContent = blueprintReason(offer.reason);
      body.append(reason);
    }

    const buy = document.createElement('button');
    buy.className = 'btn faction-blueprint-buy';
    buy.type = 'button';
    buy.textContent = t('ui.faction.blueprints.buy');
    buy.disabled = !offer.canBuy || blueprintBusy;
    if (!offer.canBuy) buy.title = blueprintReason(offer.reason);
    buy.addEventListener('click', async () => {
      if (blueprintBusy) return;
      blueprintBusy = true;
      error.textContent = '';
      message.textContent = '';
      const res = await buyFactionBlueprint(offer.itemId);
      blueprintBusy = false;
      if (res.status === 200 && res.data) {
        state = /** @type {FactionStatePayload} */ ({
          ...state,
          frontTokens: res.data.frontTokens,
          blueprints: res.data.blueprints,
        });
        blueprintNotice = t('ui.faction.blueprints.bought', {
          name: t(offer.weaponNameKey),
        });
        if (res.data.character) options.onCharacterUpdated?.(res.data.character);
        render();
        return;
      }
      error.textContent = blueprintReason(res.data?.error);
    });

    row.append(icon, body, buy);
    return row;
  }

  function ensureBlueprintControls() {
    if (blueprintControls) return;
    const controls = document.createElement('div');
    controls.className = 'faction-blueprint-controls';
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'faction-blueprint-search';
    search.placeholder = t('ui.faction.blueprints.search');
    search.setAttribute('aria-label', t('ui.faction.blueprints.search'));
    search.addEventListener('input', () => {
      blueprintSearch = search.value.trim().toLowerCase();
      renderBlueprintList();
    });
    const tier = document.createElement('select');
    tier.className = 'faction-blueprint-tier';
    tier.setAttribute('aria-label', t('ui.faction.blueprints.tier'));
    const all = document.createElement('option');
    all.value = 'all';
    all.textContent = t('ui.faction.blueprints.all_tiers');
    tier.append(all);
    for (let n = 3; n <= 8; n += 1) {
      const opt = document.createElement('option');
      opt.value = String(n);
      opt.textContent = t('ui.faction.blueprints.tier', { tier: n });
      tier.append(opt);
    }
    tier.addEventListener('change', () => {
      blueprintTier = tier.value;
      renderBlueprintList();
    });
    const available = document.createElement('label');
    available.className = 'faction-blueprint-available';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.addEventListener('change', () => {
      blueprintOnlyBuyable = checkbox.checked;
      renderBlueprintList();
    });
    available.append(checkbox, document.createTextNode(t('ui.faction.blueprints.only_available')));
    controls.append(search, tier, available);
    blueprintControls = controls;
    blueprintList = document.createElement('div');
    blueprintList.className = 'faction-blueprints-list';
  }

  function renderBlueprintList() {
    const s = state;
    if (!s || !blueprintList) return;
    const scrollTop = blueprintList.scrollTop;
    blueprintList.replaceChildren();
    const offers = (s.blueprints ?? []).filter((offer) => {
      if (offer.tier !== undefined && String(offer.tier) !== blueprintTier && blueprintTier !== 'all') {
        return false;
      }
      if (blueprintOnlyBuyable && !offer.canBuy) return false;
      if (blueprintSearch) {
        const hay = `${t(offer.weaponNameKey)} ${t(offer.nameKey ?? '')} ${offer.weaponId ?? ''}`.toLowerCase();
        if (!hay.includes(blueprintSearch)) return false;
      }
      return true;
    });
    if (offers.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.faction.blueprints.no_matches');
      blueprintList.append(empty);
      return;
    }
    for (const faction of s.available.filter(
      (entry) => entry.kind === 'territorial',
    )) {
      const list = offers.filter((offer) => offer.factionId === faction.id);
      if (list.length === 0) continue;
      const head = document.createElement('div');
      head.className = 'faction-blueprints-head';
      const name = document.createElement('span');
      name.className = 'faction-blueprints-name';
      name.textContent = t(faction.nameKey);
      const tokens = document.createElement('span');
      tokens.className = 'faction-blueprints-tokens';
      tokens.textContent = t('ui.faction.tokens', {
        n: s.frontTokens?.[faction.id] ?? 0,
      });
      head.append(name, tokens);
      blueprintList.append(head);
      for (const offer of list) blueprintList.append(buildBlueprintRow(offer));
    }
    blueprintList.scrollTop = scrollTop;
  }

  function renderBlueprints() {
    const s = state;
    if (!s) return;
    blueprintsEl.replaceChildren();
    const title = document.createElement('h3');
    title.textContent = t('ui.faction.blueprints.title');
    const hint = document.createElement('p');
    hint.className = 'location-meta';
    hint.textContent = t('ui.faction.blueprints.hint');
    blueprintsEl.append(title, hint);

    const offers = s.blueprints ?? [];
    if (offers.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.faction.blueprints.empty');
      blueprintsEl.append(empty);
      return;
    }
    ensureBlueprintControls();
    if (blueprintNotice) {
      const notice = document.createElement('p');
      notice.className = 'location-action-message faction-blueprint-notice';
      notice.textContent = blueprintNotice;
      blueprintsEl.append(notice);
      blueprintNotice = '';
    }
    if (blueprintControls) blueprintsEl.append(blueprintControls);
    if (blueprintList) {
      renderBlueprintList();
      blueprintsEl.append(blueprintList);
    }
  }

  (async () => {
    const { status, data } = await getFactionState();
    if (status !== 200) {
      error.textContent = t('ui.error.data');
      return;
    }
    state = data;
    render();
  })();
}
