import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createWorkbench } from '../src/server.js';
import { root } from '../src/config.js';

export async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'dot-workbench-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
export async function listen(server) {
  await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
  return 'http://127.0.0.1:' + server.address().port;
}
export async function workbench(t, extra = {}) {
  const dataDir = await temp(t);
  const settings = {
    dataDir,
    pluginDir: join(root, 'plugins'),
    demo: true,
    ...extra,
    env: { DOT_PYTHON: process.env.DOT_PYTHON, ...extra.env },
  };
  const app = await createWorkbench(settings);
  t.after(async () => {
    if (app.server.listening) await app.close();
  });
  return { ...app, settings, url: await listen(app.server) };
}
export function client(app) {
  let cookie = '';
  async function call(path, body) {
    const opts = { headers: { cookie } };
    if (body !== undefined)
      Object.assign(opts, {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const res = await fetch(app.url + path, opts);
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    const data = res.headers.get('content-type')?.includes('application/json')
      ? await res.json()
      : await res.arrayBuffer();
    return { status: res.status, data };
  }
  const run = (opts) => call('/api/runs', { requestId: randomUUID(), source: 'dot', ...opts });
  const view = (id) => call('/api/workspaces/' + id).then((res) => res.data.view);
  return {
    call,
    run,
    view,
    get cookie() {
      return cookie;
    },
  };
}
export async function demo(app) {
  const c = client(app);
  await c.call('/api/demo', {});
  return c;
}

export async function fakeProvider(t, handle) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const body = req.headers['content-type']?.startsWith('multipart/form-data')
      ? await new Response(raw, { headers: { 'content-type': req.headers['content-type'] } }).formData()
      : JSON.parse(raw);
    const json = await handle(req.url, body);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(json));
  });
  t.after(() => new Promise((done) => server.close(done)));
  return listen(server);
}
