# client-profession-icons.test.js — companion

Node-only suite pinning v0.29 profession icons: every profession has real
32x32 PNG art, no emoji-only rows.

- A PNG ships on disk for every profession.
- An emoji fallback is still defined for every profession.
- The last three professions (thread/rope placeholders) point at the cut
  textile icons from art_extraction/30.

Gotchas: fs checks against `client/assets/`; manifest
(`PROFESSION_ICONS`, `PROFESSION_ICON_IMAGES`) must stay complete when
professions are added.
