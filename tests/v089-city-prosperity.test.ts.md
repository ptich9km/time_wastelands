Pins home city, contribution and prosperity dynamics.

- A character settles in a city through the API with location validation; resource sales count toward contribution with a home bonus and history; the strategic emulation is the prosperity baseline; quests and contracts add contribution.
- Crime: a won city patrol battle lowers crime and raises contribution; killing patrols or capturing a mine hurts controller cities; buying out city supplies drops prosperity and crime rises once per day.
- Prosperity-gated stock scales basic resources; the mayor report sends once per city per game day; crime defense records directly for units above the city baseline.

Fixtures: port-0 Fastify, :memory: DB, strategy + shop state helpers, fake timers for daily windows, fs-loaded data/i18n.
