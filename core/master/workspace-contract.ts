import { validWorkspacePage } from './module-contract.ts';
export type WorkspacePage = string;
export const isWorkspacePage = validWorkspacePage;
export interface PageControl {
  id: string;
  label: string;
  kind: 'button' | 'input' | 'select';
  value: string;
  options: string[];
}
export interface WorkspaceContext {
  capabilities?: string[];
  version: 'workspace.v1';
  session_id: string;
  revision: number;
  page: WorkspacePage;
  task_id: string | null;
  fields: Record<string, string>;
  filters: Record<string, string>;
  selected_ids: string[];
  visible_rows: { id: string; label: string; summary: string }[];
  page_summary: string;
  controls: PageControl[];
  ready: boolean;
}
export interface UiAction {
  type: 'navigate' | 'set_field' | 'select' | 'page_control';
  target: string;
  value: string;
  ids: string[];
}
export const objectValue = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max;
const uuid = (value: unknown) =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const strings = (value: unknown, count: number, size: number): value is string[] =>
  Array.isArray(value) && value.length <= count && value.every((item) => text(item, size));
export function isWorkspaceContext(value: unknown): value is WorkspaceContext {
  return (
    objectValue(value) &&
    value.version === 'workspace.v1' &&
    (value.capabilities === undefined || strings(value.capabilities, 10, 100)) &&
    uuid(value.session_id) &&
    Number.isSafeInteger(value.revision) &&
    Number(value.revision) >= 0 &&
    isWorkspacePage(value.page) &&
    (value.task_id === null || uuid(value.task_id)) &&
    objectValue(value.fields) &&
    Object.keys(value.fields).length <= 30 &&
    Object.entries(value.fields).every(([key, item]) => /^[a-z_]{1,40}$/.test(key) && text(item, 6000)) &&
    objectValue(value.filters) &&
    Object.entries(value.filters).length <= 30 &&
    Object.entries(value.filters).every(([key, item]) => text(key, 40) && text(item, 300)) &&
    strings(value.selected_ids, 200, 120) &&
    new Set(value.selected_ids).size === value.selected_ids.length &&
    Array.isArray(value.visible_rows) &&
    value.visible_rows.length <= 50 &&
    value.visible_rows.every(
      (row) => objectValue(row) && text(row.id, 120) && text(row.label, 200) && text(row.summary, 1400),
    ) &&
    text(value.page_summary, 14000) &&
    typeof value.ready === 'boolean' &&
    Array.isArray(value.controls) &&
    value.controls.length <= 80 &&
    value.controls.every(
      (control) =>
        objectValue(control) &&
        text(control.id, 100) &&
        text(control.label, 300) &&
        ['button', 'input', 'select'].includes(String(control.kind)) &&
        text(control.value, 6000) &&
        strings(control.options, 100, 200),
    ) &&
    JSON.stringify(value).length <= 90000
  );
}
export function isUiAction(value: unknown): value is UiAction {
  if (
    !objectValue(value) ||
    !text(value.target, 100) ||
    !text(value.value, 6000) ||
    !strings(value.ids, 200, 120)
  )
    return false;
  if (Object.keys(value).some((key) => !['type', 'target', 'value', 'ids'].includes(key))) return false;
  if (value.type === 'navigate') return isWorkspacePage(value.target) && !value.value && !value.ids.length;
  if (value.type === 'select') return value.target === 'rows' && !value.value;
  if (value.type === 'set_field') return /^[a-z_]{1,40}$/.test(value.target) && !value.ids.length;
  return value.type === 'page_control' && /^control-\d+$/.test(value.target) && !value.ids.length;
}
export function validateUiActions(actions: unknown, context?: WorkspaceContext): UiAction[] {
  if (actions === undefined) return [];
  if (!Array.isArray(actions) || actions.length > 6 || !actions.every(isUiAction))
    throw new Error('页面操作格式无效。');
  if (actions.length && !context) throw new Error('缺少当前页面，不能执行页面操作。');

  if (
    actions.some((action) => action.type === 'navigate' || action.type === 'page_control') &&
    actions.length > 1
  )
    throw new Error('请先完成当前操作，再读取新页面。');
  for (const action of actions) {
    if (action.type === 'navigate') continue;
    if (!context?.ready) throw new Error('当前页面尚未就绪。');
    if (action.type === 'set_field' && !Object.hasOwn(context.fields, action.target))
      throw new Error('当前页面没有这个字段。');
    if (
      action.type === 'select' &&
      (new Set(action.ids).size !== action.ids.length ||
        action.ids.some((id) => !context.visible_rows.some((row) => row.id === id)))
    )
      throw new Error('只能选择当前页面已读取的项目。');
    if (action.type === 'page_control') {
      const control = context.controls.find((item) => item.id === action.target);
      if (!control) throw new Error('当前页面尚未提供这个操作。');
      if (control.kind === 'select' && !control.options.includes(action.value))
        throw new Error('页面筛选值无效。');
      if (control.kind === 'button' && action.value) throw new Error('按钮操作不能附带输入值。');
    }
  }
  return actions;
}
