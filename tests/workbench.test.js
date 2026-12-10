import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { client, demo, workbench, fakeProvider } from './harness.js';

test('DOT and the page execute one selection and preserve the exact evidence', async (t) => {
  const app = await workbench(t);
  const dot = await demo(app),
    page = await demo(app);
  const selection = ['F01', 'F04', 'F06'];
  const a = await dot.run({ moduleId: 'feedback', text: '把这三条反馈归类并附上原话', selection });
  const b = await page.run({ source: 'page', moduleId: 'feedback', actionId: 'summarize', selection });
  assert.equal(a.status, 200);
  assert.equal(b.data.answer, a.data.answer);
  assert.deepEqual((await dot.view('feedback')).report, (await page.view('feedback')).report);
  const { notes, report } = await dot.view('feedback');
  for (const group of report.themes)
    assert.equal(notes.find((n) => n.id === group.source).quote, group.quote);
  assert.equal((await dot.call('/api/runs/' + b.data.id)).status, 404);
  assert.equal(
    (await dot.run({ moduleId: 'feedback', text: '整理反馈', selection: ['removed'] })).status,
    400,
  );
});

test('idempotent requests, explicit activation, independent accounts and persisted sessions', async (t) => {
  const app = await workbench(t),
    alice = await demo(app),
    bob = await demo(app);
  const request = { requestId: randomUUID(), text: '@pets 生成一只名叫青禾的薄荷兔子' };
  const first = await alice.run(request);
  assert.equal(first.status, 200);
  const repeat = await alice.run(request);
  assert.equal(repeat.data.id, first.data.id);
  assert.equal((await alice.run({ ...request, text: '另一项任务' })).status, 409);
  let pets = await alice.view('pets');
  assert.equal(pets.active.name, '栗栗');
  assert.equal(pets.designs.length, 2);
  assert.deepEqual(
    [pets.designs[1].name, pets.designs[1].species, pets.designs[1].color],
    ['青禾', 'rabbit', 'mint'],
  );
  await alice.run({
    source: 'page',
    moduleId: 'pets',
    actionId: 'activate',
    fields: { designId: pets.designs[1].id },
  });
  assert.equal((await alice.view('pets')).active.name, '青禾');
  assert.equal((await bob.view('pets')).active.name, '栗栗');
  assert.equal(
    (
      await bob.run({
        source: 'page',
        moduleId: 'pets',
        actionId: 'activate',
        fields: { designId: pets.designs[1].id },
      })
    ).status,
    400,
  );
  const cookie = alice.cookie;
  await app.close();
  const restarted = await workbench(t, app.settings);
  const res = await fetch(restarted.url + '/api/workspaces/pets', { headers: { cookie } });
  assert.equal((await res.json()).view.active.name, '青禾');
});

test('member grants govern routing, assets, workspace, receipts and history', async (t) => {
  const app = await workbench(t, { demo: false }),
    c = client(app);
  app.store.account('reader', 'Reader', 'member', 'example-test-credential', ['feedback']);
  assert.equal((await c.call('/api/demo', {})).status, 403);
  assert.equal((await c.call('/api/workbench')).status, 401);
  assert.equal((await c.call('/api/login', { name: 'reader', secret: 'wrong' })).status, 401);
  assert.equal(
    (await c.call('/api/login', { name: 'reader', secret: 'example-test-credential' })).status,
    200,
  );
  const run = await c.run({ moduleId: 'feedback', text: '归类反馈' });
  assert.equal(run.status, 200);
  assert.deepEqual(
    (await c.call('/api/workbench')).data.modules.map((m) => m.id),
    ['feedback'],
  );
  assert.equal((await c.run({ text: '@pets 查看' })).status, 403);
  assert.equal((await c.call('/plugins/pets/1.0.0/client.js')).status, 403);
  app.store.db.prepare('DELETE FROM grants WHERE owner=? AND module=?').run('reader', 'feedback');
  assert.equal((await c.call('/api/workspaces/feedback')).status, 403);
  assert.equal((await c.call('/api/runs/' + run.data.id)).status, 404);
  assert.deepEqual((await c.call('/api/workbench')).data.history, []);
});

