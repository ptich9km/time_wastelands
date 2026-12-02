// v0.6-LANb: the AI game master is a deterministic selector over data/gm-events.json.
// These tests pin the context filters and the no-repeat cooldown without touching
// the lobby socket.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { pickGmEvent } from '../server/game/gm/director';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const events = gameData.gmEvents!;

const first = () => 0;

describe('v0.6-LANb: AI game master event list', () => {
  it('loads a non-empty curated list', () => {
    expect(events.events.length).toBeGreaterThanOrEqual(8);
    expect(new Set(events.events.map((entry) => entry.id)).size).toBe(events.events.length);
  });

  it('respects location type and danger filters', () => {
    const event = pickGmEvent(
      events,
      {
        partySize: 1,
        locationType: 'city',
        dangerLevel: 0,
        recentEventIds: [],
      },
      first,
    );
    expect(event?.id).toBe('quiet_wind');
    expect(event?.locationTypes.length === 0 || event?.locationTypes.includes('city')).toBe(true);
  });

  it('picks a party-size event only for a large party', () => {
    const small = pickGmEvent(
      events,
      {
        partySize: 2,
        locationType: 'waste',
        dangerLevel: 40,
        recentEventIds: [],
      },
      () => 0.999,
    );
    expect(small?.id).not.toBe('night_raid');

    const large = pickGmEvent(
      events,
      {
        partySize: 4,
        locationType: 'waste',
        dangerLevel: 40,
        recentEventIds: [],
      },
      () => 0.999,
    );
    expect(large).toBeTruthy();
    if (large) expect(large.minPartySize).toBeLessThanOrEqual(4);
  });

  it('does not repeat an event inside its cooldown window', () => {
    const event = pickGmEvent(
      events,
      {
        partySize: 3,
        locationType: 'waste',
        dangerLevel: 40,
        recentEventIds: ['quiet_wind', 'ash_storm'],
      },
      first,
    );
    expect(event?.id).not.toBe('quiet_wind');
    expect(event?.id).not.toBe('ash_storm');
  });

  it('selects battle-aware events only for an active fight', () => {
    const only = (id: string) => ({
      version: 'test',
      events: events.events.filter((entry) => entry.id === id),
    });
    const inBattle = pickGmEvent(
      only('battle_lull'),
      {
        partySize: 2,
        locationType: 'waste',
        dangerLevel: 40,
        recentEventIds: [],
        inBattle: true,
        battleMode: 'coop',
        battleRound: 2,
      },
      first,
    );
    expect(inBattle?.id).toBe('battle_lull');
    expect(
      pickGmEvent(
        only('battle_lull'),
        {
          partySize: 2,
          locationType: 'waste',
          dangerLevel: 40,
          recentEventIds: [],
          inBattle: false,
        },
        first,
      ),
    ).toBeNull();

    const pvp = pickGmEvent(
      only('duel_pressure'),
      {
        partySize: 2,
        locationType: 'waste',
        dangerLevel: 40,
        recentEventIds: [],
        inBattle: true,
        battleMode: 'pvp',
        battleRound: 3,
      },
      first,
    );
    expect(pvp?.id).toBe('duel_pressure');
    expect(
      pickGmEvent(
        only('duel_pressure'),
        {
          partySize: 2,
          locationType: 'waste',
          dangerLevel: 40,
          recentEventIds: [],
          inBattle: true,
          battleMode: 'coop',
          battleRound: 3,
        },
        first,
      ),
    ).toBeNull();
  });

  it('falls back to a party-compatible event when the location filter rejects everything', () => {
    const event = pickGmEvent(
      events,
      {
        partySize: 1,
        locationType: 'city',
        dangerLevel: 0,
        recentEventIds: events.events.map((entry) => entry.id),
      },
      first,
    );
    expect(event).not.toBeNull();
    expect(event!.minPartySize).toBeLessThanOrEqual(1);
  });
});
