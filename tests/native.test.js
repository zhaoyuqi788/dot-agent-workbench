import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeFixture } from './native-fixture.js';
import { demo, temp, workbench } from './harness.js';

test('a native module.json package registers real pages and executes the original createModule contract', async (t) => {
  const dir = await temp(t);
  await nativeFixture(dir);
  const app = await workbench(t, { pluginDir: dir }),
    a = await demo(app);
  const m = (await a.call('/api/workbench')).data.modules[0];
  assert.equal(m.native, true);
  assert.equal(m.pages[0].id, 'journal_new');
  const result = await a.run({ text: '@journal 读一条便笺' });
  assert.equal(result.data.answer, '1.0.0 读一条便笺');
  assert.equal((await a.call('/api/module-releases/journal/1.0.0/page.js')).status, 200);
  assert.equal((await a.call('/api/module-releases/journal/1.0.0/server.cjs')).status, 404);
  assert.equal(
    (
      await a.run({
        source: 'page',
        moduleId: 'journal',
        actionId: 'execute',
        expectedVersion: '2.0.0',
        text: '读',
      })
    ).status,
    409,
  );
});
