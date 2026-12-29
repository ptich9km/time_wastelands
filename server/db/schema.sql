-- Stage 1: service table meta.
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- v0.4 accounts: a login owns up to 6 characters. One account can exist without
-- characters; the game APIs stay inert until a character is selected.
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT NULL,
  banned INTEGER NOT NULL DEFAULT 0,
  -- v1.x: parental control is an account-wide setting, shared by all characters.
  parental_control INTEGER NOT NULL DEFAULT 0 CHECK (parental_control IN (0, 1)),
  difficulty_level TEXT NULL,
  -- v1.74: PIN protecting the parental-control settings; the parent sets it
  -- when enabling the gate, children cannot change settings without it.
  pc_pin_hash TEXT NULL,
  pc_pin_salt TEXT NULL
);

-- v0.4: one row per logged-in browser. `character_id` is the selected character;
-- NULL means the account is on the character-select screen.
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  character_id INTEGER NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account_id);

-- Stage 2: character (v0.4: up to 6 per account, id is an autoincrement row).
-- IMPORTANT: "end" is a potentially reserved word, ALWAYS in double quotes.
CREATE TABLE IF NOT EXISTS characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 20),
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  str INTEGER NOT NULL DEFAULT 3,
  agi INTEGER NOT NULL DEFAULT 3,
  int INTEGER NOT NULL DEFAULT 3,
  "end" INTEGER NOT NULL DEFAULT 3,
  per INTEGER NOT NULL DEFAULT 0,
  intel INTEGER NOT NULL DEFAULT 0,
  hp_current INTEGER NOT NULL,
  hp_max INTEGER NOT NULL,
  ap_max INTEGER NOT NULL,
  money INTEGER NOT NULL DEFAULT 50,
  location_id TEXT NOT NULL,
  -- v0.5: chosen faction id; NULL = neutral.
  faction_id TEXT NULL,
  -- v0.4: chosen at creation; cosmetic only (no mechanics read it).
  gender TEXT NOT NULL DEFAULT 'male' CHECK (gender IN ('male', 'female')),
  -- v0.4 portraits: cosmetic sprite id from the 8-panel atlas in import/.
  portrait TEXT NOT NULL DEFAULT 'male_wanderer' CHECK (portrait IN (
    'female_scavenger', 'female_medic', 'female_raider', 'female_spore',
    'male_miner', 'male_bandit', 'male_trader', 'male_wanderer'
  )),
  -- Stage 9: accumulated perk points (spent on perks in v0.2).
  perk_points INTEGER NOT NULL DEFAULT 0,
  -- v0.8: free stat points from level-ups, spent via POST /api/character/stats.
  stat_points INTEGER NOT NULL DEFAULT 0,
  -- v0.2-B2a: chosen profession; NULL = not chosen yet.
  profession TEXT NULL,
  -- v0.5-fix: psi energy persists between battles and is spent by abilities.
  psi_current INTEGER NOT NULL DEFAULT 0,
  -- v0.6: psi quest completion unlocks the psi perk tab and abilities.
  psi_awakened INTEGER NOT NULL DEFAULT 0 CHECK (psi_awakened IN (0, 1)),
  -- Stage 06b-fix: last out-of-battle rest timestamp (ISO string).
  last_rest_at TEXT NULL,
  -- v0.10: last online out-of-battle regeneration tick (ISO string).
  last_regen_at TEXT NULL,
  -- v0.72: ISO timestamp until which the character is marked as a murderer.
  outlaw_until TEXT NULL,
  -- v1.x: legacy per-character copy of the account-wide parental control
  -- setting (kept for old saves and tests; accounts own the active setting).
  parental_control INTEGER NOT NULL DEFAULT 0 CHECK (parental_control IN (0, 1)),
  difficulty_level TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (str >= 1 AND str <= 50),
  CHECK (agi >= 1 AND agi <= 50),
  CHECK (int >= 1 AND int <= 50),
  CHECK ("end" >= 1 AND "end" <= 50),
  CHECK (per >= 0 AND per <= 50),
  CHECK (intel >= 0 AND intel <= 50),
  CHECK (hp_current >= 0 AND hp_current <= hp_max),
  CHECK (ap_max >= 15),
  CHECK (money >= 0)
);

