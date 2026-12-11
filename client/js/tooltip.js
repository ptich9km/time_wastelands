// v0.21/v0.37: one shared tooltip for native titles, stat rows and inventory
// cards. The old per-list tooltips could leave a stale card behind when the
// pointer moved quickly between items; now every binder schedules and hides the
// same node with the same active target.

/**
 * @typedef {{ text?: string, html?: string, placement?: 'left' | 'right' }} TooltipContent
 */

/** @type {HTMLDivElement | null} */
let tooltip = null;
/** @type {Element | null} */
let activeTarget = null;
/** @type {TooltipContent | null} */
let activeContent = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let timer = null;
/** @type {Element | null} */
let titleTarget = null;
let storedTitle = '';

/** @returns {HTMLDivElement} */
function ensureTooltip() {
  if (tooltip) return tooltip;
  tooltip = document.createElement('div');
  // Keep `.game-tooltip` for the existing tests/selectors and add the rich
  // `.char-stat-tooltip` styles used by item cards.
  tooltip.className = 'game-tooltip char-stat-tooltip';
  document.body.append(tooltip);
  return tooltip;
}

function restoreTitle() {
  if (titleTarget && storedTitle) {
    titleTarget.setAttribute('title', storedTitle);
  }
  titleTarget = null;
  storedTitle = '';
}

/** @param {Element | null} [target] */
export function hideGameTooltip(target = null) {
  // A fast A→B move can deliver B's mouseover before A's mouseout. The late
  // mouseout must not clear the new target.
  if (target && activeTarget && target !== activeTarget) return;
  if (timer) clearTimeout(timer);
  timer = null;
  restoreTitle();
  activeTarget = null;
  activeContent = null;
  tooltip?.classList.remove('visible');
}

/** @param {Element} target */
function show(target) {
  const content = activeContent;
  if (!content) return;
  const node = ensureTooltip();
  if (content.html) node.innerHTML = content.html;
  else node.textContent = content.text ?? '';
  node.classList.add('visible');
  const rect = target.getBoundingClientRect();
  const width = node.offsetWidth || 260;
  const height = node.offsetHeight || 80;
  let left;
  let top;
  if (content.placement === 'right') {
    left = rect.right + 12;
    if (left + width > window.innerWidth - 8) left = rect.left - width - 12;
    top = Math.max(8, Math.min(rect.top, window.innerHeight - height - 8));
  } else {
    left = rect.left - width - 10;
    if (left < 8) left = rect.right + 12;
    top = rect.top + height > window.innerHeight - 8
      ? Math.max(8, window.innerHeight - height - 8)
      : rect.top;
  }
  node.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
  node.style.top = `${Math.max(8, top)}px`;
}

/**
 * Show the shared tooltip after a short delay. `content` is
 * `{ text?, html?, placement?: 'left' | 'right' }`.
 */
/**
 * @param {Element} target
 * @param {TooltipContent} content
 * @param {number} [delay]
 */
export function scheduleGameTooltip(target, content, delay = 140) {
  if (!target || !content) return;
  if (target === activeTarget) return;
  hideGameTooltip();
  activeTarget = target;
  activeContent = content;
  if (content.text !== undefined && target.hasAttribute('title')) {
    titleTarget = target;
    storedTitle = target.getAttribute('title') ?? '';
    target.removeAttribute('title');
  }
  timer = setTimeout(() => {
    timer = null;
    if (activeTarget === target) show(target);
  }, delay);
}

/**
 * @param {MouseEvent} event
 * @returns {Element | null}
 */
function tooltipTargetFor(event) {
  return event.target instanceof Element
    ? event.target.closest(
        '[title], [data-tooltip], [data-tooltip-html], .inv-item[data-item-tooltip]',
      )
    : null;
}

export function installThemedTooltips() {
  if (document.body.dataset.themedTooltips === '1') return;
  document.body.dataset.themedTooltips = '1';

  document.addEventListener('mouseover', (event) => {
    const target = event.target instanceof Element
      ? event.target.closest('[title]')
      : null;
    if (!target || target === activeTarget) return;
    const text = target.getAttribute('title');
    if (!text) return;
    scheduleGameTooltip(target, { text }, 140);
  });

  document.addEventListener('mouseout', (event) => {
    if (!activeTarget) return;
    if (
      event.relatedTarget instanceof Node &&
      activeTarget.contains(event.relatedTarget)
    ) {
      return;
    }
    hideGameTooltip(activeTarget);
  });

  // Safety net: if the pointer is over no tooltip target at all, drop any
  // visible card. This is what prevents a fast diagonal sweep from leaving a
  // tooltip open forever after the browser skips a mouseout pair.
  document.addEventListener(
    'mousemove',
    (event) => {
      if (!activeTarget) return;
      if (
        event.target === activeTarget ||
        (event.target instanceof Node && activeTarget.contains(event.target))
      ) {
        return;
      }
      if (!tooltipTargetFor(event)) hideGameTooltip();
    },
    { passive: true },
  );

  document.addEventListener('scroll', () => hideGameTooltip(), true);
  document.addEventListener('click', () => hideGameTooltip(), true);
  document.addEventListener('mouseleave', () => hideGameTooltip(), true);
}
