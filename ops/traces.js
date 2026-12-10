import { bounds } from './queries.js';
const fields = `SELECT r.id,r.owner,a.label AS name,coalesce(r.module,'chat') AS module,r.version,
  r.source,r.status,r.created AS at,m.finished,r.parent,p.step,coalesce(p.root_id,r.id) AS root,
  coalesce(m.workspace_session,p.session_id,p.root_id,r.parent,r.id) AS conversation,p.revision
  FROM runs r JOIN accounts a ON a.id=r.owner LEFT JOIN ops_run_meta m ON m.run_id=r.id
  LEFT JOIN dot_plans p ON p.run_id=r.id`;
export function traces(db, { days, owner, module, status, conversation, offset }) {
  const [from, to] = bounds(days);
  const filters = ` WHERE at>=? AND at<? AND (?='' OR owner=?) AND (?='' OR module=?)
    AND (?='' OR status=?) AND (?='' OR conversation=?)`;
  const args = [from, to, owner, owner, module, module, status, status, conversation, conversation];
  const scope = ` FROM (` + fields + ')' + filters;
  return {
    total: db.prepare('SELECT count(*) AS n' + scope).get(...args).n,
    items: db
      .prepare('SELECT *' + scope + ' ORDER BY at DESC,id DESC LIMIT 25 OFFSET ?')
      .all(...args, offset),
  };
}
export function trace(db, id) {
  const run = db.prepare(fields + ' WHERE r.id=?').get(id);
  if (!run) return null;
  const plan = db
    .prepare(
      `SELECT json_extract(p.routing,'$.intent') AS intent,json_extract(p.routing,'$.flow.status') AS flow,
    json_extract(p.result,'$.status') AS result,json_extract(coalesce(m.model_receipt,p.receipt,f.receipt),'$.model') AS model,
    json_extract(coalesce(m.model_receipt,p.receipt,f.receipt),'$.total_tokens') AS tokens
    FROM runs r LEFT JOIN dot_plans p ON p.run_id=r.id LEFT JOIN ops_run_meta m ON m.run_id=r.id LEFT JOIN reply_failures f ON f.run_id=r.id WHERE r.id=?`,
    )
    .get(id);
  // Action targets, field values, tool output and message text belong to the content boundary.
  const actions = db
    .prepare(
      `SELECT json_extract(j.value,'$.type') AS type FROM dot_plans p,
    json_each(p.routing,'$.ui_actions') j WHERE p.run_id=? ORDER BY cast(j.key AS integer)`,
    )
    .all(id)
    .map((a) => a.type);
  const steps = db
    .prepare(
      `SELECT r.id,p.step,r.status FROM dot_plans p JOIN runs r ON r.id=p.run_id
    WHERE p.root_id=? AND r.owner=? ORDER BY p.step,r.created,r.id`,
    )
    .all(run.root, run.owner);
  return { ...run, ...plan, actions, steps };
}
