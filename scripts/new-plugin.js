import { mkdir, writeFile, mkdtemp, rename, rm, lstat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { config } from '../src/config.js';
import { identifier } from '../src/shared.js';

const [id, title = id] = process.argv.slice(2);
if (
  !id ||
  !identifier.test(id) ||
  ['chat', 'home', 'dialog', 'pets', 'history', 'constructor', 'prototype'].includes(id) ||
  !title?.trim() ||
  title.length > 80
) {
  console.error('Usage: npm run plugin:new -- <lowercase-id> [title]');
  process.exit(1);
}
const { pluginDir } = config();
await mkdir(pluginDir, { recursive: true });
const destination = resolve(pluginDir, id);
try {
  await lstat(destination);
  console.error('插件目录已存在。');
  process.exit(1);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const temporary = await mkdtemp(join(pluginDir, '.new-'));
try {
  const version = '1.0.0',
    dir = join(temporary, version);
  await mkdir(dir);
  const manifest = {
    protocol: 1,
    id,
    version,
    title,
    description: '保存一条笔记，并在页面查看。',
    keywords: [id, title],
    defaultAction: 'save',
    actions: [{ id: 'save', title: '保存笔记', keywords: ['保存', '记录', 'save'] }],
    assets: ['client.js'],
    surfaces: [],
  };
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await writeFile(
    join(dir, 'server.js'),
    `export const initialState = () => ({ notes: [] });
export const view = state => state;
export function run({ state, fields, text }) {
  const note = String(fields.note || text).trim().slice(0, 2000);
  if (!note) return { text: '请输入要保存的笔记。' };
  return { text: '已保存：' + note, state: { notes: [...state.notes, note].slice(-50) } };
}
`,
  );
  await writeFile(
    join(dir, 'client.js'),
    `import { h, button, field } from '/ui.js';

export function mount(root, ctx) {
  const note = h('input', { placeholder: '写一条笔记', 'data-dot-field':'note' });
  ctx.context(() => ({note:note.value}));
  root.append(h('header', { class: 'page-head' }, h('h1', {}, ctx.manifest.title)),
    field('新笔记', note), button('保存笔记', () => ctx.run('save', { note: note.value }, note.value)),
    h('ul', {}, ...ctx.view.notes.map(line => h('li', {}, line))));
}
`,
  );
  await rename(temporary, destination);
  console.log('Created plugins/' + id + '/' + version + '. Restart the workbench to load it.');
} finally {
  await rm(temporary, { recursive: true, force: true });
}
