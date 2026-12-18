// @vitest-environment jsdom
// v0.7: animated boss atlases (spec-14, extended by doc 24). The manifest is
// the single source of truth for the 12 boss-tier mobs x 6 clips; the battle
// map picks boss art before the human/static branches and falls back to the
// old mob icon.

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BOSS_CLIP_NAMES,
  BOSS_IDS,
  bossArt,
  bossClip,
  bossClipFromEntry,
  bossFrameUrl,
  bossScale,
} from '../client/js/battle/boss-sprites.js';
import { hexRender } from '../client/js/battle/hex-render.js';
import { detectEffects } from '../client/js/screens/battle-map.js';

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function bossParticipant(overrides = {}) {
  return {
    id: 'mob_1',
    kind: 'mob',
    refId: 'rust_hulk',
    hp: 90,
    hpMax: 90,
    ap: 12,
    apMax: 12,
    hex: { q: 2, r: 1 },
    facing: 0,
    position: 'stand',
    mobLevel: 5,
    mobNameKey: 'mob.rust_hulk.name',
    ...overrides,
  };
}

function mount(participants, seed = 'boss-test') {
  const root = document.createElement('div');
  document.body.append(root);
  const view = hexRender(root, {
    map: { width: 5, height: 3, obstacles: [] },
    participants,
    seed,
  });
  return { root, view };
}

