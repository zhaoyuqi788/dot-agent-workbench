import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { client, demo, workbench, fakeProvider } from './harness.js';
import { root } from '../src/config.js';

const snapshot = () => ({
  version: 'workspace.v1',
  session_id: randomUUID(),
  revision: 0,
  page: 'home',
  task_id: null,
  ready: true,
  capabilities: ['master_workspace_flow_v1'],
  fields: {},
  filters: {},
  selected_ids: [],
  visible_rows: [],
  controls: [],
  page_summary: '工作台',
});
const flow = (status) => ({
  goal: '查看记录',
  status,
  authorization: 'none',
  authorization_quote: '',
  new_task: false,
});
const answer = (data) => ({
  id: 'provider-test',
  choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }],
  usage: { total_tokens: 23 },
});

test('the original responder validates model routes, page actions, flow receipts and account model preferences', async (t) => {
  let mode = 'go';
  let observed;
  const base = await fakeProvider(t, async (path, body) => {
    assert.equal(path, '/chat/completions');
    observed = body;
    if (mode === 'go')
      return answer({
        reply: '打开记录。',
        route: 'chat',
        intent: 'discuss',
        ui_actions: [{ type: 'navigate', target: 'history', value: '', ids: [] }],
        flow: flow('continue'),
      });
    if (mode === 'denied')
      return answer({ reply: '打开模块。', route: 'absent', intent: 'discuss', flow: flow('complete') });
    if (mode === 'field')
      return answer({
        reply: '填写。',
        route: 'chat',
        intent: 'discuss',
        ui_actions: [{ type: 'set_field', target: 'secret', value: 'x', ids: [] }],
        flow: flow('continue'),
      });
    if (mode === 'stop') return { choices: [{ finish_reason: 'length', message: { content: 'partial' } }] };
    return answer({ reply: '记录已打开。', route: 'chat', intent: 'discuss', flow: flow('complete') });
  });
  const app = await workbench(t, {
    env: { DOT_MODEL_BASE_URL: base, DOT_MODEL_NAME: 'one', DOT_MODEL_CHOICES: 'two' },
  });
  const alice = await demo(app),
    bob = await demo(app),
    ws = snapshot();
  assert.deepEqual((await alice.call('/api/workbench')).data.modules, []);
  await alice.call('/api/master/model', { model: 'two' });
  assert.equal((await bob.call('/api/master/model')).data.effective, 'one');
  await alice.call('/api/pets', { revision: 0, action: 'rename', name: '松子' });
  const req = { requestId: randomUUID(), text: '查看记录', workspace: ws };
  const res = await alice.run(req);
  assert.equal(res.status, 200);
  assert.equal(observed.model, 'two');
  assert.match(observed.messages[0].content, /松子/);
  assert.equal(res.data.plan.receipt.total_tokens, 23);
  assert.equal((await alice.run(req)).data.id, res.data.id);
  assert.equal((await alice.run({ ...req, text: '其他' })).status, 409);
  const id = res.data.id;
  const ack = { session: ws.session_id, result: { reply_id: id, status: 'applied', detail: '已打开。' } };
  assert.equal((await bob.call('/api/runs/' + id + '/result', ack)).status, 404);
  assert.equal((await alice.call('/api/runs/' + id + '/result', ack)).status, 200);
  assert.equal((await alice.call('/api/runs/' + id + '/result', ack)).status, 200);
  assert.equal(
    (
      await alice.call('/api/runs/' + id + '/result', {
        ...ack,
        result: { ...ack.result, status: 'failed' },
      })
    ).status,
    409,
  );
  mode = 'done';
  const next = await alice.run({
    after: id,
    text: '查看记录',
    workspace: { ...ws, page: 'history', revision: 1 },
  });
  assert.equal(next.data.plan.step, 2);
  assert.equal(next.data.plan.root, id);
  assert.match(observed.messages[0].content, /已打开。/);
  for (const [value, status] of [
    ['denied', 503],
    ['field', 409],
    ['stop', 503],
  ]) {
    mode = value;
    assert.equal((await alice.run({ text: '试一下', workspace: ws })).status, status);
  }
  assert.equal((await alice.run({ text: '查看', workspace: { ...ws, page: 'secret' } })).status, 403);
});
test('presets, names, forms, revision conflicts, isolation and missing image service', async (t) => {
  const app = await workbench(t),
    alice = await demo(app),
    bob = await demo(app);
  const before = (await alice.call('/api/pets')).data;
  assert.equal(before.active.id, 'sheep');
  assert.equal((await alice.call('/api/companion/portrait')).status, 200);
  assert.equal(before.availableStyles.length, 6);
  const pick = { revision: 0, action: 'select', id: 'otter', name: '团团', owner_address: '朋友' };
  const updated = (await alice.call('/api/pets', pick)).data;
  assert.equal(updated.active.id, 'otter');
  assert.equal(updated.owner_address, '朋友');
  assert.equal((await alice.call('/api/pets', pick)).data.revision, 1);
  assert.equal(
    (await alice.call('/api/pets', { revision: 0, action: 'select', id: 'dachshund' })).status,
    409,
  );
  assert.equal((await bob.call('/api/pets')).data.active.id, 'sheep');
  assert.equal(
    (
      await alice.call('/api/pets', {
        revision: 1,
        action: 'generate',
        id: randomUUID(),
        description: '一只海獭',
      })
    ).status,
    503,
  );
  assert.equal((await client(app).call('/api/pets')).status, 401);
  assert.equal((await alice.run({ text: '@absent 查询' })).status, 403);
});
test('original worker requests six base poses and six expressions, validates both atlases and scopes the artwork', async (t) => {
  const sheet = await readFile(join(root, 'core/pets/pet-presets/sheep-base.png'));
  let draws = 0;
  const base = await fakeProvider(t, async (path, body) => {
    draws++;
    if (draws === 1) {
      assert.equal(path, '/images/generations');
      assert.equal(body.size, '1536x1024');
    } else {
      assert.equal(path, '/images/edits');
      assert.ok(body.get('image').size > 1000);
    }
    return { data: [{ b64_json: sheet.toString('base64') }], usage: { total_tokens: 12 } };
  });
  const app = await workbench(t, { env: { DOT_IMAGE_BASE_URL: base, DOT_IMAGE_MODEL: 'test-image' } });
  const alice = await demo(app),
    other = await demo(app),
    id = randomUUID();
  const command = { action: 'generate', id, style: 'clay', description: '测试用的羊', revision: 0 };
  assert.equal((await alice.call('/api/pets', command)).status, 200);
  assert.equal((await alice.call('/api/pets', command)).status, 200);
  async function wait(which, phase) {
    for (let n = 0; n < 140; n++) {
      const data = (await alice.call('/api/pets')).data,
        pet = data[which];
      if (pet?.phase === phase) return data;
      assert.ok(!pet?.error, pet?.error);
      await new Promise((done) => setTimeout(done, 80));
    }
    assert.fail('timed out waiting for ' + phase);
  }
  const preview = await wait('draft', 'preview');
  assert.equal((await alice.call('/api/pets/assets/' + id + '/base')).status, 200);
  assert.equal((await other.call('/api/pets/assets/' + id + '/base')).status, 404);
  await alice.call('/api/pets', { action: 'select', revision: preview.revision, id });
  await wait('active', 'complete');
  assert.equal((await alice.call('/api/pets/assets/' + id + '/expressions')).status, 200);
  assert.equal(draws, 2);
});
test('a restarted portable host retains member sessions and rejects disabled guest access', async (t) => {
  const app = await workbench(t),
    guest = await demo(app);
  app.store.account('reader', 'Reader', 'member', 'test-member-pass', []);
  const member = client(app);
  await member.call('/api/login', { name: 'reader', secret: 'test-member-pass' });
  await member.call('/api/pets', { action: 'rename', revision: 0, name: '蓝蓝' });
  await app.close();
  const second = await workbench(t, { dataDir: app.settings.dataDir, demo: false });
  assert.equal((await fetch(second.url + '/api/pets', { headers: { cookie: guest.cookie } })).status, 401);
  const pet = await (await fetch(second.url + '/api/pets', { headers: { cookie: member.cookie } })).json();
  assert.equal(pet.active.name, '蓝蓝');
});
