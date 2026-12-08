// v0.5: join one of the four factions or stay neutral. Membership gates the
// faction quest chains and is shown next to the reputation counters.

import { getFactionState, joinFaction, leaveFaction } from '../api.js';
import { t } from '../i18n.js';
import { spriteIcon } from '../icons.js';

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

  wrap.append(head, subtitle, message, error, neutral, grid);
  root.replaceChildren(wrap);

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
          state = {
            ...state,
            membership: res.data.membership,
            factions: res.data.factions,
          };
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
      card.append(icon, name, base, ally, rep, contract);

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
            state = { ...state, membership: res.data.membership, factions: res.data.factions };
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
