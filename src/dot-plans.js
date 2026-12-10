import { isWorkspaceActionResult, workspaceFlowLimit } from '../dist/core.mjs';
import { requireValue } from './shared.js';

export function loadPlan(store, owner, id) {
  store.findRun(owner, id);
  return store.db.prepare('SELECT * FROM dot_plans WHERE run_id=?').get(id);
}
export function publicPlan(row) {
  if (!row) return null;
  return {
    root: row.root_id,
    step: row.step,
    session: row.session_id,
    revision: row.revision,
    routing: JSON.parse(row.routing),
    receipt: row.receipt && JSON.parse(row.receipt),
    result: row.result && JSON.parse(row.result),
  };
}
export function acknowledge(store, owner, id, body) {
  const row = loadPlan(store, owner, id),
    result = body.result;
  requireValue(
    row &&
      row.session_id === body.session &&
      isWorkspaceActionResult(result) &&
      result.reply_id === id &&
      JSON.parse(row.routing).ui_actions?.length,
    409,
    '这份回执与页面操作不匹配。',
  );
  const encoded = JSON.stringify({ reply_id: id, status: result.status, detail: result.detail });
  requireValue(!row.result || row.result === encoded, 409, '页面已经返回不同的执行结果。');
  store.db.prepare('UPDATE dot_plans SET result=? WHERE run_id=? AND result IS NULL').run(encoded, id);
  return { ok: true };
}
export function continuation(store, owner, id, workspace) {
  const saved = publicPlan(loadPlan(store, owner, id));
  requireValue(
    saved?.result &&
      saved.session === workspace?.session_id &&
      saved.routing.flow?.status === 'continue' &&
      saved.step < workspaceFlowLimit,
    409,
    '当前目标不能从这一步继续。',
  );
  return {
    state: { root_id: saved.root, step: saved.step, plan: saved.routing.flow },
    actions: saved.routing.ui_actions || [],
    result: saved.result,
    text: store.findRun(owner, saved.root).prompt,
  };
}
