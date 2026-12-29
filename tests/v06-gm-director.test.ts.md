Pins the AI game-master event picker as pure selection logic.

- The curated event list is non-empty; location type and danger filters are respected.
- A party-size event is picked only for a large party; battle-aware events only during an active fight; an event does not repeat inside its cooldown window.
- When the location filter rejects everything, a party-compatible fallback is chosen.

Fixtures: fs-loaded gm_events data via its schema; deterministic picker input; no DB or server.