-- v0.4: optional custom player portrait (128x128 PNG, stored as a BLOB).
CREATE TABLE IF NOT EXISTS character_portraits (
  character_id INTEGER PRIMARY KEY,
  image BLOB NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- Stage 3: world state per location (fog of war, future mob respawns).
-- Rows are created lazily: on first visit, or for neighbors of a visited
-- location (last_visited_at IS NULL = revealed but never visited).
CREATE TABLE IF NOT EXISTS world_state (
  location_id TEXT PRIMARY KEY,
  respawn_at TEXT NOT NULL,            -- ISO datetime when mobs respawn here
  last_visited_at TEXT,                -- NULL = never visited (fog of war)
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- v0.11: blockade intel is world-wide, not per character. Once any character
-- sees a blockaded location the roster becomes known; a won battle clears it.
CREATE TABLE IF NOT EXISTS blockade_intel (
  blockade_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('unknown', 'mobs', 'safe')),
  seen_at TEXT NULL,
  cleared_at TEXT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Stage 4b: inventory and equipment (v0.4: rows are scoped by character_id).
CREATE TABLE IF NOT EXISTS inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1 CHECK (qty >= 1),
  equipped_slot TEXT,                  -- NULL = not equipped; "weapon" | "head" | "torso" | "jacket" | "legs" | "boots" | "backpack"
  -- v0.5: per-instance condition and upgrades. NULL means "use item.durability"
  -- until the first wear/repair/upgrade writes a concrete value.
  durability INTEGER NULL,
  durability_max INTEGER NULL,
  upgrade_accuracy INTEGER NOT NULL DEFAULT 0,
  upgrade_magazine INTEGER NOT NULL DEFAULT 0,
  upgrade_range INTEGER NOT NULL DEFAULT 0,
  upgrade_damage INTEGER NOT NULL DEFAULT 0,
  -- v0.5-fix: rounds left in the last, partially spent ammo pack. 0 means the
  -- last pack is full; ammo rows never lose the unused part of a purchase.
  rounds INTEGER NOT NULL DEFAULT 0,
  -- v0.6: instance quality for boss/golden/military armor.
  quality TEXT NOT NULL DEFAULT 'common',
  -- v1.40: soulbound owner. Set once the item is equipped; bound gear cannot
  -- be traded, sold, dropped or dismantled.
  bound_to TEXT NULL,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_inventory_character ON inventory(character_id);
CREATE INDEX IF NOT EXISTS idx_inventory_character_slot ON inventory(character_id, equipped_slot);
CREATE INDEX IF NOT EXISTS idx_inventory_character_item ON inventory(character_id, item_id);
-- One slot — one item (partial unique index).
CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_slot ON inventory(character_id, equipped_slot)
  WHERE equipped_slot IS NOT NULL;

-- Stage 5a: battle state. Log is stored separately (battle_log), so state_json
-- never contains the log — only state_json was updated by updateBattleState.
CREATE TABLE IF NOT EXISTS battle_sessions (
  id TEXT PRIMARY KEY,                       -- uuid v4
  character_id INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'victory', 'defeat', 'fled')),
  state_json TEXT NOT NULL,                  -- BattleState without log
  synced_at TEXT NULL,                       -- stage 6a: post-battle sync timestamp
  rewards_json TEXT NULL,                    -- stage 6a: persisted rewards for idempotent reads
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_battle_sessions_character_status ON battle_sessions(character_id, status);
-- A character can have only one active battle.
CREATE UNIQUE INDEX IF NOT EXISTS uq_battle_sessions_active ON battle_sessions(character_id)
  WHERE status = 'active';

-- Stage 8: per-shop stock, purchase-driven inflation and the daily trend.
-- trend/restocked_at refresh once per game day (15 real-time minutes).
CREATE TABLE IF NOT EXISTS shop_state (
  shop_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  -- v0.31: how many units of `stock` were sold to the shop by players. NPC
  -- restocks top up only the rest, so player supply survives forever.
  player_stock INTEGER NOT NULL DEFAULT 0 CHECK (player_stock >= 0),
  -- Who supplied the last player unit (shop rows keep NULL).
  seller_id INTEGER NULL,
  seller_name TEXT NULL,
  inflation REAL NOT NULL DEFAULT 0,   -- 0..50, accumulates from purchases
  trend INTEGER NOT NULL DEFAULT 0,    -- 1 = "trend of the day" (sell 70%), 0 = normal (50%)
  restocked_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (shop_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_shop_state_shop ON shop_state(shop_id);

-- v0.6: high-tier stock is event-driven. Level 7-10 weapons/armor are not
-- part of the permanent catalog; an offer has one unit and a short shelf life.
-- v0.34: player/AI supplied goods live in individual lots with their own price.
-- The buyer sees the best-price lot and can expand the full list.
CREATE TABLE IF NOT EXISTS shop_lots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  seller_id INTEGER NULL,
  seller_name TEXT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  price INTEGER NOT NULL CHECK (price > 0),
  meta_json TEXT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_lots_lookup ON shop_lots(shop_id, item_id, price);

-- v0.34: standing buy orders. A seller who brings the item fills the best
-- order instead of putting the goods on the shelf.
CREATE TABLE IF NOT EXISTS shop_buy_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  buyer_character_id INTEGER NULL,
  buyer_agent_id INTEGER NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  remaining INTEGER NOT NULL CHECK (remaining >= 0),
  price INTEGER NOT NULL CHECK (price > 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_orders_lookup ON shop_buy_orders(shop_id, item_id, price);

CREATE TABLE IF NOT EXISTS shop_offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'sold', 'caravan')) DEFAULT 'active',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shop_offers_active ON shop_offers(status, expires_at);

-- v0.6: when a high-tier offer expires, the item leaves on a caravan. Players
-- can intercept the caravan at its road location; an unrobbed caravan despawns.
CREATE TABLE IF NOT EXISTS caravans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offer_id INTEGER NOT NULL,
  shop_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  mob_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('active', 'robbed', 'escaped')) DEFAULT 'active',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  robbed_by INTEGER NULL,
  FOREIGN KEY (offer_id) REFERENCES shop_offers(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_caravans_active ON caravans(status, expires_at, location_id);


-- v0.6-LAN3: city bank storage. Rows mirror inventory item instances, but have
-- no equipment slot: banking is item storage, not a second loadout.
CREATE TABLE IF NOT EXISTS bank_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1 CHECK (qty >= 1),
  durability INTEGER NULL,
  durability_max INTEGER NULL,
  upgrade_accuracy INTEGER NOT NULL DEFAULT 0,
  upgrade_magazine INTEGER NOT NULL DEFAULT 0,
  upgrade_range INTEGER NOT NULL DEFAULT 0,
  upgrade_damage INTEGER NOT NULL DEFAULT 0,
  rounds INTEGER NOT NULL DEFAULT 0,
  quality TEXT NOT NULL DEFAULT 'common',
  -- v1.40: soulbound owner name is preserved while the item is in the bank.
  bound_to TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_bank_items_character ON bank_items(character_id);

-- v0.6 Spec-15: profession progression. The rank is derived from points by the
-- shared ladder in data/profession-ranks.json.
CREATE TABLE IF NOT EXISTS character_profession_rank (
  character_id INTEGER NOT NULL,
  profession_id TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (character_id, profession_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v0.6-LAN3: repeatable contract board. One active contract per character is
-- enforced by the unique partial index created in db/index.ts; completed rows
-- keep their cooldown.
CREATE TABLE IF NOT EXISTS character_contracts (
  character_id INTEGER NOT NULL,
  contract_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed')) DEFAULT 'active',
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  accepted_at TEXT NOT NULL DEFAULT (datetime('now')),
  cooldown_until TEXT NULL,
  completed_at TEXT NULL,
  PRIMARY KEY (character_id, contract_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_character_contracts_status
  ON character_contracts(character_id, status);

-- v0.2-B3: unified skills table. `value` is an absolute point pool capped by
-- the character level (`level × pointsPerLevel`, at most 100); `uses` is the
-- progress towards the next point and grows with the value (up to 26 at the
-- cap), so it is intentionally unbounded above. Replaces the stage 9
-- weapon_skills table.
CREATE TABLE IF NOT EXISTS skills (
  character_id INTEGER NOT NULL,
  skill_type TEXT NOT NULL CHECK (skill_type IN ('weapon_light','weapon_medium','weapon_heavy','weapon_sniper','weapon_melee','armor','medicine','cooking')),
  value INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0 AND value <= 10000),
  uses INTEGER NOT NULL DEFAULT 0 CHECK (uses >= 0),
  PRIMARY KEY (character_id, skill_type),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v0.2-B1a: perks taken by a character.
CREATE TABLE IF NOT EXISTS character_perks (
  character_id INTEGER NOT NULL,
  perk_id TEXT NOT NULL,
  taken_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (character_id, perk_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v0.2-C1a: quest state per character. progress_json maps objective index to
-- the accumulated counter, e.g. {"0": 3}.
CREATE TABLE IF NOT EXISTS character_quests (
  character_id INTEGER NOT NULL,
  quest_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'turned_in')) DEFAULT 'active',
  progress_json TEXT NOT NULL DEFAULT '{}',
  choice_id TEXT NULL,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  turned_in_at TEXT,
  PRIMARY KEY (character_id, quest_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_character_quests_status ON character_quests(character_id, status);

-- v0.5: faction reputation and repeatable faction contracts. Reputation unlocks
-- shop stock; contracts are advanced by attacking faction patrols on the road.
CREATE TABLE IF NOT EXISTS character_reputation (
  character_id INTEGER NOT NULL,
  faction_id TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 0 CHECK (value >= -100),
  -- v1.02: X4-style logarithmic standing progress for positive faction gains.
  progress REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (character_id, faction_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS character_faction_contracts (
  character_id INTEGER NOT NULL,
  faction_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed >= 0),
  PRIMARY KEY (character_id, faction_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v1.00: interest-circle (guild) memberships are separate from the one
-- territorial faction; any character may join multiple circles for a fee.
CREATE TABLE IF NOT EXISTS character_guild_memberships (
  character_id INTEGER NOT NULL,
  guild_id TEXT NOT NULL,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (character_id, guild_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v0.31: front tokens are earned by killing a faction's patrol and are the only
-- currency for faction one-shot weapon blueprints above tier 2.
-- v0.55: operation currency earned from enlistment-office missions.
CREATE TABLE IF NOT EXISTS character_mission_tokens (
  character_id INTEGER PRIMARY KEY,
  amount INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS character_front_tokens (
  character_id INTEGER NOT NULL,
  faction_id TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0),
  PRIMARY KEY (character_id, faction_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v0.65: rotating one-use blueprint stock of an enlistment office. The previous
-- batch is deleted on restock; rows are global per office, not per character.
CREATE TABLE IF NOT EXISTS office_blueprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  office_location_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  price_money INTEGER NOT NULL CHECK (price_money >= 0),
  price_tokens INTEGER NOT NULL CHECK (price_tokens >= 0),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_office_blueprints_office
  ON office_blueprints(office_location_id, expires_at);

-- v0.31: how hard a faction hunts this character. Heat grows per won patrol
-- kill, scales road encounters, and decays one point per game day.
CREATE TABLE IF NOT EXISTS character_faction_heat (
  character_id INTEGER NOT NULL,
  faction_id TEXT NOT NULL,
  heat INTEGER NOT NULL DEFAULT 0 CHECK (heat >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (character_id, faction_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v0.5: generated "stub players" per location. They are seeded once per
-- character from a deterministic PRNG, so a save always gets the same cast.
-- v0.33: persistent simulated players. Unlike location_actors (regenerated from
-- a per-character PRNG) these are world entities with memory: they move, fight,
-- level up, sell to shops and die.
CREATE TABLE IF NOT EXISTS world_agents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name_key TEXT NOT NULL,
  profession TEXT NOT NULL,
  archetype TEXT NOT NULL CHECK (archetype IN ('producer', 'miner', 'killer')),
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  hp INTEGER NOT NULL DEFAULT 50,
  hp_max INTEGER NOT NULL DEFAULT 50,
  location_id TEXT NOT NULL,
  home_id TEXT NOT NULL,
  faction_id TEXT NULL,
  wealth INTEGER NOT NULL DEFAULT 0,
  gear_tier INTEGER NOT NULL DEFAULT 1,
  aggression INTEGER NOT NULL DEFAULT 0,
  stamina INTEGER NOT NULL DEFAULT 100,
  dead_at TEXT NULL,
  respawn_at TEXT NULL,
  last_tick_at TEXT NULL,
  -- v0.72: ISO timestamp until which the simulated player is an outlaw.
  outlaw_until TEXT NULL,
  -- v1.72: social role. Faction bots are a deliberate minority (traders,
  -- veterans, guards); everyone else is a civilian neutral. Patrol bots belong
  -- to a faction garrison group and defend its territory.
  role TEXT NOT NULL DEFAULT 'civilian'
);
CREATE INDEX IF NOT EXISTS idx_world_agents_location ON world_agents(location_id);

-- v1.72: city siege. A siege is a chain of rooms (like a mission) that a
-- faction or a player runs against a captured city garrison. The city's whole
-- civil population joins the defence, so the run records the room index and
-- the defending faction between battles.
CREATE TABLE IF NOT EXISTS siege_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  controller_id TEXT NULL,
  current_room INTEGER NOT NULL DEFAULT 0,
  rooms INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_siege_runs_character ON siege_runs(character_id, status);
CREATE INDEX IF NOT EXISTS idx_world_agents_dead ON world_agents(dead_at);

-- v0.45: real stock owned by a simulated player. Production consumes inputs,
-- trade removes units, death loot can transfer them; the counter must never
-- generate a unit from the item catalogue.
CREATE TABLE IF NOT EXISTS agent_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1 CHECK (qty > 0),
  UNIQUE(agent_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_agent_items_agent ON agent_items(agent_id);

-- v0.46: two-level world simulation. The strategic layer owns faction
-- resources, location control and diplomacy; the local layer materializes
-- only the player's bubble. Values are aggregates, not individual units.
CREATE TABLE IF NOT EXISTS faction_strategy (
  faction_id TEXT PRIMARY KEY,
  supplies INTEGER NOT NULL DEFAULT 0,
  scrap INTEGER NOT NULL DEFAULT 0,
  polymer INTEGER NOT NULL DEFAULT 0,
  military INTEGER NOT NULL DEFAULT 0,
  morale INTEGER NOT NULL DEFAULT 50,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS location_strategy (
  location_id TEXT PRIMARY KEY,
  controller_id TEXT NULL,
  garrison INTEGER NOT NULL DEFAULT 0,
  unrest INTEGER NOT NULL DEFAULT 0,
  resource_kind TEXT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS faction_relations (
  faction_a TEXT NOT NULL,
  faction_b TEXT NOT NULL,
  relation INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'peace' CHECK (state IN ('war', 'peace', 'alliance', 'truce')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (faction_a, faction_b)
);

CREATE TABLE IF NOT EXISTS location_actors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  name_key TEXT NOT NULL,
  faction_id TEXT NOT NULL,
  archetype TEXT NOT NULL DEFAULT 'neutral',
  profession TEXT NULL,
  level INTEGER NOT NULL,
  -- v1.95: lazy simulated progression for location actors.
  xp INTEGER NOT NULL DEFAULT 0,
  hp INTEGER NOT NULL,
  hp_max INTEGER NOT NULL,
  weapon_id TEXT NULL,
  equipment_json TEXT NULL,
  status TEXT NOT NULL DEFAULT 'alive' CHECK (status IN ('alive', 'dead')),
  respawn_at TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_location_actors_character ON location_actors(character_id, location_id);

-- v0.2-C2a: dungeon runs. current_room is the index of the room the player is
-- currently fighting (or about to fight); classic dungeons end in a boss room.
CREATE TABLE IF NOT EXISTS dungeon_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  dungeon_id TEXT NOT NULL,
  current_room INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'failed')) DEFAULT 'active',
  -- v0.6: mines are graphs. Cleared cell indexes persist for the run so a
  -- player can backtrack without re-fighting the same cell.
  cleared_json TEXT NOT NULL DEFAULT '[]',
  -- v0.6: mine bosses are global to the mine, not the run. These two columns
  -- remember whether this particular run killed the boss and what it paid.
  boss_killed INTEGER NOT NULL DEFAULT 0,
  boss_loot_json TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_dungeon_runs_character_status ON dungeon_runs(character_id, status);

-- v0.6: active mine boss. One boss per mine, spawned by the GM event and kept
-- across runs/restarts until a player kills it.
CREATE TABLE IF NOT EXISTS mine_bosses (
  dungeon_id TEXT PRIMARY KEY,
  room_index INTEGER NOT NULL,
  mob_ids_json TEXT NOT NULL,
  pack_size INTEGER NOT NULL DEFAULT 1,
  spawned_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- v0.6: read-only world chronicle. GM events and mine-boss spawns/kills are
-- appended here; the feed screen reads it together with live world/battle data.
CREATE TABLE IF NOT EXISTS world_feed (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_world_feed_created ON world_feed(id);

-- v0.6: scenario-master activities. Solo battles are claimed by one character;
-- server events are informational and stay active until they expire.
CREATE TABLE IF NOT EXISTS world_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('solo_battle', 'server_event')),
  scope TEXT NOT NULL CHECK (scope IN ('solo', 'server')),
  location_id TEXT NOT NULL,
  title_key TEXT NOT NULL,
  description_key TEXT NOT NULL,
  mob_ids_json TEXT NOT NULL DEFAULT '[]',
  pack_size INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('active', 'claimed', 'expired')) DEFAULT 'active',
  claimed_by INTEGER NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  resolved_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_world_activities_status ON world_activities(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_world_activities_location ON world_activities(location_id, scope);

-- v0.21: procedural points of interest on ordinary locations. Each character
-- gets a small local set; searching one either pays loot or starts an ambush.
CREATE TABLE IF NOT EXISTS location_pois (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('cache', 'ambush')),
  site_key TEXT NOT NULL,
  loot_json TEXT NOT NULL DEFAULT '[]',
  mob_ids_json TEXT NOT NULL DEFAULT '[]',
  pack_size INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('active', 'searched')) DEFAULT 'active',
  created_at TEXT NOT NULL,
  resolved_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_location_pois_character
  ON location_pois(character_id, location_id, status);

-- v0.6: enlistment-office operations. A run walks through its mission rooms;
-- character_missions remembers first completion (the one-time perk point).
CREATE TABLE IF NOT EXISTS mission_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  mission_id TEXT NOT NULL,
  current_room INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'failed')) DEFAULT 'active',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mission_runs_character_status ON mission_runs(character_id, status);

CREATE TABLE IF NOT EXISTS character_missions (
  character_id INTEGER NOT NULL,
  mission_id TEXT NOT NULL,
  completions INTEGER NOT NULL DEFAULT 0,
  first_completed_at TEXT,
  last_completed_at TEXT,
  PRIMARY KEY (character_id, mission_id)
);

CREATE TABLE IF NOT EXISTS battle_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  battle_id TEXT NOT NULL,
  round INTEGER NOT NULL,
  actor TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('hit','miss','crit','info','system','flee','death','heal')),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (battle_id) REFERENCES battle_sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_battle_log_battle ON battle_log(battle_id, id);

-- v0.2-C6a: crafting knowledge. Every recipe is implicitly known in C6a
-- (canCraft ignores this table); the rows exist for v0.3 recipe learning.
CREATE TABLE IF NOT EXISTS recipes_known (
  character_id INTEGER NOT NULL,
  recipe_id TEXT NOT NULL,
  learned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (character_id, recipe_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v0.3: real-time crafting jobs. One unclaimed job per character (partial
-- unique index); claimed rows are kept as history.
CREATE TABLE IF NOT EXISTS craft_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  recipe_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finishes_at TEXT NOT NULL,
  output_json TEXT NOT NULL,
  claimed_at TEXT NULL,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_craft_jobs_active
  ON craft_jobs(character_id) WHERE claimed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_craft_jobs_character
  ON craft_jobs(character_id, claimed_at);

-- v0.61: interlude cards pushed into the player's session. One row is one
-- offered situation; status keeps the answer for audit and reconnect.
CREATE TABLE IF NOT EXISTS player_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  template_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('offered', 'accepted', 'declined', 'expired')) DEFAULT 'offered',
  payload_json TEXT NOT NULL DEFAULT '{}',
  choice_id TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  resolved_at TEXT,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_player_events_character_status
  ON player_events(character_id, status);
CREATE INDEX IF NOT EXISTS idx_player_events_created
  ON player_events(character_id, created_at);

-- v0.62: locations the character captured for their faction. Income is paid
-- lazily while the faction still controls the place; losing it stops the flow.
CREATE TABLE IF NOT EXISTS character_captures (
  character_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  last_income_at TEXT NOT NULL,
  PRIMARY KEY (character_id, location_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v0.63: an accepted expedition run. Offers are generated from a seed and are
-- not persisted; only the run that the player actually started is stored.
CREATE TABLE IF NOT EXISTS expedition_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  modifier_ids_json TEXT NOT NULL,
  rooms_total INTEGER NOT NULL,
  cleared INTEGER NOT NULL DEFAULT 0,
  reward_money INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'failed')) DEFAULT 'active',
  started_at TEXT NOT NULL,
  finished_at TEXT,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_expedition_runs_character_status
  ON expedition_runs(character_id, status);

-- v0.70: one persistent food buff per character. Eating another dish replaces
-- the row, so only one food effect can be active at a time.
CREATE TABLE IF NOT EXISTS character_buffs (
  character_id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'food',
  item_id TEXT NOT NULL,
  stats_json TEXT NOT NULL DEFAULT '{}',
  hp_flat INTEGER NOT NULL DEFAULT 0,
  ap_flat INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);


-- v0.89: city prosperity and player contribution. A character settles in one
-- favourite city; selling resources and fighting crime there raise its
-- prosperity, which in turn unlocks extra crafting materials on shop shelves.
CREATE TABLE IF NOT EXISTS character_home_city (
  character_id INTEGER PRIMARY KEY,
  location_id TEXT NOT NULL,
  chosen_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS city_prosperity (
  location_id TEXT PRIMARY KEY,
  prosperity INTEGER NOT NULL DEFAULT 50 CHECK (prosperity >= 0 AND prosperity <= 100),
  crime INTEGER NOT NULL DEFAULT 20 CHECK (crime >= 0 AND crime <= 100),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS character_city_contribution (
  character_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  sold_value INTEGER NOT NULL DEFAULT 0,
  crime_wins INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (character_id, location_id)
);

CREATE TABLE IF NOT EXISTS character_city_history (
  character_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  period INTEGER NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  sold_value INTEGER NOT NULL DEFAULT 0,
  crime_wins INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (character_id, location_id, period)
);

CREATE TABLE IF NOT EXISTS city_history (
  location_id TEXT NOT NULL,
  period INTEGER NOT NULL,
  prosperity INTEGER NOT NULL,
  crime INTEGER NOT NULL,
  PRIMARY KEY (location_id, period)
);


-- v0.96: player leaderboard counters. Experience and economy are computed
-- dynamically (level table + inventory/bank value); kills/deaths are tracked
-- here from battle sync so they survive restarts.
CREATE TABLE IF NOT EXISTS player_stats (
  character_id INTEGER PRIMARY KEY,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  pvp_kills INTEGER NOT NULL DEFAULT 0,
  pvp_deaths INTEGER NOT NULL DEFAULT 0,
  battles_won INTEGER NOT NULL DEFAULT 0,
  battles_lost INTEGER NOT NULL DEFAULT 0,
  boss_kills INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- v1.76: unlocked achievements. Progress itself is computed lazily from the
-- other counters; this row only pins the unlock moment and the paid reward.
CREATE TABLE IF NOT EXISTS character_achievements (
  character_id INTEGER NOT NULL,
  achievement_id TEXT NOT NULL,
  unlocked_at TEXT NOT NULL,
  PRIMARY KEY (character_id, achievement_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);

-- v1.76: per-character visited locations (world_state is global respawn
-- state, so it cannot drive personal "visit a place" achievements).
CREATE TABLE IF NOT EXISTS character_visits (
  character_id INTEGER NOT NULL,
  location_id TEXT NOT NULL,
  visited_at TEXT NOT NULL,
  PRIMARY KEY (character_id, location_id),
  FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
);


-- v1.19: guild bounty contracts issued against a character.
CREATE TABLE IF NOT EXISTS agent_bounties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character_id INTEGER NOT NULL,
  agent_id INTEGER NOT NULL,
  guild_id TEXT NOT NULL,
  reward INTEGER NOT NULL CHECK (reward > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'killed', 'expired', 'failed')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  resolved_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_bounties_character ON agent_bounties(character_id, status);
CREATE INDEX IF NOT EXISTS idx_agent_bounties_agent ON agent_bounties(agent_id, status);

-- v1.19: rolling AI-pressure metric events (last 24 hours).
CREATE TABLE IF NOT EXISTS agent_metric_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_metric_events_key_time ON agent_metric_events(key, created_at);

-- v1.x: server-authoritative parental control gate. Challenges are issued per
-- character (answer verified server-side), passes are single-use cookies, and
-- recent task signatures prevent the same puzzle from repeating often.
CREATE TABLE IF NOT EXISTS parental_control_challenges (
  token TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL,
  character_id INTEGER NOT NULL,
  difficulty TEXT NOT NULL,
  game_type TEXT NOT NULL,
  signature TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  answer_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  solved_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_pc_challenges_character ON parental_control_challenges(character_id, created_at);

CREATE TABLE IF NOT EXISTS parental_control_passes (
  token TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL,
  character_id INTEGER NOT NULL,
  challenge_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  used_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_pc_passes_account ON parental_control_passes(account_id, used_at);

CREATE TABLE IF NOT EXISTS parental_control_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  game_type TEXT NOT NULL,
  signature TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pc_history_account ON parental_control_history(account_id, id);

-- v1.90: player chat. Human messages persist per channel with a global cap;
-- AI-bot chatter is relayed live over /ws/player and never stored. The
-- guild_id column is reserved (unused since the guild channel was cut).
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL CHECK (channel IN ('local', 'faction', 'guild')),
  location_id TEXT NULL,
  faction_id TEXT NULL,
  guild_id TEXT NULL,
  from_character_id INTEGER NULL,
  from_name TEXT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_scope
  ON chat_messages(channel, location_id, faction_id, id);
