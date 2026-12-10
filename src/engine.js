import { randomUUID } from 'node:crypto';
import { clean, digest, isObject, requireValue, RequestError } from './shared.js';
import { mention, route } from './router.js';

export function publicRun(row) {
  const { id, module, version, parent, action, source, prompt, status, answer, created } = row;
  return { id, module, version, parent, action, source, prompt, status, answer, created };
}

export function engine(store, registry, services) {
  const catalog = (owner) =>
    registry.ids
      .filter((id) => store.allows(owner, id))
      .map((id) => registry.get(id, store.pin(id)).manifest);
  function releaseFor(owner, id, parent) {
    requireValue(store.allows(owner, id), 403, '没有该模块的使用权限。');
    const run = parent && store.findRun(owner, parent);
    if (run) requireValue(run.module === id && run.status === 'done', 409, '当前任务与模块不匹配。');
    return registry.get(id, run?.version || store.pin(id));
  }
  function workspace(owner, id, parent) {
    const release = releaseFor(owner, id, parent);
    const { value } = store.state(owner, release);
    return {
      manifest: release.manifest,
      view: release.server.view(value, { imageEnabled: !!services.image }),
    };
  }
  async function execute(owner, body) {
    const {
      requestId,
      source,
      text = '',
      moduleId = null,
      actionId = null,
      fields = {},
      selection = [],
      parentRunId = null,
    } = body;
    requireValue(
      clean(requestId, 100) &&
        ['dot', 'page'].includes(source) &&
        typeof text === 'string' &&
        text.length <= 4000 &&
        isObject(fields) &&
        Array.isArray(selection) &&
        selection.length <= 64 &&
        selection.every((s) => clean(s, 120)) &&
        [moduleId, actionId, parentRunId].every((v) => v === null || clean(v, 100)),
      400,
      '无效的操作参数。',
    );
    requireValue(
      source === 'dot' ? text.trim() && !actionId : moduleId && actionId,
      400,
      '缺少任务文本或页面操作。',
    );
    const fingerprint = digest(
      JSON.stringify([source, text, moduleId, actionId, fields, selection, parentRunId]),
    );
    const old = store.existing(owner, requestId);
    if (old) {
      requireValue(old.fingerprint === fingerprint, 409, '请求编号已用于其他操作。');
      const stored = store.findRun(owner, old.id);
      requireValue(stored.status !== 'pending', 409, '相同请求正在执行。');
      return publicRun(stored);
    }
    const parent = parentRunId && store.findRun(owner, parentRunId);
    if (parent) requireValue(parent.module && parent.status === 'done', 409, '只能继续已完成的模块任务。');
    const pinned = parent && releaseFor(owner, parent.module, parentRunId);
    if (moduleId) requireValue(store.allows(owner, moduleId), 403, '没有该模块的使用权限。');
    const named = source === 'dot' && mention(text)?.[1].toLowerCase();
    if (named) requireValue(store.allows(owner, named), 403, '没有该模块的使用权限。');
    if (pinned && moduleId) requireValue(pinned.manifest.id === moduleId, 409, '当前任务与页面不匹配。');
    const id = store.reserve(
      owner,
      requestId,
      fingerprint,
      source,
      text,
      pinned?.manifest.id || named || moduleId,
      pinned?.manifest.version || null,
      parentRunId,
      actionId,
    );
    try {
      const visible = catalog(owner).map((m) => (pinned?.manifest.id === m.id ? pinned.manifest : m));
      const history = store
        .recent(owner)
        .filter((row) => row.status === 'done')
        .slice(-6)
        .map((row) => ({
          module: row.module,
          prompt: row.prompt.slice(0, 800),
          answer: row.answer.slice(0, 1200),
        }));
      const plan =
        source === 'page'
          ? { module: moduleId, action: actionId }
          : await route({
              text,
              current: moduleId,
              pinned: pinned?.manifest,
              catalog: visible,
              model: services.model,
              selection,
              history,
            });
      let release = null,
        rev = 0,
        result;
      const media = [];
      if (plan.answer) {
        release = plan.scope ? releaseFor(owner, plan.scope, parentRunId) : null;
        store.db
          .prepare('UPDATE runs SET module=?,version=? WHERE id=?')
          .run(plan.scope || null, release?.manifest.version || null, id);
        result = { text: plan.answer };
      } else {
        release = releaseFor(owner, plan.module, parentRunId);
        const { manifest, server } = release;
        requireValue(
          plan.action === '$open' || manifest.actions.some((a) => a.id === plan.action),
          400,
          '模块未声明此操作。',
        );
        store.db
          .prepare('UPDATE runs SET module=?,version=?,action=? WHERE id=?')
          .run(manifest.id, manifest.version, plan.action, id);
        const state = store.state(owner, release);
        rev = state.rev;
        if (plan.action === '$open') result = { text: '已打开' + manifest.title + '。' };
        else {
          const samePage = moduleId === manifest.id;
          result = await server.run({
            action: plan.action,
            text,
            fields: samePage ? fields : {},
            selection: samePage ? [...new Set(selection)] : [],
            state: state.value,
            parent: parent ? publicRun(parent) : null,
            model: services.model,
            image: services.image,
            savePng(bytes) {
              requireValue(
                bytes instanceof Uint8Array && bytes.length <= 6 * 1024 * 1024 && media.length === 0,
                400,
                '单次操作只接收一张 PNG，最大 6 MiB。',
              );
              const key = randomUUID();
              media.push({ id: key, bytes: Buffer.from(bytes) });
              return '/api/media/' + key;
            },
          });
        }
      }
      requireValue(result && clean(result.text, 24000), 500, '模块未返回有效的结果。');
      store.commit(id, owner, release, rev, result, media);
      return publicRun(store.findRun(owner, id));
    } catch (error) {
      store.failure(id, error instanceof RequestError ? error.message : '执行失败，请核对模块配置。');
      throw error;
    }
  }
  return { catalog, workspace, execute };
}
