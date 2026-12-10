import type { ModuleDescriptor } from '../../../core/master/module-contract';
import type { WorkspaceContext, UiAction } from '../../../core/master/workspace-contract';
export type Run = {
  id: string;
  prompt: string;
  answer: string;
  source: string;
  status: string;
  created: number;
  module?: string;
  version?: string;
  followup?: boolean | number;
  plan?: any;
};
export type Manifest = ModuleDescriptor & { native?: boolean; assets: string[] };
export type State = {
  modules: Manifest[];
  history: Run[];
  account: { id: string; label: string };
  modelName: string | null;
};
export type PluginBridge = {
  fields: (message: string) => Record<string, unknown>;
  selection: string[];
  select?: (ids: string[]) => void;
  ready: boolean;
};
export function readPage(
  page: string,
  session: string,
  revision: number,
  bridge: PluginBridge,
): WorkspaceContext {
  const root = document.querySelector('.wb-page');
  const locked = Boolean(document.querySelector('dialog[open]'));
  const controls = locked
    ? []
    : [...(root?.querySelectorAll<HTMLElement>('[data-dot-control]') || [])]
        .filter(
          (el) =>
            el.getClientRects().length && !el.matches(':disabled,input[type=password],input[type=file]'),
        )
        .slice(0, 80);
  const fields: Record<string, string> = {};
  for (const field of locked
    ? []
    : root?.querySelectorAll<HTMLInputElement>(
        'input[data-dot-field]:not([type=password]):not([type=file]),textarea[data-dot-field]',
      ) || []) {
    const key = field.dataset.dotField || '';
    if (/^[a-z_]{1,40}$/.test(key) && !field.disabled && field.getClientRects().length)
      fields[key] = field.value.slice(0, 6000);
  }
  const rows = locked
    ? []
    : [...(root?.querySelectorAll<HTMLElement>('[data-dot-row]') || [])]
        .filter((el) => el.getClientRects().length)
        .slice(0, 50);
  return {
    version: 'workspace.v1',
    capabilities: ['master_workspace_flow_v1'],
    session_id: session,
    revision,
    page,
    task_id: null,
    fields,
    filters: {},
    selected_ids: bridge.selection.slice(0, 200),
    visible_rows: rows.map((el) => ({
      id: el.dataset.dotRow!.slice(0, 120),
      label: (el.textContent || '').slice(0, 200),
      summary: '',
    })),
    page_summary: (root?.querySelector('h1')?.textContent || '').slice(0, 1000),
    controls: controls.map((el, i) => {
      el.dataset.dotId = 'control-' + i;
      const isInput = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      const select = el instanceof HTMLSelectElement;
      return {
        id: 'control-' + i,
        label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 300),
        kind: select ? 'select' : isInput ? 'input' : 'button',
        value: select || isInput ? el.value.slice(0, 6000) : '',
        options: select ? [...el.options].map((o) => o.value.slice(0, 200)).slice(0, 100) : [],
      };
    }),
    ready: !locked && bridge.ready,
  };
}
export function applyPageAction(action: UiAction, open: (id: string) => void, bridge: PluginBridge) {
  if (action.type === 'navigate') return open(action.target);
  if (document.querySelector('dialog[open]')) throw new Error('请先关闭当前弹窗。');
  if (action.type === 'select') {
    const rows = [...document.querySelectorAll<HTMLElement>('.wb-page [data-dot-row]')].filter(
      (el) => el.getClientRects().length,
    );
    if (action.ids.some((id) => !rows.some((el) => el.dataset.dotRow === id)))
      throw new Error('已选项目不在当前页面。');
    for (const row of rows) {
      const box =
        row instanceof HTMLInputElement && row.type === 'checkbox'
          ? row
          : row.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (box && !box.disabled && box.checked !== action.ids.includes(row.dataset.dotRow!)) box.click();
    }
    bridge.selection = [...action.ids];
    bridge.select?.(action.ids);
    return;
  }
  const key = action.type === 'set_field' ? 'data-dot-field' : 'data-dot-id';
  const node = document.querySelector<HTMLElement>(
    '.wb-page [' + key + '="' + CSS.escape(action.target) + '"]',
  );
  if (
    !node ||
    !node.isConnected ||
    !node.getClientRects().length ||
    node.matches(':disabled,[readonly],input[type=password],input[type=file]')
  )
    throw new Error('页面控件已经变化。');
  if (
    node instanceof HTMLInputElement ||
    node instanceof HTMLTextAreaElement ||
    node instanceof HTMLSelectElement
  ) {
    const proto = Object.getPrototypeOf(node);
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(node, action.value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  } else node.click();
}
