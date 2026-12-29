# client-quests-screen.test.js — companion

jsdom suite pinning v0.8 the quest log screen and v0.21 comprehension
additions.

- Default filter: the log opens on offers the character can actually take;
  the player can switch to locked offers or the full list.
- Start flow: starting a quest refreshes the log; reward capacity errors
  render as reasons; a chosen option posts the choice.
- Focus/shortcuts: the tracker focuses a quest in the log; the map shortcut
  jumps to the quest target; the target line renders the objective.
- Comprehension (v0.21): localized objective text with counted targets.

Gotchas: `vi.hoisted` API mocks, i18n from disk; filter defaults are a
pinned UX decision.
