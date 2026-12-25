import type { CurrentUser, MenuNode, PermissionCode } from '@dx-hub/api'

import { can } from '@/auth/permissions'

export interface ServiceItem {
  code: string
  label: string
  to: string | null
  pending: boolean
}

export interface GroupItem {
  code: string
  label: string
  moduleCode: string
  services: ServiceItem[]
}

export interface ModuleItem {
  code: string
  label: string
  groups: GroupItem[]
  /** 容错收纳老备份中直接挂在模块下的服务（标准三层数据为空数组）。 */
  directServices: ServiceItem[]
}

export interface NavTreeData {
  modules: ModuleItem[]
  /** 所有模块的分组按顺序展平（供侧栏模式只展示分组与服务的导航）。 */
  groups: GroupItem[]
}

export interface ActiveNav {
  module: ModuleItem | null
  group: GroupItem | null
  service: ServiceItem | null
}

/** Menu `path` → SPA routes. */
const ROUTES: Record<string, string> = {
  'dashboard.html': '/',
  'works.html': '/works',
  'blog.html': '/posts',
  'page-templates.html': '/page-templates',
  'page-columns.html': '/page-columns',
  'column-contents.html': '/column-contents',
  'site-nav.html': '/site-nav',
  'media.html': '/media',
  'inquiries.html': '/inquiries',
  'resume-list.html': '/resumes',
  'users.html': '/system/users',
  'roles.html': '/system/roles',
  'menus.html': '/system/menus',
  'dict-types.html': '/system/dicts',
  'logs.html': '/system/logs',
  'site.html': '/system/site',
  'backup.html': '/system/backup',
  'sysvars.html': '/system/vars',
  'storage.html': '/system/storage',
}

export function routeFor(path: string | null | undefined): string | null {
  if (!path) return null
  return ROUTES[path] ?? null
}

const isModuleNode = (n: MenuNode) => {
  const t = n.menu_type as string
  return t === 'module' || t === 'directory'
}
const isGroupNode = (n: MenuNode) => {
  const t = n.menu_type as string
  return t === 'group' || t === 'directory'
}
const isServiceNode = (n: MenuNode) => {
  const t = n.menu_type as string
  return t === 'service' || t === 'menu'
}

export function buildNavData(nodes: MenuNode[], user: CurrentUser | null): NavTreeData {
  const permitted = (n: MenuNode) => !n.hidden && (!n.permission_code || can(user, n.permission_code as PermissionCode))
  const toService = (n: MenuNode): ServiceItem => {
    const to = routeFor(n.path)
    return { code: n.code, label: n.label, to, pending: to === null }
  }

  const modules: ModuleItem[] = []
  for (const n of nodes.slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))) {
    if (!permitted(n) || !isModuleNode(n)) continue
    const children = (n.children ?? []).filter(permitted).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    const groups: GroupItem[] = []
    const directServices: ServiceItem[] = []
    for (const child of children) {
      if (isServiceNode(child)) {
        directServices.push(toService(child))
        continue
      }
      if (!isGroupNode(child)) continue
      const services = (child.children ?? [])
        .filter((c) => permitted(c) && isServiceNode(c))
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        .map(toService)
      if (services.length) groups.push({ code: child.code, label: child.label, moduleCode: n.code, services })
    }
    if (groups.length || directServices.length) modules.push({ code: n.code, label: n.label, groups, directServices })
  }
  return { modules, groups: modules.flatMap((m) => m.groups) }
}

export function servicesOfModule(m: ModuleItem): ServiceItem[] {
  return [...m.directServices, ...m.groups.flatMap((g) => g.services)]
}

export function moduleTargetTo(m: ModuleItem | null | undefined): string | null {
  if (!m) return null
  return servicesOfModule(m).find((s) => s.to !== null)?.to ?? null
}

export function resolveActive(data: NavTreeData, pathname: string): ActiveNav {
  const entries: ActiveNav[] = []
  for (const m of data.modules) {
    for (const g of m.groups) {
      for (const s of g.services) entries.push({ module: m, group: g, service: s })
    }
    for (const s of m.directServices) entries.push({ module: m, group: null, service: s })
  }
  const exact = entries.find((e) => e.service?.to !== null && e.service?.to === pathname)
  if (exact) return exact
  const prefixMatches = entries
    .filter((e) => {
      const to = e.service?.to
      return Boolean(to && to !== '/' && pathname.startsWith(to + '/'))
    })
    .sort((a, b) => (b.service?.to?.length ?? 0) - (a.service?.to?.length ?? 0))
  return prefixMatches[0] ?? { module: null, group: null, service: null }
}

const LAST_SERVICE_KEY = 'dxh.nav.lastService'

export function readLastServiceMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LAST_SERVICE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function writeLastService(moduleCode: string, to: string): void {
  try {
    const map = readLastServiceMap()
    if (map[moduleCode] === to) return
    map[moduleCode] = to
    localStorage.setItem(LAST_SERVICE_KEY, JSON.stringify(map))
  } catch {
    /* storage unavailable */
  }
}

export function moduleLinkTo(m: ModuleItem): string | null {
  const remembered = readLastServiceMap()[m.code]
  if (remembered && servicesOfModule(m).some((s) => s.to === remembered)) return remembered
  return moduleTargetTo(m)
}