describe('boss sprite manifest', () => {
  it('covers all boss-tier mobs with six clips (death ends one frame early)', () => {
    expect(BOSS_IDS).toEqual([
      'rat_elder',
      'spore_priest',
      'rust_hulk',
      'bandit_leader',
      'spore_titan',
      'bandit_warlord',
      'bandit_overlord',
      'bandit_apex',
      'robot_titan',
      'robot_annihilator',
      'spore_leviathan',
      'spore_god',
      'hive_matriarch',
    ]);
    for (const mobId of BOSS_IDS) {
      expect(bossArt(mobId), mobId).toBeTruthy();
      const rat = mobId === 'rat_elder';
      const expectedFrames = rat ? 5 : 6;
      for (const clipName of BOSS_CLIP_NAMES) {
        const clip = bossClip(mobId, clipName);
        const expected = clipName === 'death' ? expectedFrames - 1 : expectedFrames;
        expect(clip.frames, `${mobId}.${clipName}`).toBe(expected);
        expect(clip.fps).toBeGreaterThan(0);
      }
    }
  });

  it('ships 192x192 frames for every manifest clip', () => {
    for (const mobId of BOSS_IDS) {
      for (const clipName of BOSS_CLIP_NAMES) {
        const frames = bossClip(mobId, clipName).frames;
        for (let index = 0; index < frames; index += 1) {
          const url = bossFrameUrl(mobId, clipName, index);
          const file = path.resolve(url.replace(/^\//, 'client/'));
          expect(fs.existsSync(file), url).toBe(true);
          const png = fs.readFileSync(file);
          expect(png.subarray(1, 4).toString()).toBe('PNG');
          expect(png.readUInt32BE(16)).toBe(192);
          expect(png.readUInt32BE(20)).toBe(192);
        }
      }
    }
  });

  it('returns numbers for known bosses and null for unknown mob ids', () => {
    for (const mobId of BOSS_IDS) {
      expect(typeof bossScale(mobId)).toBe('number');
      expect(bossScale(mobId)).toBeGreaterThan(1);
    }
    expect(bossArt('pipe_rat')).toBeNull();
    expect(bossFrameUrl('pipe_rat', 'idle', 0)).toBeNull();
    expect(bossClip('pipe_rat', 'idle')).toBeNull();
    expect(bossScale('pipe_rat')).toBe(1);
  });

  it('wraps frame indices and matches the on-disk file names', () => {
    expect(bossFrameUrl('rust_hulk', 'attack', 0)).toBe(
      '/assets/bosses/rust_hulk/rust_hulk_attack_1.png',
    );
    expect(bossFrameUrl('rust_hulk', 'attack', 6)).toBe(
      '/assets/bosses/rust_hulk/rust_hulk_attack_1.png',
    );
    expect(bossFrameUrl('bandit_leader', 'death', -1)).toBe(
      '/assets/bosses/bandit_leader/bandit_leader_death_5.png',
    );
    expect(bossFrameUrl('bandit_leader', 'death', 5)).toBe(
      '/assets/bosses/bandit_leader/bandit_leader_death_1.png',
    );
    expect(bossFrameUrl('rat_elder', 'idle', 5)).toBe(
      '/assets/bosses/rat_elder/rat_elder_idle_1.png',
    );
    expect(bossFrameUrl('rat_elder', 'idle', 4)).toBe(
      '/assets/bosses/rat_elder/rat_elder_idle_5.png',
    );
    expect(bossFrameUrl('rat_elder', 'death', 4)).toBe(
      '/assets/bosses/rat_elder/rat_elder_death_1.png',
    );
  });
});

describe('boss clip triggers', () => {
  it('maps log entries to attack, special and phase', () => {
    expect(bossClipFromEntry({ type: 'hit' })).toBe('attack');
    expect(bossClipFromEntry({ type: 'crit' })).toBe('attack');
    expect(bossClipFromEntry({ type: 'miss' })).toBe('attack');
    expect(bossClipFromEntry({ type: 'heal' })).toBe('special');
    expect(bossClipFromEntry({ type: 'info', meta: { abilityId: 'slam' } })).toBe('special');
    expect(bossClipFromEntry({ type: 'system', meta: { phase: 2 } })).toBe('phase');
    expect(bossClipFromEntry({ type: 'info' })).toBeNull();
  });

  it('detects attack, special, phase and death from fresh state', () => {
    const mob = bossParticipant({ id: 'mob_1', refId: 'rust_hulk' });
    const previous = { participants: [mob], log: [] };

    const attack = detectEffects(previous, {
      participants: [{ ...mob, hp: 70 }],
      log: [{ type: 'hit', actor: 'mob_1', round: 1, text: 'hit' }],
    });
    expect(attack.bossClips).toEqual([{ id: 'mob_1', clip: 'attack' }]);

    const special = detectEffects(previous, {
      participants: [mob],
      log: [{ type: 'info', actor: 'mob_1', round: 1, meta: { abilityId: 'slam' } }],
    });
    expect(special.bossClips).toEqual([{ id: 'mob_1', clip: 'special' }]);

    const phase = detectEffects(previous, {
      participants: [{ ...mob, bossPhase: 2 }],
      log: [{ type: 'system', actor: 'mob_1', round: 1, meta: { phase: 2 } }],
    });
    expect(phase.bossClips).toEqual([{ id: 'mob_1', clip: 'phase' }]);

    const death = detectEffects(previous, {
      participants: [{ ...mob, hp: 0 }],
      log: [{ type: 'hit', actor: 'player', round: 1, text: 'hit' }],
    });
    expect(death.bossClips).toEqual([{ id: 'mob_1', clip: 'death' }]);
  });

  it('keeps death ahead of other triggers in the same update', () => {
    const mob = bossParticipant({ id: 'mob_1', refId: 'spore_titan', hp: 100, hpMax: 100 });
    const effects = detectEffects(
      { participants: [mob], log: [] },
      {
        participants: [{ ...mob, hp: 0, bossPhase: 2 }],
        log: [
          { type: 'system', actor: 'mob_1', round: 1, meta: { phase: 2 } },
          { type: 'hit', actor: 'mob_1', round: 1, text: 'hit' },
        ],
      },
    );
    expect(effects.bossClips).toEqual([{ id: 'mob_1', clip: 'death' }]);
  });
});

describe('boss battlefield rendering', () => {
  it('draws bandit_leader as a boss before the human player-sprite branch', () => {
    const { root, view } = mount([
      bossParticipant({ refId: 'bandit_leader', isHuman: true, gender: 'male' }),
    ]);
    const group = root.querySelector('.participant.mob');
    expect(group.classList.contains('mob-bandit_leader')).toBe(true);
    expect(group.querySelector('.boss-sprite')).toBeTruthy();
    expect(group.querySelector('.player-sprite')).toBeNull();
    expect(group.querySelector('.boss-sprite').getAttribute('href')).toBe(
      '/assets/bosses/bandit_leader/bandit_leader_idle_1.png',
    );
    expect(group.querySelector('.boss-fallback')).toBeTruthy();
    view.destroy();
  });

  it('falls back to the static mob icon when a boss frame fails to load', () => {
    const { root, view } = mount([bossParticipant({ refId: 'rat_elder' })]);
    const image = root.querySelector('.boss-sprite');
    const fallback = root.querySelector('.boss-fallback');
    expect(fallback.style.display).toBe('none');
    image.dispatchEvent(new Event('error'));
    expect(image.style.display).toBe('none');
    expect(fallback.style.display).toBe('');
    view.destroy();
  });

  it('keeps the static mob path for unanimated non-boss mobs', () => {
    const { root, view } = mount([
      bossParticipant({ refId: 'stalker_ally', mobNameKey: 'mob.pipe_rat.name' }),
    ]);
    expect(root.querySelector('.boss-sprite')).toBeNull();
    expect(root.querySelector('.participant-label')).toBeTruthy();
    expect(root.querySelector('.mob-icon')).toBeTruthy();
    view.destroy();
  });

  it('applies golden and elite classes to the boss group', () => {
    const golden = mount([bossParticipant({ isGolden: true })]);
    expect(golden.root.querySelector('.participant.mob').classList.contains('boss-golden')).toBe(true);
    golden.view.destroy();

    const elite = mount([bossParticipant({ isElite: true, hp: 80 })]);
    expect(elite.root.querySelector('.participant.mob').classList.contains('boss-elite')).toBe(true);
    elite.view.destroy();
  });

  it('mirrors west-facing boss frames', () => {
    const { root, view } = mount([bossParticipant({ facing: 3 })]);
    const image = root.querySelector('.boss-sprite');
    expect(image.getAttribute('transform')).toBe('scale(-1,1)');
    view.destroy();
  });

  it('plays death once and holds the last frame', () => {
    vi.useFakeTimers();
    const { root, view } = mount([bossParticipant()]);
    view.playBossClip('mob_1', 'death');
    const image = root.querySelector('.boss-sprite');
    expect(image.getAttribute('href')).toBe('/assets/bosses/rust_hulk/rust_hulk_death_1.png');
    vi.advanceTimersByTime(2000);
    expect(image.getAttribute('href')).toBe('/assets/bosses/rust_hulk/rust_hulk_death_5.png');
    vi.advanceTimersByTime(2000);
    expect(image.getAttribute('href')).toBe('/assets/bosses/rust_hulk/rust_hulk_death_5.png');
    view.destroy();
  });

  it('walks on a fresh route and returns to idle', () => {
    vi.useFakeTimers();
    const path = [{ q: 2, r: 1 }, { q: 1, r: 1 }];
    const base = bossParticipant({ moveSeq: 1, movePath: path });
    const { root, view } = mount([base]);
    view.update({
      participants: [{ ...base, hex: { q: 1, r: 1 }, moveSeq: 2, movePath: path }],
    });
    const image = root.querySelector('.boss-sprite');
    expect(image.getAttribute('href')).toBe('/assets/bosses/rust_hulk/rust_hulk_walk_1.png');
    vi.advanceTimersByTime(2000);
    expect(image.getAttribute('href')).toBe('/assets/bosses/rust_hulk/rust_hulk_idle_1.png');
    view.destroy();
  });

  it('keeps the death frame on the map after the boss reaches 0 HP', () => {
    vi.useFakeTimers();
    const mob = bossParticipant({ id: 'mob_1', refId: 'spore_priest' });
    const { root, view } = mount([mob]);
    view.update({ participants: [{ ...mob, hp: 0 }] });
    expect(root.querySelector('.participant.mob')).toBeTruthy();
    expect(root.querySelector('.boss-sprite').getAttribute('href')).toBe(
      '/assets/bosses/spore_priest/spore_priest_death_1.png',
    );
    view.destroy();
  });
});
