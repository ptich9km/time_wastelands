# faction.js

Faction screen: join one of the four territorial factions or stay neutral; membership gates quest chains. Blueprint purchases live in the unified shop (Faction department), not here. Also renders interest circles/guilds (joinable by any character for a fee, independent of the single territorial membership).

- `renderFaction(root, options)` — options: `onCharacterUpdated(character)`. Loads `getFactionState()` then renders. State payload: `membership`, `guildMemberships`, `guildJoinCost`, `available` + `factions` cards, `frontTokens`, `heat`.

Cards show name, ally, base location (`location.<id>.name` key), reputation, contract progress (`{progress, count, repReward}`), front tokens, heat. Join button only when fully neutral; a faction whose enlistment chain is taken shows a `ui.faction.candidate` badge (v1.96) and the header reads "wants to join" — the other factions' join buttons are hidden. Member card gets a badge; leaving requires two-click confirm and calls `leaveFaction()`. Both actions patch local `state` from the response and re-render (no refetch). Join errors map to `ui.faction.error.<code>`.

Gotchas:
- Data is split across two arrays: `available` (static catalog) and `factions` (per-character stats incl. guild entries, `kind === 'guild'`) — they are merged by id at render time.
- Guild join cost defaults to 15 when the payload omits it.
- Membership also lives on the character object — always forward `res.data.character` to `onCharacterUpdated`.
