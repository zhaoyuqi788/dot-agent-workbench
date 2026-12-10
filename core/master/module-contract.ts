export const moduleProtocol = 1;
const idPattern = /^[a-z][a-z0-9-]{0,47}$/;
const reserved = new Set(['chat', 'home', 'constructor', 'prototype']);
export function validModuleId(id: unknown): id is string {
  return typeof id === 'string' && idPattern.test(id) && !reserved.has(id);
}
export function validModuleVersion(version: unknown): version is string {
  return (
    typeof version === 'string' &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/.test(version) &&
    version.length <= 64
  );
}

export interface ModulePage {
  id: string;
  title: string;
  taskBound?: boolean;
  homeAction?: boolean;
}
export type ModuleSurface = 'launcher' | 'avatar' | 'dictation';
export interface ModuleDescriptor {
  id: string;
  version: string;
  protocol: number;
  slot: 'workspace' | 'companion' | 'voice';
  title: string;
  description: string;
  routing: string;
  conversation?: boolean;
  theme: 'blue' | 'rose' | 'sage' | 'sand';
  pages?: ModulePage[];
  homePanel?: boolean;
  cover?: 'cover.webp';
  surfaces?: ModuleSurface[];
}
export function workspaceModule(page: string): string | null {
  return page === 'home' ? null : page.split('_', 1)[0];
}
export function validWorkspacePage(page: unknown): page is string {
  if (typeof page !== 'string') return false;
  if (page === 'home') return true;
  const [owner, child, ...extra] = page.split('_');
  return (
    validModuleId(owner) && !extra.length && (child === undefined || /^[a-z][a-z0-9-]{0,47}$/.test(child))
  );
}
export function modulePages(module: ModuleDescriptor): ModulePage[] {
  return [{ id: module.id, title: module.title }, ...(module.pages ?? [])];
}
export function hasHomePanel(module: ModuleDescriptor): boolean {
  return module.slot === 'workspace' && Boolean(module.homePanel);
}
export function findWorkspacePage(catalog: readonly ModuleDescriptor[], target: string) {
  const module = catalog.find((item) => item.slot === 'workspace' && item.id === workspaceModule(target));
  const page = module && modulePages(module).find((item) => item.id === target);
  return module && page ? { module, page } : undefined;
}
const isText = (value: unknown, limit: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const optionalFlag = (value: unknown) => value === undefined || typeof value === 'boolean';
export function parseModuleDescriptor(value: unknown): ModuleDescriptor {
  if (!value || typeof value !== 'object') throw new Error('模块清单无效。');
  const m = value as Record<string, unknown>;
  if (
    !validModuleId(m.id) ||
    !validModuleVersion(m.version) ||
    m.protocol !== moduleProtocol ||
    !optionalFlag(m.conversation) ||
    !['workspace', 'companion', 'voice'].includes(String(m.slot)) ||
    !['blue', 'rose', 'sage', 'sand'].includes(String(m.theme)) ||
    !isText(m.title, 80) ||
    !isText(m.description, 240) ||
    !isText(m.routing, 1000) ||
    !optionalFlag(m.homePanel) ||
    (m.cover !== undefined && m.cover !== 'cover.webp') ||
    (m.slot !== 'workspace' && [m.pages, m.homePanel, m.cover].some((value) => value !== undefined))
  )
    throw new Error('模块清单或框架协议不兼容。');
  const pages: ModulePage[] = [];
  if (m.pages !== undefined) {
    if (!Array.isArray(m.pages) || m.pages.length > 32) throw new Error('模块子页面清单无效。');
    for (const item of m.pages) {
      if (
        !item ||
        !validWorkspacePage(item.id) ||
        item.id === m.id ||
        workspaceModule(item.id) !== m.id ||
        !isText(item.title, 80) ||
        !optionalFlag(item.taskBound) ||
        !optionalFlag(item.homeAction) ||
        (item.taskBound && item.homeAction) ||
        pages.some((page) => page.id === item.id)
      )
        throw new Error('模块子页面清单无效。');
      pages.push({
        id: item.id,
        title: item.title,
        ...(item.taskBound && { taskBound: true }),
        ...(item.homeAction && { homeAction: true }),
      });
    }
  }
  if (m.surfaces !== undefined) {
    const allowed =
      m.slot === 'companion' ? ['launcher', 'avatar'] : m.slot === 'voice' ? ['dictation'] : [];
    if (
      !Array.isArray(m.surfaces) ||
      m.surfaces.length !== new Set(m.surfaces).size ||
      m.surfaces.some((surface) => !allowed.includes(surface))
    )
      throw new Error('模块界面挂载位置无效。');
  }
  return {
    id: m.id,
    version: m.version,
    protocol: moduleProtocol,
    slot: m.slot,
    title: m.title,
    description: m.description,
    routing: m.routing,
    theme: m.theme,
    ...(m.conversation === true && { conversation: true }),
    ...(m.pages !== undefined && { pages }),
    ...(m.homePanel !== undefined && { homePanel: m.homePanel }),
    ...(m.cover && { cover: m.cover }),
    ...(m.surfaces !== undefined && { surfaces: m.surfaces }),
  } as ModuleDescriptor;
}
