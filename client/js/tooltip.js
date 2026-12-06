// v0.21: replace the browser's white native title tooltips with the game's
// dark parchment style. Elements keep their `title` for accessibility until the
// pointer actually rests on them; the attribute is restored on leave.

let tooltip = null;
let active = null;
let storedTitle = '';
let timer = null;

function ensureTooltip() {
  if (tooltip) return tooltip;
  tooltip = document.createElement('div');
  tooltip.className = 'game-tooltip';
  document.body.append(tooltip);
  return tooltip;
}

function hide() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (active && storedTitle) {
    active.setAttribute('title', storedTitle);
  }
  active = null;
  storedTitle = '';
  tooltip?.classList.remove('visible');
}

function show(target) {
  const node = ensureTooltip();
  node.textContent = storedTitle;
  node.classList.add('visible');
  const rect = target.getBoundingClientRect();
  const width = node.offsetWidth || 220;
  const height = node.offsetHeight || 70;
  let left = rect.left;
  let top = rect.bottom + 8;
  if (top + height > window.innerHeight - 8) top = rect.top - height - 8;
  left = Math.min(Math.max(8, left), window.innerWidth - width - 8);
  top = Math.max(8, top);
  node.style.left = `${left}px`;
  node.style.top = `${top}px`;
}

export function installThemedTooltips() {
  if (document.body.dataset.themedTooltips === '1') return;
  document.body.dataset.themedTooltips = '1';

  document.addEventListener('mouseover', (event) => {
    const target = event.target instanceof Element
      ? event.target.closest('[title]')
      : null;
    if (!target || target === active) return;
    const text = target.getAttribute('title');
    if (!text) return;
    if (active) hide();
    active = target;
    storedTitle = text;
    target.removeAttribute('title');
    timer = setTimeout(() => {
      timer = null;
      if (active === target) show(target);
    }, 140);
  });

  document.addEventListener('mouseout', (event) => {
    if (!active) return;
    if (
      event.relatedTarget instanceof Node &&
      active.contains(event.relatedTarget)
    ) {
      return;
    }
    hide();
  });

  document.addEventListener('scroll', hide, true);
}
