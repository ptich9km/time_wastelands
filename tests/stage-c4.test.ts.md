Pins mobs.json content additions and spawn-table integrity.

- 30 mobs with unique ids; 10 new level 4-8 mobs with integer stats >= 1, known AI profiles, valid attack (min/max/range/pen) and elite configs only on elite_candidate tags.
- The 14 pre-existing mobs are byte-stable (id, level, hp, attack).
- Spawn tables: all mob ids exist, new mobs placed in fitting locations, existing rows untouched, no duplicate ids, spawnLevelRange respected; i18n parity.
- Every mob still pays army_tag (stage-8 invariant).

Fixtures: pure data/fs suite via loader + crossValidate.
