# travel-encounter.js

Modal overlay for a faction patrol met on the road during travel. Spawned by the map screen's travel flow.

- `showTravelEncounter(encounter, options)` — builds `.encounter-overlay` on `document.body`. `encounter`: `{ nameKey, factionId, icon, factionNameKey, lineKey, npcId }`; options: `onPass()` and `onAttack(battleId)`.

Flow: panel shows the NPC name + faction icon button + a greeting line and a Pass button. Clicking the faction icon (not the name) reveals the attack confirmation (`btn-danger`), hiding the hint and Pass; Cancel restores it. Attack calls `attackFactionNpc(npcId, getLang())`; on 201 with `battleId` closes and hands off, otherwise re-enables buttons and shows `ui.encounter.attack_error`.

Gotchas:
- Attack intentionally has no error-code mapping — any failure is a generic message; retry is allowed (buttons re-enabled).
- The overlay is appended to `body` and removed on close; it does not route, so the underlying screen must survive under it.
- The current language is passed explicitly (`getLang()`) because the NPC greeting is server-composed.
