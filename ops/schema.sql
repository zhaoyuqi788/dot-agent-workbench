CREATE TABLE IF NOT EXISTS ops_installation (singleton INTEGER PRIMARY KEY CHECK(singleton=1), started INTEGER NOT NULL);
INSERT OR IGNORE INTO ops_installation VALUES(1,CAST(unixepoch('subsec')*1000 AS INTEGER));
CREATE TABLE IF NOT EXISTS ops_reviewers (
  owner TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  can_read_content INTEGER NOT NULL CHECK(can_read_content IN (0,1))
);
CREATE TABLE IF NOT EXISTS ops_events (
  id INTEGER PRIMARY KEY, event_key TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL,
  owner TEXT, visit TEXT, module TEXT, detail TEXT, device TEXT, resource TEXT, UNIQUE(kind,event_key)
);
CREATE INDEX IF NOT EXISTS ops_events_time ON ops_events(kind,at,owner);
CREATE INDEX IF NOT EXISTS ops_events_visit ON ops_events(owner,visit,at);
CREATE TABLE IF NOT EXISTS ops_run_meta (
  run_id TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, visit TEXT, workspace_session TEXT, finished INTEGER, plugin_started INTEGER, model_receipt TEXT
);
CREATE TABLE IF NOT EXISTS ops_content_access (
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL, viewer TEXT NOT NULL, subject TEXT, turn_id TEXT, outcome TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS ops_run_finished AFTER UPDATE OF status ON runs
WHEN NEW.status IN ('done','failed') AND OLD.status='pending' BEGIN
  INSERT INTO ops_run_meta(run_id,finished) VALUES(NEW.id,CAST(unixepoch('subsec')*1000 AS INTEGER))
  ON CONFLICT(run_id) DO UPDATE SET finished=excluded.finished;
END;
CREATE VIEW IF NOT EXISTS ops_turns AS
SELECT r.id,r.owner,a.label AS name,r.created AS at,m.finished,r.source,coalesce(r.module,'chat') AS module,
  coalesce(m.workspace_session,p.session_id,p.root_id,r.parent,r.id) AS conversation_id,m.visit,
  CASE r.status WHEN 'done' THEN 'completed' ELSE r.status END AS outcome
FROM runs r JOIN accounts a ON a.id=r.owner LEFT JOIN dot_plans p ON p.run_id=r.id
LEFT JOIN ops_run_meta m ON m.run_id=r.id WHERE r.source='dot' AND r.request NOT LIKE 'follow:%';
