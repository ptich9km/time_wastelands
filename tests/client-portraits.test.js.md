# client-portraits.test.js — companion

Node-only suite pinning three-way agreement on character portraits: the
client picker, the server validator and the cut sprites.

- The same eight portrait ids exist on client and server.
- A 128x128 sprite ships on disk for every id.
- Both dictionaries (male/female) name all portraits.

Gotchas: fs assertions plus importing both sides' id lists; adding a portrait
requires updating client ids, server validator, sprites and names together.
