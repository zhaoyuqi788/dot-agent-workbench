import { parseModuleDescriptor } from '../core/master/module-contract.ts';
import { readFile, readdir, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { clean, compareVersions, identifier, isObject, requireValue, versionPattern } from './shared.js';

async function directories(path) {
  return (await readdir(path, { withFileTypes: true }))
    .filter((item) => item.isDirectory() && !item.name.startsWith('.'))
    .map((item) => item.name)
    .sort();
}
const keys = (value) => Array.isArray(value) && value.every((item) => clean(item, 90));

async function fingerprint(base) {
  const hash = createHash('sha256');
  async function walk(relative) {
    const path = resolve(base, relative);
    const entries = (await readdir(path, { withFileTypes: true })).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const name = relative ? relative + '/' + entry.name : entry.name;
      if (entry.isDirectory()) await walk(name);
      else {
        if (!entry.isFile()) throw new Error('Plugin files must be regular files: ' + name);
        const bytes = await readFile(resolve(base, name));
        hash.update(JSON.stringify([name, bytes.length])).update(bytes);
      }
    }
  }
  await walk('');
  return hash.digest('hex');
}

function check(m, id, version) {
  const fail = () => {
    throw new Error('Invalid plugin manifest: ' + id + '/' + version);
  };
  if (
    !isObject(m) ||
    m.protocol !== 1 ||
    !identifier.test(id) ||
    ['home', 'pets', 'history', 'chat', 'dialog', 'constructor', 'prototype'].includes(id) ||
    !versionPattern.test(version) ||
    m.id !== id ||
    m.version !== version ||
    !clean(m.title, 80) ||
    !clean(m.description, 300) ||
    !keys(m.keywords) ||
    !Array.isArray(m.actions) ||
    !m.actions.length
  )
    fail();
  const actions = new Set();
  for (const action of m.actions) {
    if (
      !isObject(action) ||
      !identifier.test(action.id) ||
      actions.has(action.id) ||
      !clean(action.title, 80) ||
      !keys(action.keywords)
    )
      fail();
    actions.add(action.id);
  }
  if (
    !actions.has(m.defaultAction) ||
    !Array.isArray(m.assets) ||
    !m.assets.includes('client.js') ||
    !m.assets.every(
      (s) =>
        typeof s === 'string' &&
        /^[a-z0-9][a-z0-9._-]*\.(js|css|png|webp|jpg)$/.test(s) &&
        s !== 'server.js',
    ) ||
    !Array.isArray(m.surfaces) ||
    !m.surfaces.every((s) => s === 'avatar')
  )
    fail();
  return m;
}

export async function loadRegistry(directory) {
  const modules = new Map();
  for (const id of await directories(directory)) {
    const versions = new Map();
    for (const version of await directories(resolve(directory, id))) {
      const base = await realpath(resolve(directory, id, version));
      const names = await readdir(base);
      const native = names.includes('module.json');
      const spec = JSON.parse(
        await readFile(resolve(base, native ? 'module.json' : 'manifest.json'), 'utf8'),
      );
      let manifest;
      if (native) {
        const description = parseModuleDescriptor(spec);
        if (
          description.id !== id ||
          description.version !== version ||
          description.slot !== 'workspace' ||
          ['history', 'pets', 'dialog'].includes(id) ||
          !versionPattern.test(version)
        )
          throw new Error('Invalid workspace release: ' + id + '/' + version);
        manifest = {
          ...description,
          native: true,
          keywords: [id, description.title],
          defaultAction: 'execute',
          actions: [{ id: 'execute', title: '执行', keywords: ['执行'] }],
          assets: ['page.js', 'page.css', ...(description.cover ? [description.cover] : [])],
        };
      } else manifest = check(spec, id, version);
      const files = new Map();
      for (const name of manifest.assets) {
        const path = await realpath(resolve(base, name));
        if (!path.startsWith(base + sep)) throw new Error('Asset outside plugin: ' + name);
        files.set(name, await readFile(path));
      }
      const entry = await import(pathToFileURL(resolve(base, native ? 'server.cjs' : 'server.js')).href);
      let server = entry;
      if (native) {
        const factory = entry.createModule || entry.default?.createModule;
        if (typeof factory !== 'function') throw new Error(id + ' must export createModule');
        const service = await factory({ version, releaseDir: base });
        if (typeof service.execute !== 'function') throw new Error(id + ' must provide execute');
        server = {
          initialState: () => ({}),
          view: () => ({}),
          close: () => service.close?.(),
          async run({ owner, requestId, text, originalText, signal }) {
            const result = await service.execute({
              owner,
              requestId,
              content: text,
              originalContent: originalText,
              signal,
            });
            requireValue(
              result &&
                clean(result.content, 20000) &&
                ['completed', 'needs_input', 'failed'].includes(result.status),
              502,
              '插件回执无效。',
            );
            requireValue(result.status !== 'failed', 502, result.content);
            return { text: result.content };
          },
        };
      } else
        for (const method of ['initialState', 'view', 'run']) {
          if (typeof server[method] !== 'function') throw new Error(id + ' must export ' + method);
        }
      versions.set(version, { manifest, server, files, fingerprint: await fingerprint(base) });
    }
    if (versions.size) modules.set(id, versions);
  }
  const ids = [...modules.keys()];
  function get(id, version) {
    const versions = modules.get(id);
    requireValue(versions, 404, '模块不存在。');
    const wanted = version || [...versions.keys()].sort(compareVersions).at(-1);
    const release = versions.get(wanted);
    requireValue(release, 409, '任务绑定的模块版本不可用。请恢复对应版本目录。');
    return release;
  }
  return { ids, get, versions: (id) => [...(modules.get(id)?.keys() || [])].sort(compareVersions) };
}
