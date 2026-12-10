export const workspaceFlowCapability = 'master_workspace_flow_v1';
export const workspaceFlowLimit = 6;

export interface WorkspaceFlow {
  goal: string;
  status: 'continue' | 'needs_input' | 'complete' | 'cancelled';
  authorization: 'none' | 'prepare' | 'start';
  authorization_quote: string;
  new_task: boolean;
}

export interface WorkspaceFlowState {
  root_id: string;
  step: number;
  plan: WorkspaceFlow;
  created_task_id?: string;
}

export interface WorkspaceActionResult {
  reply_id: string;
  status: 'applied' | 'failed';
  detail: string;
}

export function isWorkspaceFlow(value: unknown): value is WorkspaceFlow {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (
    Object.keys(item).length === 5 &&
    typeof item.goal === 'string' &&
    item.goal.length <= 6000 &&
    ['continue', 'needs_input', 'complete', 'cancelled'].includes(String(item.status)) &&
    ['none', 'prepare', 'start'].includes(String(item.authorization)) &&
    typeof item.authorization_quote === 'string' &&
    item.authorization_quote.length <= 1000 &&
    typeof item.new_task === 'boolean'
  );
}

export function isWorkspaceActionResult(value: unknown): value is WorkspaceActionResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (
    Object.keys(item).length === 3 &&
    typeof item.reply_id === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(item.reply_id) &&
    ['applied', 'failed'].includes(String(item.status)) &&
    typeof item.detail === 'string' &&
    item.detail.length <= 2000
  );
}

export function validateWorkspaceFlow(
  routing: {
    route?: string;
    flow?: WorkspaceFlow;
    ui_actions?: { type: string; target: string; value: string; ids: string[] }[];
  },
  input: {
    workspace?: { capabilities?: string[] };
    content: string;
    flow?: WorkspaceFlowState;
    action_result?: WorkspaceActionResult;
    previous_actions?: { type: string; target: string; value: string; ids: string[] }[];
  },
): void {
  const flow = routing.flow;
  const enabled = input.workspace?.capabilities?.includes(workspaceFlowCapability);
  if (flow && (!enabled || !isWorkspaceFlow(flow))) throw new Error('连续任务格式或页面能力无效。');
  if (!enabled) return;
  if (!flow) throw new Error('连续任务缺少目标与执行状态。');
  const actions = routing.ui_actions ?? [];
  if (flow.status === 'continue' && (!flow.goal.trim() || !actions.length))
    throw new Error('继续执行必须提供目标和下一步动作。');
  const moduleNavigation =
    flow.status !== 'cancelled' &&
    Boolean(routing.route && routing.route !== 'chat') &&
    actions.length === 1 &&
    actions[0].type === 'navigate' &&
    actions[0].target === routing.route;
  if (flow.status !== 'continue' && actions.length && !moduleNavigation)
    throw new Error('已停止的目标不能继续操作页面。');
  if (input.action_result?.status === 'failed' && actions.length)
    throw new Error('失败后不能自动重复执行。');
  if (input.flow && input.flow.step >= workspaceFlowLimit && actions.length)
    throw new Error('连续操作已达到上限。');
  if (flow.authorization !== 'none') {
    const quote = flow.authorization_quote.trim();
    const current = !input.action_result && quote.length >= 2 && input.content.includes(quote);
    const inherited =
      input.flow?.plan.authorization === flow.authorization &&
      input.flow.plan.authorization_quote === quote;
    if (!quote || (!current && !inherited)) throw new Error('启动授权必须来自用户原话或当前未完成目标。');
  }
  if (
    flow.authorization === 'start' &&
    !input.action_result &&
    /(先别|先不|暂不|暂时不|不要|别|不用|不必|无需|不需要|不能)(再|继续|现在|立即|自动|帮我|给我|去|直接|\s)*(开始|启动|运行)|(只|仅)(要|先)?(填表|填写|保存|建草稿)|取消|算了|停下/.test(
      input.content,
    )
  )
    throw new Error('用户已要求暂不启动。');
  if (
    input.action_result?.status === 'applied' &&
    actions.length &&
    JSON.stringify(actions) === JSON.stringify(input.previous_actions)
  )
    throw new Error('页面没有进一步变化，已停止重复操作。');
}
