import { modulePages } from '../core/master/module-contract.ts';
import { createMasterResponder, parseMasterRouting } from '../dist/core.mjs';
import { requireValue } from './shared.js';

export const mention = (text) => /^@([a-z][a-z0-9-]*)\b\s*/i.exec(text.trim());
const destinations = [
  ['home', /^(?:打开|返回|回到|去|进入)\s*(?:首页|工作台)[。！!]?$/],
  ['pets', /^(?:打开|看看|进入|去)\s*(?:我的)?宠物(?:工坊|工作室)?[。！!]?$/],
  ['history', /^(?:打开|查看|看看|进入)\s*(?:任务|对话|运行)?(?:记录|历史)[。！!]?$/],
];
export async function route({
  text,
  current,
  pinned,
  catalog,
  model,
  history,
  workspace,
  follow,
  pet,
  signal,
}) {
  const named = mention(text)?.[1]?.toLowerCase();
  const target = pinned || (named ? catalog.find((item) => item.id === named) : null);
  if (named) requireValue(target?.id === named, 403, '没有该模块的使用权限。');
  const available = target ? [target] : catalog;
  const input = {
    content: text,
    workspace,
    signal,
    module: current,
    messages: history,
    pet_name: pet.name,
    owner_address: pet.address,
    available_modules: available.map((item) => item.id),
    available_pages: [
      'home',
      'pets',
      'history',
      ...available.flatMap((item) => modulePages(item).map((page) => page.id)),
    ],
    module_descriptions: Object.fromEntries(
      available.map((item) => [
        item.id,
        {
          title: item.title,
          description: item.description,
          routing: item.routing,
          actions: item.actions.map((a) => [a.id, a.title]),
        },
      ]),
    ),
    ...(follow && { flow: follow.state, action_result: follow.result, previous_actions: follow.actions }),
  };
  const flowEnabled = workspace?.capabilities?.includes('master_workspace_flow_v1');
  function local(reply, targetPage, module, query) {
    const actions =
      targetPage && workspace && workspace.page !== targetPage
        ? [{ type: 'navigate', target: targetPage, value: '', ids: [] }]
        : [];
    return parseMasterRouting(
      JSON.stringify({
        reply,
        route: module || 'chat',
        intent: query ? 'execute' : 'discuss',
        ...(query && { query }),
        ...(actions.length && { ui_actions: actions }),
        ...(flowEnabled && {
          flow: {
            goal: text,
            status: actions.length && !query ? 'continue' : 'complete',
            authorization: 'none',
            authorization_quote: '',
            new_task: false,
          },
        }),
      }),
      input,
    );
  }
  let decision, explicitAction;
  if (follow?.result.status === 'failed') decision = local('页面反馈这一步未完成，已停止。');
  else if (target && !follow && (named || !model)) {
    const question = text.replace(mention(text)?.[0] || /^$/, '').trim();
    const action = target.actions.find((a) =>
      [a.id, a.title, ...a.keywords].some((word) => question.toLowerCase().includes(word.toLowerCase())),
    );
    if (!question || /^(?:打开|进入|open)$/.test(question))
      decision = local('打开' + target.title + '。', target.id, target.id);
    else {
      explicitAction = action?.id || target.defaultAction;
      decision = local('交给' + target.title + '。', target.id, target.id, question);
    }
  } else if (model) {
    const respond = createMasterResponder({
      resolve: async () => ({ model: { id: model.id } }),
      complete: model.respond,
    });
    decision = await respond(input);
  } else if (follow) decision = local('已完成页面操作。');
  else {
    const nav = destinations.find(([, pattern]) => pattern.test(text.trim()));
    decision =
      nav && workspace
        ? local('打开' + { home: '工作台', pets: '宠物工坊', history: '任务记录' }[nav[0]] + '。', nav[0])
        : local(
            '当前使用本地指令。可以说“打开宠物工坊”或“查看任务记录”。' +
              (catalog.length ? '已接入 ' + catalog.map((m) => '@' + m.id).join('、') + '。' : '') +
              '配置文本模型后，就可以自由对话。',
          );
  }
  const { routing, content, receipt } = decision;
  if (routing.route !== 'chat' && routing.intent === 'execute') {
    const release = available.find((item) => item.id === routing.route);
    requireValue(release, 403, '当前账号没有该模块。');
    return {
      module: release.id,
      action: explicitAction || release.defaultAction,
      query: routing.query,
      routing,
      receipt,
    };
  }
  return { answer: content, scope: routing.route !== 'chat' ? routing.route : null, routing, receipt };
}
