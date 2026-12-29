Pins the start-game launcher script itself.

- start-game.sh parses under bash, has LF line endings, and re-execs under sh when needed.

Gotcha: pure fs/spawn checks on the launcher file - no DB, no server.
