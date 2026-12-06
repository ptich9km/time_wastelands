// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { installThemedTooltips } from '../client/js/tooltip.js';

describe('themed tooltips', () => {
  it('replaces a native title with the dark game tooltip and restores it', async () => {
    document.body.replaceChildren();
    delete document.body.dataset.themedTooltips;
    installThemedTooltips();
    const button = document.createElement('button');
    button.title = 'Подсказка';
    document.body.append(button);

    button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(button.hasAttribute('title')).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 180));
    const tooltip = document.querySelector('.game-tooltip');
    expect(tooltip?.textContent).toBe('Подсказка');
    expect(tooltip?.classList.contains('visible')).toBe(true);

    button.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    expect(button.getAttribute('title')).toBe('Подсказка');
    expect(tooltip?.classList.contains('visible')).toBe(false);
  });
});
