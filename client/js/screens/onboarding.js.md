# onboarding.js

First-steps guidance for a freshly created character. The prologue quest `wake_up` (talk to Koval in Zarya) gates the hints: until it is turned in, the Location nav button and Koval on the city scene are highlighted.

- `wakeUpTurnedIn(questsData)` — true when `questsData.completed` contains `wake_up` with `status === 'turned_in'`.
- `shouldShowStartOnboarding(character, questsData)` — level 1 and `!wakeUpTurnedIn`.
- `buildOnboardingCallout(id)` — creates a hidden `.onboarding-callout` skeleton (title + steps container) for a screen to fill and unhide.
- `highlightLocationNav(active)` / `clearOnboardingNav()` — toggle/clear the `onboarding-target` class on `#game-nav` buttons.

Pure helpers, no API or i18n of its own (screens supply text). Gotchas:
- Gating relies on the literal quest id `wake_up` and status string `turned_in` — renaming either on the server breaks onboarding silently.
- `shouldShowStartOnboarding` treats any character above level 1 as done, regardless of quest data.
