# client-nearby-invite.test.js — companion

jsdom suite pinning v1.22 right-click party invite in "Players nearby".

- Right-clicking a real LAN player opens the invite menu and calls
  `onInvitePlayer` with that player.
- AI/NPC rows never open the invite menu.
- The same menu also offers trade.

Gotchas: fs-loaded screen source with mocked API; row-type discrimination
(human LAN player vs AI/NPC) is the load-bearing branch.
