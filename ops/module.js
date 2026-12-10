import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { requireValue } from '../src/shared.js';
import { overview, people, lists, timeline, conversation, readTurn, today } from './queries.js';
import { redact, device, validDay } from './privacy.js';
import { usageReport } from './metrics.js';
import { traces, trace } from './traces.js';

const digest = (key, scope) => createHmac('sha256', key).update(scope).digest('hex');
export const visitId = (key) => digest(key, 'ops-visit-v1').slice(0, 32);
const assets = new Map([
  ['', 'text/html'],
  ['admin.js', 'text/javascript'],
  ['style.css', 'text/css'],
  ['trace.js', 'text/javascript'],
  ['trace.css', 'text/css'],
]);
const builtin = ['home', 'chat', 'pets', 'history'];
const eventKinds = ['workspace_ready', 'module_opened', 'result_viewed'];
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

export function createObservability(store, registry, pets, { payload, json }) {
  const db = store.db;
  const insert = db.prepare(
    'INSERT INTO ops_events(event_key,kind,at,owner,visit,module,detail,device,resource) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(kind,event_key) DO NOTHING',
  );
  function auth(req, kind, owner, key, detail) {
    insert.run(
      randomUUID(),
      kind,
      Date.now(),
      owner,
      key ? visitId(key) : null,
      null,
      detail,
      device(req),
      null,
    );
  }
  async function handle(req, res, url, account, key) {
    const route = url.pathname.slice('/ops/'.length);
    const get = req.method === 'GET';
    const reply = (data, status = 200) => json(res, status, data);
    const redirect = (location) => {
      res.writeHead(302, { location });
      res.end();
    };
    if (get && !account && (url.pathname === '/ops' || route === '')) return redirect('/?return_to=ops');
    requireValue(account, 401, '需要登录工作台。');
    const grant =
      account.kind === 'member' &&
      db.prepare('SELECT can_read_content FROM ops_reviewers WHERE owner=?').get(account.id);
    const csrf = digest(key, 'ops-write-v1');
    const meta = { owner: account.id, csrf, reviewer: !!grant, content: !!grant?.can_read_content };
    if (!get) requireValue(req.headers['x-csrf-token'] === csrf, 403, '请求校验失败。');
    if (route === 'api/bootstrap' && get) {
      if (grant)
        meta.modules = [
          ...new Set([
            'chat',
            ...registry.ids,
            ...db
              .prepare('SELECT DISTINCT module FROM runs WHERE module IS NOT NULL')
              .all()
              .map((r) => r.module),
          ]),
        ];
      return reply(meta);
    }
    if (route === 'api/event' && !get) {
      const e = await payload(req, 3072);
      requireValue(
        eventKinds.includes(e.kind) &&
          typeof e.id === 'string' &&
          uuid.test(e.id) &&
          typeof e.module === 'string',
        400,
        '活动格式无效。',
      );
      const hasModule =
        builtin.includes(e.module) ||
        registry.ids.some(
          (id) =>
            store.allows(account.id, id) &&
            (id === e.module ||
              registry.get(id, store.pin(id)).manifest.pages?.some((p) => p.id === e.module)),
        );
      requireValue(hasModule, 403, '没有此页面的访问权限。');
      if (e.kind === 'result_viewed') {
        requireValue(typeof e.resource === 'string' && uuid.test(e.resource), 400, '运行编号无效。');
        store.findRun(account.id, e.resource);
      }
      const visit = visitId(key);
      insert.run(
        visit + '/' + (e.kind === 'workspace_ready' ? 'ready' : e.id),
        e.kind,
        Date.now(),
        account.id,
        visit,
        e.module,
        null,
        null,
        e.kind === 'result_viewed' ? e.resource : null,
      );
      return reply({ ok: true });
    }
    if (route === 'api/turn' && !get) {
      const { owner, id } = await payload(req, 3072);
      requireValue(
        typeof owner === 'string' &&
          owner.length > 0 &&
          owner.length <= 80 &&
          typeof id === 'string' &&
          uuid.test(id),
        400,
        '本轮或用户编号无效。',
      );
      const [status, data] = readTurn(store, account.id, owner, id, meta.content, redact);
      return reply(data, status);
    }
    if (get && !grant && (url.pathname === '/ops' || route === '')) {
      res.writeHead(403, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(
        '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>运营观察台 · 访问权限</title><main style="max-width:34rem;margin:16vh auto;padding:1rem;font:1rem/1.7 system-ui;color:#23466d"><h1>运营观察台</h1><p>当前账号没有查看权限。</p><a href="/?return_to=ops">使用已授权的成员账号登录</a> · <a href="/">返回工作台</a></main></html>',
      );
    }
    requireValue(grant, 403, '此账号没有运营观察台权限。');
    requireValue(get, 405, '不支持此方法。');
    if (url.pathname === '/ops') return redirect('/ops/');
    if (assets.has(route)) {
      const file = await readFile(new URL('./public/' + (route || 'index.html'), import.meta.url));
      res.writeHead(200, { 'content-type': assets.get(route) + '; charset=utf-8' });
      return res.end(file);
    }
    const q = url.searchParams;
    const input = (name) => {
      const value = q.get(name) || '';
      requireValue(value.length <= 160, 400, '筛选条件过长。');
      return value;
    };
    const day = input('day'),
      days = Number(q.get('days') ?? 14),
      offset = Number(q.get('offset') || 0);
    requireValue(
      [7, 14, 30].includes(days) || (days === 0 && route === 'api/usage'),
      400,
      '时间范围无效。',
    );
    requireValue(!day || (validDay(day) && day <= today()), 400, '日期无效。');
    requireValue(Number.isSafeInteger(offset) && offset >= 0, 400, '分页无效。');
    const owner = input('owner'),
      id = input('id'),
      visit = input('visit');
    const params = {
      owner,
      id,
      visit,
      days,
      day,
      offset,
      q: input('q'),
      status: input('status'),
      module: input('module'),
      mode: input('mode'),
      conversation: input('conversation'),
    };
    switch (route) {
      case 'api/overview':
        return reply(overview(db, days));
      case 'api/people':
        return reply({ items: people(db) });
      case 'api/chats':
      case 'api/logins':
        return reply(lists(db, route.slice(4), params));
      case 'api/timeline':
        requireValue(owner && day, 400, '请选择用户和日期。');
        return reply(timeline(db, owner, day));
      case 'api/conversation':
        requireValue(owner && uuid.test(id), 400, '请选择有效对话。');
        return reply(conversation(db, owner, id, days, visit));
      case 'api/usage':
        return reply(usageReport(db, pets, params));
      case 'api/traces':
        return reply(traces(db, params));
      case 'api/trace': {
        requireValue(uuid.test(id), 400, '运行编号无效。');
        const data = trace(db, id);
        requireValue(data, 404, '未找到此执行记录。');
        return reply(data);
      }
      default:
        return reply({ error: '入口不存在。' }, 404);
    }
  }
  return { handle, auth };
}
