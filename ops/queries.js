const dayMs = 86400000;
const offset = 8 * 3600000;
export const today = (now = Date.now()) => new Date(now + offset).toISOString().slice(0, 10);
const midnight = (day) => Date.parse(day + 'T00:00:00+08:00');
export function bounds(days, day = '', now = Date.now()) {
  if (day) return [midnight(day), Math.min(midnight(day) + dayMs, now + 1)];
  return [days ? midnight(today(now)) - (days - 1) * dayMs : 0, now + 1];
}
const sqlDay = "date(at/1000,'unixepoch','+8 hours')";
const stats = `SELECT count(DISTINCT owner) askers,count(DISTINCT conversation_id || '/' || owner) conversations,
  count(*) turns,count(*) FILTER(WHERE outcome='completed') completed,count(*) FILTER(WHERE outcome='failed') failed,
  count(*) FILTER(WHERE outcome='pending') pending FROM ops_turns WHERE at>=? AND at<?`;

export function overview(db, days) {
  const [from, to] = bounds(days);
  const cover = db.prepare('SELECT started FROM ops_installation').get().started;
  const login = db.prepare(
    "SELECT count(DISTINCT owner) n FROM ops_events WHERE kind='auth_succeeded' AND at>=? AND at<?",
  );
  const period = (a, b) => ({ ...db.prepare(stats).get(a, b), logins: login.get(a, b).n });
  const metrics = { ...period(from, to), coverage: cover };
  const previous = from - days * dayMs;
  const historyStart = db.prepare('SELECT min(at) at FROM ops_turns').get().at;
  const comparison = {
    ...period(previous, to - days * dayMs),
    known_history: Math.min(cover, historyStart ?? cover) <= previous,
  };
  if (cover > previous) comparison.logins = null;
  const dailyCounts = (source, cond) =>
    new Map(
      db
        .prepare(
          `SELECT ${sqlDay} AS day,count(DISTINCT owner) n FROM ${source} WHERE at>=? AND at<? ${cond} GROUP BY day`,
        )
        .all(from, to)
        .map((r) => [r.day, r.n]),
    );
  const ask = dailyCounts('ops_turns', ''),
    logged = dailyCounts('ops_events', "AND kind='auth_succeeded'");
  const daily = Array.from({ length: days }, (_, i) => {
    const day = today(from + i * dayMs);
    return { day, logins: day < today(cover) ? null : logged.get(day) || 0, askers: ask.get(day) || 0 };
  });
  const modules = db
    .prepare(
      'SELECT module,count(*) amount FROM ops_turns WHERE at>=? AND at<? GROUP BY module ORDER BY amount DESC,module',
    )
    .all(from, to);
  const recent = chatRows(db, { from, to }, 4).items;
  const funnel = db
    .prepare(
      `WITH logins AS (SELECT owner,visit,at FROM ops_events WHERE kind='auth_succeeded' AND at>=? AND at<?),
    ready AS (SELECT l.owner,l.visit,min(e.at) AS at FROM logins l JOIN ops_events e USING(owner,visit)
      WHERE e.kind='workspace_ready' AND e.at>=l.at GROUP BY l.owner,l.visit),
    asked AS (SELECT t.id,t.owner,t.visit,t.at FROM ready r JOIN ops_turns t USING(owner,visit) WHERE t.at>=r.at)
    SELECT (SELECT count(DISTINCT owner) FROM logins) AS login,(SELECT count(DISTINCT owner) FROM ready) AS ready,
    (SELECT count(DISTINCT owner) FROM asked) AS asked,
    (SELECT count(DISTINCT a.owner) FROM asked a JOIN ops_events e USING(owner,visit)
      WHERE e.kind='result_viewed' AND e.at>=a.at AND e.resource=a.id) AS viewed`,
    )
    .get(from, to);
  return { metrics, comparison, daily, modules, funnel, recent };
}
function paged(db, source, where, args, offset = 0, limit = 25) {
  const total = db
    .prepare('WITH data AS (' + source + ') SELECT count(*) n FROM data ' + where)
    .get(...args).n;
  const items = db
    .prepare(
      'WITH data AS (' +
        source +
        ') SELECT * FROM data ' +
        where +
        ' ORDER BY at DESC,id DESC LIMIT ? OFFSET ?',
    )
    .all(...args, limit, offset);
  return { total, items };
}
function chatRows(
  db,
  { from, to, owner = '', visit = '', module = '', status = '', q = '', offset = 0 },
  limit = 25,
) {
  const sql = `WITH ranked AS (SELECT *,count(*) OVER(PARTITION BY owner,conversation_id) AS amount,
    row_number() OVER(PARTITION BY owner,conversation_id ORDER BY at DESC,id DESC) AS pos
    FROM ops_turns WHERE at>=? AND at<? AND (?='' OR owner=?) AND (?='' OR visit=?) AND (?='' OR module=?))
    SELECT conversation_id AS id,owner,name,at,outcome,module,amount FROM ranked WHERE pos=1`;
  return paged(
    db,
    sql,
    `WHERE (?='' OR outcome=?) AND instr(lower(name||' '||owner||' '||id),lower(?))>0`,
    [from, to, owner, owner, visit, visit, module, module, status, status, q],
    offset,
    limit,
  );
}
export function lists(db, page, params) {
  const [from, to] = bounds(params.days);
  if (page === 'chats') return chatRows(db, { ...params, from, to });
  const { owner, visit, status, q, mode, offset } = params;
  return paged(
    db,
    `SELECT e.id,e.owner,coalesce(a.label,'') AS name,e.at,e.visit,e.kind,e.device,e.detail FROM ops_events e
    LEFT JOIN accounts a ON a.id=e.owner WHERE e.kind IN ('auth_succeeded','auth_failed','auth_signed_out') AND at>=? AND at<?`,
    `WHERE (?='' OR owner=?) AND (?='' OR visit=?) AND (?='' OR kind=?) AND (?='' OR detail=?) AND instr(lower(name||' '||coalesce(owner,'')||' '||id),lower(?))>0`,
    [from, to, owner, owner, visit, visit, status, status, mode, mode, q],
    offset,
  );
}
export function people(db) {
  return db
    .prepare(
      `SELECT a.id AS owner,a.label AS name,max(coalesce(e.last,0),coalesce(t.last,0)) AS last_at FROM accounts a
    LEFT JOIN (SELECT owner,max(at) last FROM ops_events GROUP BY owner)e ON e.owner=a.id
    LEFT JOIN (SELECT owner,max(at) last FROM ops_turns GROUP BY owner)t ON t.owner=a.id ORDER BY last_at DESC,name,owner`,
    )
    .all();
}
export function timeline(db, owner, day) {
  const [from, to] = bounds(0, day);
  return {
    items: db
      .prepare(
        `SELECT kind,at,id,detail,module,NULL AS outcome FROM ops_events WHERE owner=? AND at>=? AND at<?
    UNION ALL SELECT 'question',at,id,NULL,module,outcome FROM ops_turns WHERE owner=? AND at>=? AND at<?
    UNION ALL SELECT 'answer',finished,id,NULL,module,outcome FROM ops_turns WHERE owner=? AND finished>=? AND finished<? AND outcome='completed'
    ORDER BY at,kind,id`,
      )
      .all(owner, from, to, owner, from, to, owner, from, to),
  };
}
export function conversation(db, owner, id, days, visit) {
  const [from, to] = bounds(days);
  return {
    items: db
      .prepare(
        `SELECT id,at,module,outcome FROM ops_turns WHERE owner=? AND conversation_id=? AND at>=? AND at<?
    AND (?='' OR visit=?) ORDER BY at,id`,
      )
      .all(owner, id, from, to, visit, visit),
  };
}
export function readTurn(store, viewer, owner, id, allowed, redact) {
  return store.tx(() => {
    const row =
      allowed &&
      store.db
        .prepare(
          'SELECT r.id,r.created,r.prompt,r.answer,m.finished FROM runs r LEFT JOIN ops_run_meta m ON m.run_id=r.id WHERE r.owner=? AND r.id=?',
        )
        .get(owner, id);
    const outcome = !allowed ? 'denied' : row ? 'read' : 'missing';
    store.db
      .prepare('INSERT INTO ops_content_access(at,viewer,subject,turn_id,outcome) VALUES(?,?,?,?,?)')
      .run(Date.now(), viewer, owner, id, outcome);
    if (!allowed) return [403, { error: '此账号没有正文权限。' }];
    if (!row) return [404, { error: '这轮消息不存在。' }];
    const items = [{ id, role: 'user', at: row.created, content: redact(row.prompt) }];
    if (row.answer)
      items.push({ id, role: 'assistant', at: row.finished ?? null, content: redact(row.answer) });
    return [200, { items }];
  });
}
