import type { CurrentUser, MenuNode, PermissionCode } from '@dx-hub/api'

import { can } from '@/auth/permissions'

export interface NavItem {
  code: string
  label: string
  /** Route path; null when the page has no implemented route. */
  to: string | null
  /** True when the page exists in the contract but has no route yet. */
  pending?: boolean
  children: NavItem[]
}

/** Mockup menu paths → SPA routes. */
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

function visible(nodes: MenuNode[], user: CurrentUser | null): NavItem[] {
  return nodes
    .filter((n) => n.menu_type !== 'button' && !n.hidden)
    .filter((n) => !n.permission_code || can(user, n.permission_code as PermissionCode))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((n) => {
      const to = routeFor(n.path)
      return {
        code: n.code,
        label: n.label,
        to,
        pending: n.menu_type === 'menu' && to === null,
        children: visible(n.children ?? [], user),
      }
    })
    .filter((n) => n.to !== null || n.pending || n.children.length > 0)
}

/** A directory with a single page collapses into one link. */
export function toNav(nodes: MenuNode[], user: CurrentUser | null): NavItem[] {
  return visible(nodes, user).map((n) => {
    if (n.to === null && !n.pending && n.children.length === 1) {
      const child = n.children[0]
      return { ...child, code: n.code, label: n.label }
    }
    return n
  })
}

export function findGroup(items: NavItem[], code: string | null): NavItem | null {
  if (!code) return null
  return items.find((g) => g.code === code || g.children.some((c) => c.code === code)) ?? null
}
