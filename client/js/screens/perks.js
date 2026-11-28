// v0.2-B1b: perk tree screen — three branches, take buttons, point balance.
// Data comes from GET /api/perks; taking a perk re-renders from the POST reply.

import { getPerks, takePerk } from '../api.js';
import { t } from '../i18n.js';

const BRANCHES = ['combat', 'survival', 'social'];
const BRANCH_ICONS = { combat: '⚔️', survival: '🛡️', social: '💬' };
const STAT_KEYS = ['str', 'agi', 'int', 'end', 'per', 'intel'];
const KNOWN_ERRORS = ['no_points', 'taken', 'requirements', 'not_found'];

function statusOf(perk) {
  if (perk.isTaken) return 'taken';
  return perk.canTake ? 'available' : 'locked';
}

// The server sends the first blocking reason; level needs the required level.
function reasonText(perk) {
  if (!perk.reason) return '';
  if (perk.reason === 'level') {
    return t('ui.perk.reason.level', { level: perk.requirements?.level ?? '?' });
  }
  return t(`ui.perk.reason.${perk.reason}`);
}

function requirementParts(perk, nameById) {
  const req = perk.requirements;
  const parts = [];
  if (!req) return parts;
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

function buildCard(perk, nameById, onTake) {
  const status = statusOf(perk);
  const reason = reasonText(perk);

  const card = document.createElement('div');
  card.className = `perk-card ${status}`;

  const head = document.createElement('div');
  head.className = 'perk-card-head';
  const icon = document.createElement('span');
  icon.className = 'perk-branch-icon';
  icon.textContent = BRANCH_ICONS[perk.branch] ?? '•';
  const name = document.createElement('span');
  name.className = 'perk-name';
  name.textContent = t(perk.nameKey);
  const tier = document.createElement('span');
  tier.className = 'perk-tier';
  tier.textContent = t('ui.perks.tier', { tier: perk.tier });
  head.append(icon, name, tier);

  const desc = document.createElement('p');
  desc.className = 'perk-desc';
  desc.textContent = t(perk.descriptionKey);

  const requirements = document.createElement('div');
  requirements.className = 'perk-requirements';
  requirements.textContent = `${t('ui.perks.requirements')} ${requirementParts(perk, nameById).join(' · ')}`;

  const foot = document.createElement('div');
  foot.className = 'perk-foot';
  const statusEl = document.createElement('span');
  statusEl.className = `perk-status ${status}`;
  statusEl.textContent = t(`ui.perks.status.${status}`);

  const takeBtn = document.createElement('button');
  takeBtn.className = 'btn perk-take';
  takeBtn.textContent = t('ui.perks.button.take');
  takeBtn.disabled = !perk.canTake;
  if (!perk.canTake) takeBtn.title = reason;
  takeBtn.addEventListener('click', () => onTake(perk.perkId));
  foot.append(statusEl, takeBtn);

  card.append(head, desc, requirements);

  if (status === 'locked' && reason) {
    const reasonEl = document.createElement('p');
    reasonEl.className = 'perk-reason';
    reasonEl.textContent = reason;
    card.append(reasonEl);
    card.title = reason;
  }

  card.append(foot);
  return card;
}

// options: { onBack(), onCharacter(), onCharacterUpdated(character) }
export function renderPerks(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'perks-screen';

  const header = document.createElement('div');
  header.className = 'perks-header';
  const title = document.createElement('h2');
  title.className = 'perks-title';
  title.textContent = t('ui.perks.title');
  const points = document.createElement('p');
  points.className = 'perks-points';
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.perks.button.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  const charBtn = document.createElement('button');
  charBtn.className = 'btn btn-secondary';
  charBtn.textContent = t('ui.location.button.character');
  charBtn.addEventListener('click', () => (options.onCharacter ?? options.onBack)?.());
  buttons.append(backBtn, charBtn);
  header.append(title, points, buttons);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error perks-error';

  const branches = document.createElement('div');
  branches.className = 'perks-branches';

  wrap.append(header, errorEl, branches);
  root.replaceChildren(wrap);
  points.textContent = t('ui.character.perk_points', { n: 0 });

  // Local view state: kept in sync from GET /api/perks and POST /api/perks/take.
  let state = null;

  function renderBranches() {
    branches.replaceChildren();
    if (!state) return;
    const nameById = new Map(state.available.map((perk) => [perk.perkId, perk.nameKey]));

    for (const branch of BRANCHES) {
      const perks = state.available
        .filter((perk) => perk.branch === branch)
        .sort((a, b) => a.tier - b.tier || a.nameKey.localeCompare(b.nameKey));

      const section = document.createElement('section');
      section.className = 'perk-branch';
      const branchTitle = document.createElement('h3');
      branchTitle.className = 'perk-branch-title';
      const branchIcon = document.createElement('span');
      branchIcon.className = 'perk-branch-icon';
      branchIcon.textContent = BRANCH_ICONS[branch];
      branchTitle.append(branchIcon, document.createTextNode(t(`ui.perk.branch.${branch}`)));

      const list = document.createElement('div');
      list.className = 'perk-list';
      for (const perk of perks) {
        list.append(buildCard(perk, nameById, take));
      }

      section.append(branchTitle, list);
      branches.append(section);
    }
  }

  function renderPoints() {
    points.textContent = t('ui.character.perk_points', { n: state?.perkPoints ?? 0 });
  }

  async function take(perkId) {
    errorEl.textContent = '';
    const res = await takePerk(perkId);
    if (res.status === 200) {
      state = {
        available: res.data.perks,
        takenIds: res.data.takenIds,
        perkPoints: res.data.perkPoints,
      };
      options.onCharacterUpdated?.(res.data.character);
      renderPoints();
      renderBranches();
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
    renderBranches();
  })();
}