test('configured text model can route a natural-language request and cannot select undeclared actions', async (t) => {
  let invalid = false;
  const base = await fakeProvider(t, (path, body) => {
    assert.equal(path, '/v1/chat/completions');
    assert.equal(body.model, 'test-text');
    const options = JSON.parse(body.messages[1].content).options;
    assert.ok(options.some((m) => m.id === 'feedback'));
    return {
      choices: [
        {
          message: {
            content: JSON.stringify({ module: 'feedback', action: invalid ? 'unknown' : 'summarize' }),
          },
        },
      ],
    };
  });
  const app = await workbench(t, {
      env: { DOT_MODEL_NAME: 'test-text', DOT_MODEL_BASE_URL: base + '/v1' },
    }),
    c = await demo(app);
  assert.equal(
    (await c.run({ text: 'What patterns do you see?', moduleId: 'feedback', selection: ['F03'] })).data
      .action,
    'summarize',
  );
  invalid = true;
  assert.equal((await c.run({ text: 'Try again', moduleId: 'feedback' })).status, 502);
});

test('opt-in image adapter saves private media with the design in one transaction', async (t) => {
  const pixel =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5rW1cAAAAASUVORK5CYII=';
  let calls = 0;
  const base = await fakeProvider(t, (path, payload) => {
    calls++;
    if (path === '/v1/images/edits') {
      assert.equal(payload.get('model'), 'test-image');
      assert.equal(payload.get('image').type, 'image/png');
    } else {
      assert.equal(path, '/v1/images/generations');
      assert.equal(payload.model, 'test-image');
    }
    return { data: [{ b64_json: pixel }] };
  });
  const app = await workbench(t, {
    env: { DOT_IMAGE_MODEL: 'test-image', DOT_IMAGE_BASE_URL: base + '/v1' },
  });
  const a = await demo(app),
    b = await demo(app);
  assert.equal((await a.view('pets')).imageEnabled, true);
  await a.run({ text: '@pets 设计一只小熊' });
  assert.equal(calls, 0);
  const run = await a.run({
    source: 'page',
    moduleId: 'pets',
    actionId: 'design',
    fields: { renderer: 'image', name: '阿圆', brief: '一只看书的小熊' },
  });
  assert.equal(run.status, 200);
  assert.equal(calls, 1);
  const image = (await a.view('pets')).designs.at(-1).imageUrl;
  assert.equal((await a.call(image)).status, 200);
  assert.equal((await b.call(image)).status, 404);
  const edit = await a.run({
    source: 'page',
    moduleId: 'pets',
    actionId: 'design',
    fields: { renderer: 'image', artStyle: 'clay', brief: '圆耳朵的小熊', referencePng: pixel },
  });
  assert.equal(edit.status, 200);
  assert.equal(calls, 2);
  assert.equal((await a.view('pets')).designs.at(-1).artStyle, 'clay');
});

test('turning demo access off invalidates an existing demo session', async (t) => {
  const app = await workbench(t),
    guest = await demo(app);
  await app.close();
  const locked = await workbench(t, { ...app.settings, demo: false });
  assert.equal(
    (await fetch(locked.url + '/api/workbench', { headers: { cookie: guest.cookie } })).status,
    401,
  );
});

test('a model-backed subagent receives selected evidence and cannot overwrite a concurrent edit', async (t) => {
  const started = Promise.withResolvers(),
    proceed = Promise.withResolvers();
  const base = await fakeProvider(t, async (_path, payload) => {
    const notes = JSON.parse(payload.messages[1].content).notes;
    assert.deepEqual(
      notes.map((row) => row.id),
      ['F02'],
    );
    started.resolve();
    await proceed.promise;
    return { choices: [{ message: { content: 'F02 希望导出后保留勾选框。' } }] };
  });
  const app = await workbench(t, { env: { DOT_MODEL_BASE_URL: base, DOT_MODEL_NAME: 'test' } });
  const c = await demo(app);
  const ask = {
    requestId: randomUUID(),
    moduleId: 'feedback',
    text: '@feedback 追问：导出哪里需要改进？',
    selection: ['F02'],
  };
  const pending = c.run(ask);
  await started.promise;
  try {
    assert.equal((await c.run(ask)).status, 409);
    assert.equal((await c.run({ moduleId: 'feedback', text: '归类反馈', selection: ['F03'] })).status, 200);
  } finally {
    proceed.resolve();
  }
  assert.equal((await pending).status, 409);
  assert.equal((await c.view('feedback')).report.themes[0].source, 'F03');
  assert.equal((await c.view('feedback')).followup, null);
  assert.equal((await c.run({ ...ask, requestId: randomUUID() })).status, 200);
  assert.equal((await c.view('feedback')).followup.answer, 'F02 希望导出后保留勾选框。');
});
