import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { root } from '../src/config.js';
import { temp, workbench, demo } from './harness.js';

test('a scaffolded third-party plugin runs, upgrades, rolls back and continues a task on its pinned version', async (t) => {
  const dir = await temp(t);
  const env = { ...process.env, DOT_PLUGINS_DIR: dir, DOT_DATA_DIR: join(await temp(t), 'state') };
  const cli = (...args) => execFileSync(process.execPath, args, { cwd: root, env, stdio: 'pipe' });
  cli('scripts/new-plugin.js', 'notes', '随手记');
  assert.throws(() => cli('scripts/new-plugin.js', 'notes'));
  const from = join(dir, 'notes', '1.0.0'),
    to = join(dir, 'notes', '2.0.0');
  await cp(from, to, { recursive: true });
  const manifest = JSON.parse(await readFile(join(to, 'manifest.json'), 'utf8'));
  await writeFile(join(to, 'manifest.json'), JSON.stringify({ ...manifest, version: '2.0.0' }));
  cli('scripts/admin.js', 'activate', 'notes', '1.0.0');
  const app = await workbench(t, { dataDir: env.DOT_DATA_DIR, pluginDir: dir }),
    c = await demo(app);
  let run = await c.run({ moduleId: 'notes', text: '@notes 保存第一条' });
  assert.equal(run.status, 200);
  const original = run.data.id;
  assert.equal(run.data.version, '1.0.0');
  cli('scripts/admin.js', 'activate', 'notes', '2.0.0');
  assert.equal((await c.call('/api/workspaces/notes')).data.manifest.version, '2.0.0');
  assert.equal((await c.view('notes')).notes.length, 0);
  run = await c.run({
    moduleId: 'notes',
    source: 'page',
    actionId: 'save',
    fields: { note: '继续旧任务' },
    parentRunId: original,
  });
  assert.equal(run.data.version, '1.0.0');
  assert.equal(run.data.parent, original);
  assert.equal((await c.call('/api/workspaces/notes?run=' + original)).data.view.notes.length, 2);
  cli('scripts/admin.js', 'activate', 'notes', '1.0.0');
  assert.equal((await c.view('notes')).notes.at(-1), '继续旧任务');
  await app.close();
  await writeFile(join(from, 'client.js'), 'export function mount() {}');
  await assert.rejects(
    () => workbench(t, { dataDir: env.DOT_DATA_DIR, pluginDir: dir }),
    /Installed plugin changed/,
  );
});
