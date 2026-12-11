// v0.5: join one of the four factions or stay neutral. Membership gates the
// faction quest chains and is shown next to the reputation counters.

import {
  buyFactionBlueprint,
  getFactionState,
  joinFaction,
  leaveFaction,
} from '../api.js';
import { t } from '../i18n.js';
import { spriteIcon } from '../icons.js';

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
 * @property {string} [factionId]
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
      leave.className = 'btn btn-secondary';
      leave.textContent = t('ui.faction.leave');
      leave.addEventListener('click', async () => {
        error.textContent = '';
        const res = await leaveFaction();
        if (res.status === 200) {
          state = /** @type {FactionStatePayload} */ ({
            ...state,
            membership: res.data.membership,
            factions: res.data.factions,
          });
          options.onCharacterUpdated?.(res.data.character);
          render();
        } else {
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

  /**
   * @param {BlueprintOffer} offer
   * @returns {HTMLElement}
   */
  function buildBlueprintRow(offer) {
    const row = document.createElement('div');
    row.className = `faction-blueprint-row${offer.canBuy ? '' : ' locked'}`;
    const icon = spriteIcon(
      offer.iconImage ? [offer.iconImage] : [],
      '📜',
      'faction-blueprint-icon',
    );
    const body = document.createElement('div');
    body.className = 'faction-blueprint-body';
    const name = document.createElement('span');
    name.className = 'faction-blueprint-name';
    name.textContent = t(offer.weaponNameKey);
    const meta = document.createElement('span');
    meta.className = 'faction-blueprint-meta';
    meta.textContent = [
      t('ui.faction.blueprints.tier', { tier: offer.tier }),
      t('ui.faction.blueprints.price', { n: offer.tokenPrice }),
      t('ui.faction.blueprints.rep', { n: offer.reputation }),
    ].join(' · ');
    body.append(name, meta);

    const buy = document.createElement('button');
    buy.className = 'btn faction-blueprint-buy';
    buy.type = 'button';
    buy.textContent = t('ui.faction.blueprints.buy');
    buy.disabled = !offer.canBuy;
    if (!offer.canBuy) buy.title = blueprintReason(offer.reason);
    buy.addEventListener('click', async () => {
      error.textContent = '';
      message.textContent = '';
      const res = await buyFactionBlueprint(offer.itemId);
      if (res.status === 200 && res.data) {
        state = /** @type {FactionStatePayload} */ ({
          ...state,
          frontTokens: res.data.frontTokens,
          blueprints: res.data.blueprints,
        });
        message.textContent = t('ui.faction.blueprints.bought', {
          name: t(offer.weaponNameKey),
        });
        render();
        return;
      }
      error.textContent = blueprintReason(res.data?.error);
    });

    row.append(icon, body, buy);
    return row;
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
      blueprintsEl.append(head);
      for (const offer of list) blueprintsEl.append(buildBlueprintRow(offer));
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
