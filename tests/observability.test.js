import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { root } from '../src/config.js';
import { today } from '../ops/queries.js';
import { client, demo, fakeProvider, workbench, temp } from './harness.js';
import { nativeFixture } from './native-fixture.js';

const api = '/ops/api/';
function role(app, id, mode) {
  execFileSync(process.execPath, ['scripts/admin.js', 'ops', id, mode], {
    cwd: root,
    env: { ...process.env, DOT_DATA_DIR: app.settings.dataDir, DOT_PLUGINS_DIR: app.settings.pluginDir },
    stdio: 'pipe',
  });
}
async function member(app, id, modules = []) {
  const secret = randomUUID();
  app.store.account(id, id, 'member', secret, modules);
  const c = client(app);
  assert.equal((await c.call('/api/login', { name: id, secret })).status, 200);
  return c;
}
async function post(app, c, route, body, csrf) {
  const token = csrf ?? (await c.call(api + 'bootstrap')).data.csrf;
  const res = await fetch(app.url + api + route, {
    method: 'POST',
    headers: { cookie: c.cookie, 'content-type': 'application/json', 'x-csrf-token': token },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
test('operator grants are live, protect every view, and audit permissioned content reads', async (t) => {
  const app = await workbench(t);
  const visitor = await fetch(app.url + '/ops/', { redirect: 'manual' });
  assert.equal(visitor.status, 302);
  assert.equal(visitor.headers.get('location'), '/?return_to=ops');
  const a = await member(app, 'observer'),
    b = await member(app, 'writer'),
    guest = await demo(app);
  assert.equal((await guest.call(api + 'bootstrap')).data.reviewer, false);
  const guestId = (await guest.call('/api/session')).data.account.id;
  assert.throws(() => role(app, guestId, 'metrics'));
  for (const path of [
    '/ops/',
    '/ops/style.css',
    api + 'people',
    api + 'overview',
    api + 'usage',
    api + 'traces',
    api + 'logins',
    api + 'timeline',
    api + 'chats',
  ])
    assert.equal((await a.call(path)).status, 403, path);
  role(app, 'observer', 'metrics');
  assert.equal((await a.call(api + 'bootstrap')).data.content, false);
  assert.equal((await a.call('/ops/')).status, 200);
  const event = (kind, more = {}) =>
    post(app, b, 'event', { kind, id: randomUUID(), module: 'home', ...more });
  const readyId = randomUUID();
  await event('workspace_ready', { id: readyId });
  await event('workspace_ready', { id: readyId });
  const text = '请整理联系方式 notes@example.org，password=sample-in-tests';
  const rid = randomUUID();
  const first = await b.run({ text, requestId: rid });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  const run = first.data;
  assert.equal((await b.run({ text, requestId: rid })).data.id, run.id);
  assert.equal((await event('result_viewed', { resource: run.id })).status, 200);
  assert.equal(
    (
      await post(app, a, 'event', {
        kind: 'result_viewed',
        module: 'home',
        id: randomUUID(),
        resource: run.id,
      })
    ).status,
    404,
  );
  const get = async (route) => {
    const result = await a.call(api + route);
    assert.equal(result.status, 200, route);
    return result.data;
  };
  const summary = await get('overview?days=7');
  assert.equal(summary.metrics.turns, 1);
  assert.deepEqual(summary.funnel, { login: 3, ready: 1, asked: 1, viewed: 1 });
  const chats = await get('chats?owner=writer');
  assert.equal(chats.items.length, 1);
  assert.doesNotMatch(JSON.stringify(chats), /notes@|sample-in-tests/);
  const logins = await get('logins?mode=interactive');
  assert.equal(logins.total, 2);
  const timeline = await get('timeline?owner=writer&day=' + today());
  assert.ok(timeline.items.some((r) => r.kind === 'answer'));
  const list = await get('traces?owner=writer&conversation=' + chats.items[0].id);
  assert.equal(list.total, 1);
  const record = await get('trace?id=' + run.id);
  assert.equal(record.status, 'done');
  assert.ok(record.finished >= record.at);
  assert.doesNotMatch(JSON.stringify(record), /notes@|sample-in-tests/);
  const body = { id: run.id, owner: 'writer' };
  assert.equal((await post(app, a, 'turn', body, 'wrong')).status, 403);
  assert.equal((await post(app, a, 'turn', body)).status, 403);
  role(app, 'observer', 'content');
  const read = await post(app, a, 'turn', body);
  assert.equal(read.status, 200);
  assert.match(read.data.items[0].content, /\[邮箱\]/);
  assert.doesNotMatch(JSON.stringify(read.data), /notes@|sample-in-tests/);
  assert.equal((await post(app, a, 'turn', { ...body, id: randomUUID() })).status, 404);
  role(app, 'observer', 'off');
  assert.equal((await a.call(api + 'overview')).status, 403);
  assert.equal((await post(app, a, 'turn', body)).status, 403);
  assert.deepEqual(
    app.store.db
      .prepare('SELECT outcome FROM ops_content_access ORDER BY id')
      .all()
      .map((x) => x.outcome),
    ['denied', 'read', 'missing', 'denied'],
  );
  assert.equal((await b.call('/api/logout', {})).status, 200);
  role(app, 'observer', 'metrics');
  assert.equal((await get('logins?status=auth_signed_out')).total, 1);
  for (const route of ['overview?days=0', 'usage?day=2024-02-30', 'chats?offset=-1', 'trace?id=no'])
    assert.equal((await a.call(api + route)).status, 400);
});

test('usage separates actual plugin dispatch, provider receipts, missing token data and pet renders', async (t) => {
  let priced = true;
  const base = await fakeProvider(t, async () => ({
    id: 'local-test',
    choices: [
      {
        finish_reason: 'stop',
        message: { content: JSON.stringify({ reply: '整理完毕。', route: 'chat', intent: 'discuss' }) },
      },
    ],
    ...(priced ? { usage: { total_tokens: 17 } } : {}),
  }));
  const pluginDir = await temp(t);
  await nativeFixture(pluginDir);
  const app = await workbench(t, {
    pluginDir,
    env: { DOT_MODEL_BASE_URL: base, DOT_MODEL_NAME: 'test-text' },
  });
  const a = await member(app, 'analyst', ['journal']);
  role(app, 'analyst', 'metrics');
  const other = await member(app, 'reader');
  assert.equal((await a.run({ text: '整理今天的笔记' })).status, 200);
  priced = false;
  assert.equal((await other.run({ text: '记录测试' })).status, 200);
  assert.equal(
    (await a.run({ source: 'page', moduleId: 'journal', actionId: 'execute', text: '保存笔记' })).status,
    200,
  );
  assert.equal(
    (
      await a.run({
        source: 'page',
        moduleId: 'journal',
        actionId: 'execute',
        text: '旧界面',
        expectedVersion: '9.0.0',
      })
    ).status,
    409,
  );
  const studio = app.worker.studio;
  studio.apply('analyst', {
    action: 'generate',
    id: randomUUID(),
    style: 'clay',
    description: '测试用的小羊',
    revision: 0,
  });
  const job = studio.claim('test-image');
  assert.ok(job);
  studio.finish(job, 'base.webp', null, null, { total_tokens: 5 });
  const data = (await a.call(api + 'usage?days=0')).data;
  assert.deepEqual(data.totals, { master: 2, pet: 1, plugin: 1, known: 2, missing: 1, tokens: 22 });
  const perUser = (await a.call(api + 'usage?days=0&owner=reader')).data.totals;
  assert.deepEqual(perUser, { master: 1, pet: 0, plugin: 0, known: 0, missing: 1, tokens: 0 });
  assert.equal((await a.call(api + 'usage?days=0&day=2000-01-01')).data.people.length, 0);
  assert.equal((await a.call(api + 'traces?module=journal&status=failed')).data.total, 1);
});

test('installing the dashboard on an existing workbench retains sessions and leaves historical gaps visible', async (t) => {
  const dataDir = await temp(t);
  let app = await workbench(t, { dataDir });
  const oldClient = await member(app, 'returning');
  const key = oldClient.cookie;
  const id = (await oldClient.run({ text: '打开工作台' })).data.id;
  const yesterday = Date.now() - 86400000;
  app.store.db.prepare('UPDATE runs SET created=? WHERE id=?').run(yesterday, id);
  await app.close();
  const db = new DatabaseSync(join(dataDir, 'workbench.sqlite'));
  // Simulate an installation created before the observer schema was introduced.
  db.exec(
    'DROP VIEW ops_turns; DROP TRIGGER ops_run_finished; DROP TABLE ops_content_access; DROP TABLE ops_run_meta; DROP TABLE ops_events; DROP TABLE ops_reviewers; DROP TABLE ops_installation;',
  );
  db.close();
  app = await workbench(t, { dataDir });
  role(app, 'returning', 'content');
  const get = async (path) => (await fetch(app.url + api + path, { headers: { cookie: key } })).json();
  assert.equal((await get('bootstrap')).reviewer, true);
  const report = await get('overview');
  assert.equal(report.metrics.turns, 1);
  assert.equal(report.metrics.logins, 0);
  assert.equal(report.daily.find((d) => d.day === today(yesterday)).logins, null);
  assert.equal((await get('trace?id=' + id)).finished, null);
  assert.equal(
    (await get('timeline?owner=returning&day=' + today(yesterday))).items.filter((r) => r.kind === 'answer')
      .length,
    0,
  );
});
