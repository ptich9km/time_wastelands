// @vitest-environment jsdom
// v0.91: city action icons cut from the Qwen atlases and hover playback.

import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  CITY_ICON_KEYS,
  bindCityIconHover,
  cityIconFrameUrl,
  cityIconUrl,
  resolveCityIconKey,
} from '../client/js/city-icons.js';

function makeButton(key = 'arena') {
  const button = document.createElement('button');
  button.className = 'btn btn-secondary scene-command-btn';
  const img = document.createElement('img');
  img.className = 'ui-icon city-action-icon';
  img.src = cityIconUrl(key);
  button.append(img);
  document.body.append(button);
  return { button, img };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('v0.91 city action icons', () => {
  it('resolves the 16 atlas keys and legacy service aliases', () => {
    expect(CITY_ICON_KEYS).toHaveLength(16);
    expect(resolveCityIconKey('service_shop')).toBe('shop');
    expect(resolveCityIconKey('service_dungeon')).toBe('dungeon');
    expect(resolveCityIconKey('action_travel')).toBe('teleport');
    expect(resolveCityIconKey('battle_aim')).toBeNull();
    expect(cityIconUrl('city_robot')).toBe('/assets/icons/ui/city/city_robot.png');
    expect(cityIconFrameUrl('city_robot', 3)).toBe(
      '/assets/icons/ui/city/city_robot_3.png',
    );
  });

  it('plays the four hover frames once and returns to the static icon', () => {
    vi.useFakeTimers();
    const { button, img } = makeButton('arena');
    bindCityIconHover(button, 'arena');

    button.dispatchEvent(new MouseEvent('mouseenter'));
    expect(img.getAttribute('src')).toBe(cityIconFrameUrl('arena', 0));
    vi.advanceTimersByTime(110);
    expect(img.getAttribute('src')).toBe(cityIconFrameUrl('arena', 1));
    vi.advanceTimersByTime(110);
    expect(img.getAttribute('src')).toBe(cityIconFrameUrl('arena', 2));
    vi.advanceTimersByTime(110);
    expect(img.getAttribute('src')).toBe(cityIconFrameUrl('arena', 3));
    vi.advanceTimersByTime(110);
    expect(img.getAttribute('src')).toBe(cityIconUrl('arena'));
  });

  it('stops and resets the hover animation on leave', () => {
    vi.useFakeTimers();
    const { button, img } = makeButton('shop');
    bindCityIconHover(button, 'shop');
    button.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(110);
    expect(img.getAttribute('src')).toBe(cityIconFrameUrl('shop', 1));
    button.dispatchEvent(new MouseEvent('mouseleave'));
    expect(img.getAttribute('src')).toBe(cityIconUrl('shop'));
    vi.advanceTimersByTime(440);
    expect(img.getAttribute('src')).toBe(cityIconUrl('shop'));
  });

  it('does not animate disabled buttons or when reduced motion is requested', () => {
    vi.useFakeTimers();
    const { button, img } = makeButton('bank');
    button.disabled = true;
    bindCityIconHover(button, 'bank');
    button.dispatchEvent(new MouseEvent('mouseenter'));
    expect(img.getAttribute('src')).toBe(cityIconUrl('bank'));

    const second = makeButton('bank');
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    bindCityIconHover(second.button, 'bank');
    second.button.dispatchEvent(new MouseEvent('mouseenter'));
    expect(second.img.getAttribute('src')).toBe(cityIconUrl('bank'));
  });
});
