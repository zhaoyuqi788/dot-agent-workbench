import { workspaceModule } from './module-contract.js';
import type { MasterRoutingDecision } from './types.js';
import { validateUiActions, type WorkspaceContext, type WorkspacePage } from './workspace-contract.js';

function pageModule(page: WorkspacePage): string {
  return workspaceModule(page) ?? 'chat';
}

export function routeMasterWorkspace(
  routing: MasterRoutingDecision | undefined,
  workspace: WorkspaceContext | undefined,
): MasterRoutingDecision | undefined {
  const actions = validateUiActions(routing?.ui_actions, workspace);
  if (routing?.flow && routing.intent === 'execute' && routing.route !== 'chat') {
    if (['needs_input', 'cancelled'].includes(routing.flow.status))
      throw new Error('等待补充或取消的目标不能发起查询。');
    if (actions.some((action) => action.type !== 'navigate')) throw new Error('查询与页面筛选请分步执行。');
    routing = { ...routing, flow: { ...routing.flow, status: 'complete' } };
  }
  if (!routing || !workspace || routing.route === 'chat' || routing.flow?.status === 'cancelled')
    return routing;
  const navigation = actions.find((action) => action.type === 'navigate');
  if (navigation) {
    if (pageModule(navigation.target as WorkspacePage) !== routing.route)
      throw new Error('页面去向与 Master 决定的业务模块不一致。');
    return routing;
  }
  if (pageModule(workspace.page) === routing.route) return routing;
  if (actions.length) throw new Error('请先进入 Master 选择的业务模块，再操作该页面。');
  return {
    ...routing,
    ui_actions: [{ type: 'navigate', target: routing.route, value: '', ids: [] }],
  };
}
