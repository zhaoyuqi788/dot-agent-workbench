PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS pet_profiles (
  owner TEXT PRIMARY KEY, welcome_done INTEGER NOT NULL DEFAULT 0, enrolled INTEGER NOT NULL DEFAULT 0,
  active_id TEXT NOT NULL DEFAULT 'sheep', draft_id TEXT, revision INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL DEFAULT '宝宝', owner_address TEXT NOT NULL DEFAULT '主人', first_applied_at INTEGER
);
CREATE TABLE IF NOT EXISTS pet_designs (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES pet_profiles(owner), prompt TEXT NOT NULL,
  reference_id TEXT, style TEXT NOT NULL DEFAULT 'plush',
  phase TEXT NOT NULL CHECK (phase IN ('queued','drawing','preview','extra_queued','extra_drawing','complete','base_failed','extra_failed')),
  base_file TEXT, extra_file TEXT, error TEXT, render_token TEXT, started_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS pet_design_queue ON pet_designs(created_at) WHERE phase IN ('queued','extra_queued');
CREATE TABLE IF NOT EXISTS pet_reference_images (
  design_id TEXT PRIMARY KEY REFERENCES pet_designs(id) ON DELETE CASCADE,
  image TEXT NOT NULL CHECK (length(image) BETWEEN 24 AND 1400000)
);
CREATE TABLE IF NOT EXISTS pet_bindings (resource TEXT PRIMARY KEY, version TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pet_renders (
  token TEXT PRIMARY KEY, design_id TEXT NOT NULL REFERENCES pet_designs(id), part TEXT NOT NULL,
  model TEXT NOT NULL, started_at INTEGER NOT NULL DEFAULT (unixepoch()), finished_at INTEGER,
  outcome TEXT, provider_request_id TEXT, usage TEXT
);
CREATE TABLE IF NOT EXISTS pet_visits (owner TEXT REFERENCES pet_profiles(owner), day TEXT NOT NULL, PRIMARY KEY(owner,day));
