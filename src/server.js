import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { root } from './config.js';
import { openStore } from './store.js';
import { loadRegistry } from './registry.js';
import { engine, publicRun } from './engine.js';
import { providers } from './providers.js';
import { isObject, clean, requireValue, RequestError } from './shared.js';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
};
const webFiles = new Set(['index.html', 'app.js', 'ui.js', 'styles.css']);
async function payload(req) {
  requireValue(
    req.headers['content-type']?.split(';')[0] === 'application/json',
    415,
    '请使用 JSON 请求。',
  );
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    requireValue(size <= 1024 * 1024, 413, '请求超过大小限制。');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString());
    if (isObject(data)) return data;
  } catch {}
  throw new RequestError(400, 'JSON 请求格式错误。');
}
function json(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}
export async function createWorkbench(settings) {
  const registry = await loadRegistry(settings.pluginDir);
  const services = providers(settings.env);
  const store = openStore(settings.dataDir);
  const app = engine(store, registry, services);
  try {
    store.tx(() => {
      for (const id of registry.ids)
        for (const version of registry.versions(id)) {
          const hash = registry.get(id, version).fingerprint;
          const old = store.db
            .prepare('SELECT hash FROM installed WHERE module=? AND version=?')
            .get(id, version);
          if (old && old.hash !== hash)
            throw new Error(
              'Installed plugin changed: ' +
                id +
                '@' +
                version +
                '. Restore the original and use a new version for changes.',
            );
          store.db.prepare('INSERT OR IGNORE INTO installed VALUES (?,?,?)').run(id, version, hash);
        }
    });
  } catch (error) {
    store.close();
    throw error;
  }
  store.recover();
  if (settings.demo)
    store.tx(() => {
      const grantDemo = store.db.prepare(
        "INSERT OR IGNORE INTO grants SELECT id,? FROM accounts WHERE kind='demo'",
      );
      for (const id of registry.ids) grantDemo.run(id);
    });
  const cookieName = settings.development ? 'dot_dev_session' : 'dot_session';
  const sessionPattern = new RegExp('(?:^|;\\s*)' + cookieName + '=([\\w-]+)');
  const cookie = (key, age = 14 * 86400) =>
    cookieName +
    '=' +
    key +
    '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' +
    age +
    (settings.secureCookie ? '; Secure' : '');
  const server = createServer(async (req, res) => {
    res.setHeader('cache-control', 'no-store');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader(
      'content-security-policy',
      "default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    );
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      const method = req.method;
      requireValue(method === 'GET' || method === 'POST', 405, '不支持此方法。');
      if (method === 'POST') {
        const origin = req.headers.origin;
        requireValue(
          req.headers['sec-fetch-site'] !== 'cross-site' &&
            (!origin || new URL(origin).host === req.headers.host),
          403,
          '跨站写入已拒绝。',
        );
      }
      const key = sessionPattern.exec(req.headers.cookie || '')?.[1];
      const identity = store.identity(key);
      const account = identity?.kind === 'demo' && !settings.demo ? null : identity;
      const sendFile = async (file) => {
        const data = await readFile(file);
        res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
        res.end(data);
      };
      if (method === 'GET' && (path === '/' || webFiles.has(path.slice(1)))) {
        return await sendFile(resolve(root, 'web', path === '/' ? 'index.html' : path.slice(1)));
      }
      if (method === 'GET' && path === '/api/session')
        return json(res, 200, { account: account || null, demo: settings.demo });
      if (method === 'POST' && path === '/api/login') {
        const { name, secret } = await payload(req);
        requireValue(clean(name, 80) && clean(secret, 180), 400, '请输入账号和访问密钥。');
        const next = store.authenticate(name, secret);
        store.revokeSession(key);
        res.setHeader('set-cookie', cookie(next));
        return json(res, 200, { ok: true });
      }
      if (method === 'POST' && path === '/api/demo') {
        await payload(req);
        requireValue(settings.demo, 403, '此工作台仅允许成员登录。');
        if (!account) {
          const user = store.account(randomUUID(), '体验空间', 'demo', null, registry.ids);
          res.setHeader('set-cookie', cookie(store.session(user.id)));
        }
        return json(res, 200, { ok: true });
      }
      if (method === 'POST' && path === '/api/logout') {
        await payload(req);
        store.revokeSession(key);
        res.setHeader('set-cookie', cookie('', 0));
        return json(res, 200, { ok: true });
      }
      requireValue(account, 401, '需要登录工作台。');
      const owner = account.id;
      if (method === 'GET' && path === '/api/workbench')
        return json(res, 200, {
          account,
          modules: app.catalog(owner),
          history: store.recent(owner),
          modelEnabled: !!services.model,
        });
      if (method === 'POST' && path === '/api/runs')
        return json(res, 200, await app.execute(owner, await payload(req)));
      const parts = path.split('/');
      if (method === 'GET' && parts.length === 4 && parts[1] === 'api') {
        if (parts[2] === 'workspaces')
          return json(res, 200, app.workspace(owner, parts[3], url.searchParams.get('run')));
        if (parts[2] === 'runs') return json(res, 200, publicRun(store.findRun(owner, parts[3])));
        if (parts[2] === 'media') {
          const row = store.db
            .prepare('SELECT module,png FROM media WHERE owner=? AND id=?')
            .get(owner, parts[3]);
          requireValue(row && store.allows(owner, row.module), 404, '图片不存在。');
          res.writeHead(200, { 'content-type': 'image/png' });
          return res.end(row.png);
        }
      }
      if (method === 'GET' && parts.length === 5 && parts[1] === 'plugins') {
        requireValue(store.allows(owner, parts[2]), 403, '没有该模块的使用权限。');
        const bytes = registry.get(parts[2], parts[3]).files.get(parts[4]);
        requireValue(bytes, 404, '资源不存在。');
        res.writeHead(200, { 'content-type': types[extname(parts[4])] });
        return res.end(bytes);
      }
      throw new RequestError(404, '入口不存在。');
    } catch (error) {
      const status = error instanceof RequestError ? error.status : 500;
      if (status === 500) console.error('[workbench]', error.name, 'while processing request');
      if (!res.headersSent)
        json(res, status, { error: error instanceof RequestError ? error.message : '工作台执行失败。' });
      else res.end();
    }
  });
  return {
    server,
    registry,
    store,
    close: async () => {
      if (server.listening) await new Promise((done) => server.close(done));
      store.close();
    },
  };
}
