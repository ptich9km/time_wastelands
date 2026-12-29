# chat-fanout.ts

Chat delivery (v1.90): resolves a channel scope to connected characters and pushes over /ws/player. Persistence lives in chat-repo; this module only decides who hears a line now.

## Exports
- `ChatFanoutMessage` — channel (local/faction), location/faction scope, sender id/name/nameKey, body or bot template (+params, optional clickable player link).
- `chatRecipients(db, message)` — local: same-location character ids; faction: same-faction ids; filtered to connected WS clients, sender excluded.
- `fanoutChat(db, message)` — pushes `{ type: 'chat' }` to each recipient; returns count.

## Gotchas
- Used by both human chat persistence paths and bot chatter (bot lines carry `fromNameKey` + template instead of a body).
