import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { digest, requireValue, token } from './shared.js';

export function openStore(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = resolve(directory, 'workbench.sqlite');
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, label TEXT NOT NULL, kind TEXT NOT NULL, secret TEXT);
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS model_preferences (owner TEXT PRIMARY KEY REFERENCES accounts(id), model TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS grants (
      owner TEXT NOT NULL REFERENCES accounts(id), module TEXT NOT NULL, PRIMARY KEY(owner,module));
    CREATE TABLE IF NOT EXISTS releases (module TEXT PRIMARY KEY, version TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS installed (module TEXT NOT NULL, version TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(module,version));
    CREATE TABLE IF NOT EXISTS states (
      owner TEXT NOT NULL, module TEXT NOT NULL, version TEXT NOT NULL, rev INTEGER NOT NULL,
      value TEXT NOT NULL, PRIMARY KEY(owner,module,version));
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id), request TEXT NOT NULL,
      fingerprint TEXT NOT NULL, module TEXT, version TEXT, parent TEXT, action TEXT, source TEXT NOT NULL,
      prompt TEXT NOT NULL, status TEXT NOT NULL, answer TEXT, created INTEGER NOT NULL,
      UNIQUE(owner,request));
    CREATE INDEX IF NOT EXISTS runs_by_owner ON runs(owner,created DESC);
    CREATE TABLE IF NOT EXISTS reply_failures (run_id TEXT PRIMARY KEY REFERENCES runs(id), receipt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS dot_plans (
      run_id TEXT PRIMARY KEY REFERENCES runs(id), root_id TEXT NOT NULL REFERENCES runs(id), step INTEGER NOT NULL,
      session_id TEXT, revision INTEGER, routing TEXT NOT NULL, receipt TEXT, result TEXT
    );
    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, module TEXT NOT NULL, version TEXT NOT NULL, png BLOB NOT NULL);
  `);
  db.exec(readFileSync(new URL('../ops/schema.sql', import.meta.url), 'utf8'));
  function tx(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const grant = (owner, id) => db.prepare('INSERT OR IGNORE INTO grants VALUES (?,?)').run(owner, id);
  const allows = (owner, id) =>
    !!db.prepare('SELECT 1 FROM grants WHERE owner=? AND module=?').get(owner, id);
  const pin = (id) => db.prepare('SELECT version FROM releases WHERE module=?').get(id)?.version;
  function account(id, label, kind, secret, ids) {
    tx(() => {
      db.prepare('INSERT INTO accounts VALUES (?,?,?,?)').run(
        id,
        label,
        kind,
        secret ? digest(secret) : null,
      );
      for (const module of ids) grant(id, module);
    });
    return { id, label, kind };
  }
  function session(owner) {
    const key = token();
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(key), owner, Date.now() + 14 * 86400000);
    return key;
  }
  function authenticate(id, secret) {
    const user = db.prepare("SELECT * FROM accounts WHERE id=? AND kind='member'").get(id);
    const target = user?.secret || '0'.repeat(64);
    requireValue(
      timingSafeEqual(Buffer.from(target), Buffer.from(digest(secret))) && user,
      401,
      '账号或访问密钥错误。',
    );
    return session(id);
  }
  function state(owner, release) {
    const { id, version } = release.manifest;
    const row = db
      .prepare('SELECT value,rev FROM states WHERE owner=? AND module=? AND version=?')
      .get(owner, id, version);
    return row
      ? { value: JSON.parse(row.value), rev: row.rev }
      : { value: release.server.initialState(), rev: 0 };
  }
  function recent(owner) {
    return db
      .prepare(
        `SELECT id,module,version,parent,action,source,prompt,status,answer,created, (request LIKE 'follow:%') AS followup FROM runs
      WHERE owner=? AND (module IS NULL OR EXISTS (SELECT 1 FROM grants g WHERE g.owner=runs.owner AND g.module=runs.module))
      ORDER BY created DESC,rowid DESC LIMIT 40`,
      )
      .all(owner)
      .reverse();
  }
  function findRun(owner, id) {
    const row = db
      .prepare(
        'SELECT runs.*,reply_failures.receipt AS failure_receipt FROM runs LEFT JOIN reply_failures ON runs.id=reply_failures.run_id WHERE owner=? AND id=?',
      )
      .get(owner, id);
    requireValue(row && (!row.module || allows(owner, row.module)), 404, '任务不存在或没有访问权限。');
    return row;
  }
  function reserve(
    owner,
    request,
    fingerprint,
    source,
    prompt,
    module,
    version,
    parent,
    action,
    visit = null,
    workspaceSession = null,
  ) {
    const id = randomUUID();
    tx(() => {
      db.prepare(
        `INSERT INTO runs(id,owner,request,fingerprint,source,prompt,module,version,parent,action,status,created)
      VALUES (?,?,?,?,?,?,?,?,?,?,'pending',?)`,
      ).run(id, owner, request, fingerprint, source, prompt, module, version, parent, action, Date.now());
      if (visit || workspaceSession)
        db.prepare('INSERT INTO ops_run_meta(run_id,visit,workspace_session) VALUES(?,?,?)').run(
          id,
          visit,
          workspaceSession,
        );
    });
    return id;
  }
  function commit(id, owner, release, rev, result, media, plan) {
    tx(() => {
      if (release) {
        const { id: module, version } = release.manifest;
        requireValue(allows(owner, module), 403, '模块授权已收回。');
        if (result.state !== undefined) {
          const latest = db
            .prepare('SELECT rev FROM states WHERE owner=? AND module=? AND version=?')
            .get(owner, module, version);
          requireValue((latest?.rev || 0) === rev, 409, '另一项操作已更新页面。请刷新后重试。');
          const json = JSON.stringify(result.state);
          requireValue(
            typeof json === 'string' && Buffer.byteLength(json) <= 1024 * 1024,
            400,
            '模块状态过大。',
          );
          db.prepare('INSERT OR REPLACE INTO states VALUES (?,?,?,?,?)').run(
            owner,
            module,
            version,
            rev + 1,
            json,
          );
        }
        for (const asset of media)
          db.prepare('INSERT INTO media VALUES (?,?,?,?,?)').run(
            asset.id,
            owner,
            module,
            version,
            asset.bytes,
          );
      }
      if (plan)
        db.prepare(
          'INSERT INTO dot_plans(run_id,root_id,step,session_id,revision,routing,receipt) VALUES(?,?,?,?,?,?,?)',
        ).run(
          id,
          plan.root,
          plan.step,
          plan.session,
          plan.revision,
          JSON.stringify(plan.routing),
          plan.receipt ? JSON.stringify(plan.receipt) : null,
        );
      db.prepare("UPDATE runs SET status='done',answer=? WHERE id=? AND owner=?").run(
        result.text,
        id,
        owner,
      );
    });
  }
  return {
    db,
    tx,
    account,
    session,
    authenticate,
    allows,
    grant,
    pin,
    state,
    recent,
    findRun,
    reserve,
    commit,
    identity: (key) =>
      key &&
      db
        .prepare(
          'SELECT a.id,a.label,a.kind FROM sessions s JOIN accounts a ON a.id=s.owner WHERE s.hash=? AND s.expires>?',
        )
        .get(digest(key), Date.now()),
    revokeSession: (key) => db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(key || '')),
    existing: (owner, request) =>
      db.prepare('SELECT * FROM runs WHERE owner=? AND request=?').get(owner, request),
    failure: (id, text) => db.prepare("UPDATE runs SET status='failed',answer=? WHERE id=?").run(text, id),
    recover: () =>
      db
        .prepare(
          "UPDATE runs SET status='failed',answer='服务在本次执行中重启，请核对后重新提交。' WHERE status='pending'",
        )
        .run(),
    close: () => db.close(),
  };
}
