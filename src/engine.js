import { modulePages } from '../core/master/module-contract.ts';
import { randomUUID } from 'node:crypto';
import { clean, digest, isObject, requireValue, RequestError } from './shared.js';
import { isWorkspaceContext, WorkspaceError, failedMasterReplyReceipt } from '../dist/core.mjs';
import { continuation, loadPlan, publicPlan } from './dot-plans.js';
import { mention, route } from './router.js';

export function publicRun(row) {
  const { id, module, version, parent, action, source, prompt, status, answer, created } = row;
  return {
    id,
    module,
    version,
    parent,
    action,
    source,
    prompt,
    status,
    answer,
    created,
    ...(row.failure_receipt && { receipt: JSON.parse(row.failure_receipt) }),
  };
}

export function engine(store, registry, services, pets, changes) {
  const catalog = (owner) =>
    registry.ids
      .filter((id) => store.allows(owner, id))
      .map((id) => {
        const m = registry.get(id, store.pin(id)).manifest;
        return { slot: 'workspace', theme: 'blue', routing: m.description, ...m };
      });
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
  async function execute(owner, body, visit = null) {
    const {
      requestId: clientRequestId,
      source,
      text: submittedText = '',
      moduleId = null,
      actionId = null,
      fields = {},
      selection = [],
      parentRunId = null,
    } = body;
    const workspace = body.workspace;
    requireValue(!body.after || source === 'dot', 400, '继续操作只用于 DOT 对话。');
    requireValue(workspace === undefined || isWorkspaceContext(workspace), 400, '页面快照格式无效。');
    if (workspace)
      requireValue(
        [
          'home',
          'history',
          'pets',
          ...catalog(owner).flatMap((m) => modulePages(m).map((page) => page.id)),
        ].includes(workspace.page),
        403,
        '当前账号不能访问这张页面。',
      );
    const follow = body.after ? continuation(store, owner, body.after, workspace) : null;
    const text = follow ? follow.text : submittedText;
    const requestId = follow ? 'follow:' + body.after : clientRequestId;
    requireValue(!String(clientRequestId).startsWith('follow:'), 400, '请求编号无效。');
    requireValue(
      clean(requestId, 100) &&
        ['dot', 'page'].includes(source) &&
        typeof text === 'string' &&
        text.length <= 60000 &&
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
      JSON.stringify([
        source,
        text,
        moduleId,
        actionId,
        fields,
        selection,
        parentRunId,
        workspace,
        body.after,
        body.expectedVersion,
      ]),
    );
    const old = store.existing(owner, requestId);
    if (old) {
      requireValue(old.fingerprint === fingerprint, 409, '请求编号已用于其他操作。');
      const stored = store.findRun(owner, old.id);
      requireValue(stored.status !== 'pending', 409, '相同请求正在执行。');
      return { ...publicRun(stored), plan: publicPlan(loadPlan(store, owner, stored.id)) };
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
      visit,
      workspace?.session_id || null,
    );
    try {
      if (source === 'page' && body.expectedVersion)
        requireValue(
          releaseFor(owner, moduleId, parentRunId).manifest.version === body.expectedVersion,
          409,
          '模块版本已经更新，请重新打开页面。',
        );
      const visible = catalog(owner).map((m) => (pinned?.manifest.id === m.id ? pinned.manifest : m));
      const history = store
        .recent(owner)
        .filter((row) => row.status === 'done' && !row.followup)
        .flatMap((row) => [
          { role: 'user', content: row.prompt, created_at: new Date(row.created).toISOString() },
          { role: 'assistant', content: row.answer, created_at: new Date(row.created).toISOString() },
        ])
        .slice(-20);
      const plan =
        source === 'page'
          ? { module: moduleId, action: actionId }
          : await route({
              text,
              current: moduleId,
              pinned: pinned?.manifest,
              catalog: visible,
              model:
                services.models.find(
                  (m) =>
                    m.id ===
                    store.db.prepare('SELECT model FROM model_preferences WHERE owner=?').get(owner)?.model,
                ) || services.model,
              history,
              workspace,
              follow,
              signal: AbortSignal.timeout(45000),
              pet: { name: pets.name(owner), address: pets.ownerAddress(owner) },
            });
      if (plan.receipt)
        store.db
          .prepare(
            'INSERT INTO ops_run_meta(run_id,model_receipt) VALUES(?,?) ON CONFLICT(run_id) DO UPDATE SET model_receipt=excluded.model_receipt',
          )
          .run(id, JSON.stringify(plan.receipt));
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
          store.db
            .prepare(
              'INSERT INTO ops_run_meta(run_id,plugin_started) VALUES(?,?) ON CONFLICT(run_id) DO UPDATE SET plugin_started=excluded.plugin_started',
            )
            .run(id, Date.now());
          result = await server.run({
            owner,
            requestId: id,
            signal: AbortSignal.timeout(90000),
            originalText: text,
            action: plan.action,
            text: plan.query || text,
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
      const dot = plan.routing
        ? {
            root: follow?.state.root_id || id,
            step: (follow?.state.step || 0) + 1,
            session: workspace?.session_id || null,
            revision: workspace?.revision ?? null,
            routing: plan.routing,
            receipt: plan.receipt,
          }
        : null;
      store.commit(id, owner, release, rev, result, media, dot);
      changes.record(owner, new Set([id]));
      changes.notify(owner);
      return { ...publicRun(store.findRun(owner, id)), plan: publicPlan(loadPlan(store, owner, id)) };
    } catch (error) {
      const failureReceipt = failedMasterReplyReceipt(error);
      if (failureReceipt)
        store.db
          .prepare('INSERT OR REPLACE INTO reply_failures VALUES(?,?)')
          .run(id, JSON.stringify(failureReceipt));
      store.failure(
        id,
        error instanceof RequestError || error instanceof WorkspaceError
          ? error.message
          : '执行失败，请核对模块配置。',
      );
      changes.record(owner, new Set([id]));
      changes.notify(owner);
      throw error;
    }
  }
  return { catalog, workspace, execute };
}
