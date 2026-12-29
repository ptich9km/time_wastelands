// v0.5 / v0.97: join one of the four factions or stay neutral. Membership
// gates quest chains and is shown next to the reputation counters. Blueprint
// purchases live in the unified shop (Faction department), not here.

import {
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
 * @property {boolean} [member]
 * @property {boolean} [candidate]
 * @property {{ progress: number, count: number, repReward: number }} [contract]
 */

/**
 * @typedef {object} FactionStatePayload
 * @property {string | null} membership
 * @property {string[]} [guildMemberships]
 * @property {number} [guildJoinCost]
 * @property {FactionCard[]} available
 * @property {FactionCard[]} factions
 * @property {Record<string, number>} [frontTokens]
 * @property {Record<string, number>} [heat]
 */

/**
 * @typedef {object} FactionOptions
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
  head.className = 'location-head faction-head';
  const heading = document.createElement('div');
  heading.className = 'faction-heading';
  const titleArt = document.createElement('img');
  titleArt.className = 'faction-title-art';
  titleArt.src = '/assets/icons/ui/compact/faction_header.png';
  titleArt.alt = '';
  titleArt.title = t('ui.faction.title');
  const headingText = document.createElement('div');
  headingText.className = 'faction-heading-text';
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t('ui.faction.title');
  const subtitle = document.createElement('p');
  subtitle.className = 'location-desc faction-subtitle';
  subtitle.textContent = t('ui.faction.subtitle');
  subtitle.title = t('ui.faction.subtitle');
  headingText.append(title, subtitle);
  heading.append(titleArt, headingText);
  head.append(heading);

  const message = document.createElement('p');
  message.className = 'location-action-message';
  const error = document.createElement('p');
  error.className = 'inline-error';

  const neutral = document.createElement('section');
  neutral.className = 'faction-neutral';
  const neutralTitle = document.createElement('h3');
  neutralTitle.textContent = t('ui.faction.neutral');
  const neutralDesc = document.createElement('p');
  neutralDesc.textContent = t('ui.faction.neutral_desc');
  neutral.append(neutralTitle, neutralDesc);

  const grid = document.createElement('div');
  grid.className = 'faction-grid';

  const shopHint = document.createElement('p');
  shopHint.className = 'faction-shop-hint';
  const shopIcon = spriteIcon(
    ['/assets/icons/ui/compact/office_blueprint.png', '/assets/icons/ui/nav_perks.png'],
    '📜',
    'faction-shop-hint-icon',
  );
  shopHint.title = t('ui.faction.blueprints.hint');
  shopHint.append(shopIcon, document.createTextNode(t('ui.faction.blueprints_in_shop')));

  wrap.append(head, message, error, neutral, grid, shopHint);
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
    // v1.96: running an enlistment chain shows "wants to join" instead of the
    // plain neutral header and locks the other factions' join buttons.
    const candidateFaction = member
      ? null
      : state.factions.find((entry) => entry.candidate) ?? null;
    if (member) {
      neutralTitle.textContent = `${t('ui.faction.member')}: ${
        memberFaction ? t(memberFaction.nameKey) : member
      }`;
      neutralDesc.textContent = t('ui.faction.member_desc');
    } else if (candidateFaction) {
      neutralTitle.textContent = `${t('ui.faction.candidate')}: ${t(candidateFaction.nameKey)}`;
      neutralDesc.textContent = t('ui.faction.candidate_desc');
    } else {
      neutralTitle.textContent = t('ui.faction.neutral');
      neutralDesc.textContent = t('ui.faction.neutral_desc');
    }
    neutralDesc.title = neutralDesc.textContent;
    neutral.classList.toggle('active', Boolean(member || candidateFaction));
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
      card.className = 'faction-card';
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
      ally.title = ally.textContent;
      const base = document.createElement('p');
      base.className = 'location-meta';
      base.textContent = `${t('ui.faction.kind.territorial')} · ${
        faction.baseLocationId ? t(`location.${faction.baseLocationId}.name`) : '—'
      }`;
      base.title = base.textContent;
      const rep = document.createElement('p');
      rep.textContent = t('ui.faction.reputation', { rep: stats?.reputation ?? 0 });
      rep.title = t('ui.faction.reputation_hint');
      const contract = document.createElement('p');
      contract.className = 'faction-contract-line';
      contract.textContent = t('ui.faction.contract', {
        progress: stats?.contract?.progress ?? 0,
        count: stats?.contract?.count ?? 0,
        reward: stats?.contract?.repReward ?? 0,
      });
      contract.title = contract.textContent;
      const tokens = document.createElement('p');
      tokens.className = 'location-meta faction-tokens';
      tokens.textContent = t('ui.faction.tokens', {
        n: state.frontTokens?.[faction.id] ?? 0,
      });
      tokens.title = tokens.textContent;
      const heat = document.createElement('p');
      heat.className = 'location-meta faction-heat';
      heat.textContent = t('ui.faction.heat', { n: state.heat?.[faction.id] ?? 0 });
      heat.title = heat.textContent;
      card.append(icon, name, base, ally, rep, contract, tokens, heat);

      if (member !== faction.id && faction.baseLocationId) {
        const joinHint = document.createElement('p');
        joinHint.className = 'location-meta';
        joinHint.textContent = t('ui.faction.join_at_base', {
          location: t(`location.${faction.baseLocationId}.name`),
        });
        joinHint.title = joinHint.textContent;
        card.append(joinHint);
      }

      if (member === faction.id) {
        const badge = document.createElement('p');
        badge.className = 'faction-card-member';
        badge.textContent = `${t('ui.faction.member')}: ${t(faction.nameKey)}`;
        card.append(badge);
      } else if (stats?.candidate) {
        // v1.96: the enlistment chain is taken; joining happens at the base.
        const badge = document.createElement('p');
        badge.className = 'faction-card-member faction-card-candidate';
        badge.textContent = t('ui.faction.candidate');
        card.append(badge);
      } else if (!member && !candidateFaction) {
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

    // v1.00: interest circles are joinable by any character for a small fee.
    // Membership is independent from the single territorial faction.
    for (const guild of state.factions.filter((entry) => entry.kind === 'guild')) {
      const card = document.createElement('section');
      card.className = 'faction-card faction-guild';
      card.dataset.faction = guild.id;
      const joined = Boolean(
        guild.member || state.guildMemberships?.includes(guild.id),
      );
      if (joined) card.classList.add('active');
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
      if (joined) {
        const badge = document.createElement('p');
        badge.className = 'faction-card-member';
        badge.textContent = t('ui.faction.guild_member');
        card.append(badge);
      } else {
        const cost = document.createElement('p');
        cost.className = 'location-meta faction-guild-cost';
        cost.textContent = t('ui.faction.guild_join_cost', {
          cost: state.guildJoinCost ?? 15,
        });
        cost.title = cost.textContent;
        const join = document.createElement('button');
        join.className = 'btn faction-guild-join';
        join.textContent = t('ui.faction.guild_join');
        join.title = t('ui.faction.guild_join_cost', {
          cost: state.guildJoinCost ?? 15,
        });
        join.addEventListener('click', async () => {
          if (!state) return;
          error.textContent = '';
          const res = await joinFaction(guild.id);
          if (res.status === 200) {
            state = /** @type {FactionStatePayload} */ ({
              ...state,
              guildMemberships:
                res.data.guildMemberships ?? state.guildMemberships ?? [],
              guildJoinCost: res.data.guildJoinCost ?? state.guildJoinCost ?? 15,
              factions: res.data.factions,
            });
            options.onCharacterUpdated?.(res.data.character);
            render();
          } else {
            error.textContent = t(`ui.faction.error.${res.data?.error ?? 'unknown_faction'}`);
          }
        });
        card.append(cost, join);
      }
      grid.append(card);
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
