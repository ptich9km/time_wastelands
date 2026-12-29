# server/api/chat.ts

## Purpose
Player chat (v1.90, EVE-like local and faction channels). Sending goes over
REST (auth hook + rate limits apply); delivery is the `/ws/player` push channel.
AI-bot lines never hit this route.

## Exports
- `chatRoutes(app: FastifyInstance)` — `GET /api/chat` (history by channel,
  default limit 50), `POST /api/chat` (`{ channel, body }`).
- `CHAT_MAX_LENGTH = 200`.

## Behavior
- Channels: `local` (scoped by locationId) and `faction` (scoped by factionId,
  requires membership). Rows are stored via `chat-repo.addChatMessage` and then
  fanned out with `fanoutChat`, which returns the listener count.

## Gotchas
- `faction` channel without a faction is 400 `not_member`; empty or oversized
  bodies are rejected before any DB write.
