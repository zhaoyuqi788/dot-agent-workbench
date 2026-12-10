import { clean, requireValue } from './shared.js';

const fold = (value) => value.toLowerCase();
export const mention = (text) => /^@([a-z][a-z0-9-]*)\b\s*/i.exec(text.trim());
function match(items, text, extra = () => []) {
  const ranked = items
    .map((item) => ({
      item,
      score: Math.max(
        0,
        ...[...item.keywords, ...extra(item)]
          .filter((word) => text.includes(fold(word)))
          .map((word) => word.length),
      ),
    }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.item;
}

export async function route({ text, current, pinned, catalog, model, selection, history }) {
  const line = text.trim(),
    lower = fold(line);
  const byId = (id) => catalog.find((m) => m.id === id);
  const explicit = mention(line);
  const targetId = explicit && fold(explicit[1]);
  if (targetId) requireValue(byId(targetId), 403, '没有该模块的使用权限。');
  if (pinned && targetId) requireValue(pinned.id === targetId, 409, '当前任务绑定了其他模块。');
  const target = pinned || (targetId ? byId(targetId) : match(catalog, lower, (m) => [m.id, m.title]));
  const candidate = target || byId(current);
  const actionText = fold(explicit ? line.slice(explicit[0].length) : line);
  if (candidate) {
    const action = match(candidate.actions, actionText, (a) => [a.id, a.title]);
    if (action) return { module: candidate.id, action: action.id };
    if (target && /^(打开|进入|切换到?|open|show)\s*/i.test(actionText))
      return { module: target.id, action: '$open' };
    if (target && (!model || !actionText)) return { module: target.id, action: target.defaultAction };
  }
  if (model) {
    const options = (pinned || target ? [candidate] : catalog).map((m) => ({
      id: m.id,
      purpose: m.description,
      actions: m.actions.map((a) => [a.id, a.title]),
    }));
    const plan = await model.complete([
      {
        role: 'system',
        content:
          'You are DOT, a workbench assistant. Reply in the user language. Return one JSON object. To run an allowed action use {"module":"id","action":"id"}. To answer or clarify use {"answer":"text"}. You can use $open for navigation. Never claim an action has executed.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          message: line,
          current: candidate?.id || null,
          selectionCount: selection.length,
          recent: history
            .filter((row) => row.module === (candidate?.id || null))
            .map((row) => [row.prompt, row.answer]),
          options,
        }),
      },
    ]);
    let parsed;
    try {
      parsed = JSON.parse(plan.replace(/^```(?:json)?\s*|\s*```$/gi, ''));
    } catch {}
    requireValue(parsed && typeof parsed === 'object', 502, '模型未返回有效的路由方案。');
    if (clean(parsed.answer, 12000)) return { answer: parsed.answer, scope: candidate?.id };
    const allowed = options.find((m) => m.id === parsed.module);
    requireValue(
      allowed && (parsed.action === '$open' || allowed.actions.some(([id]) => id === parsed.action)),
      502,
      '模型返回了未登记的操作。',
    );
    return { module: allowed.id, action: parsed.action };
  }
  if (pinned) return { module: pinned.id, action: pinned.defaultAction };
  return {
    answer: catalog.length
      ? '可以使用 ' +
        catalog.map((m) => '@' + m.id + '（' + m.title + '）').join('、') +
        '。在模块名后写下操作，或点击右侧页面的按钮。'
      : '当前账号还没有可用模块。',
  };
}
