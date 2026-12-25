import { useMemo } from 'react'
import { Outlet, useLocation } from 'react-router'

import { useLayout } from './LayoutProvider'
import { findGroup, toNav, type NavItem } from './nav'
import { useNavigation } from './NavigationProvider'
import { ShellHeader } from './ShellHeader'
import { ShellSidebar } from './ShellSidebar'
import { ShellSubnav } from './ShellSubnav'
import { ShellTopnav } from './ShellTopnav'
import { ThemeToggle } from './ThemeToggle'
import { useAuth } from '@/auth/useAuth'

/** Route → nav code, so the shell can highlight the current module. */
function codeForPath(pathname: string): string | null {
  if (pathname === '/works' || pathname.startsWith('/works/')) return 'works'
  if (pathname === '/posts' || pathname.startsWith('/posts/')) return 'blog'
  if (pathname.startsWith('/page-templates')) return 'page-templates'
  if (pathname.startsWith('/page-columns')) return 'page-columns'
  if (pathname.startsWith('/column-contents')) return 'column-contents'
  if (pathname.startsWith('/site-nav')) return 'site-nav'
  if (pathname === '/media' || pathname.startsWith('/media/')) return 'media'
  if (pathname === '/inquiries' || pathname.startsWith('/inquiries/')) return 'inquiry-list'
  if (pathname === '/resumes' || pathname.startsWith('/resumes/')) return 'resume-list'
  if (pathname.startsWith('/system/users')) return 'users'
  if (pathname.startsWith('/system/roles')) return 'roles'
  if (pathname.startsWith('/system/menus')) return 'menus'
  if (pathname.startsWith('/system/dicts')) return 'dicts'
  if (pathname.startsWith('/system/logs')) return 'logs'
  if (pathname.startsWith('/system/site')) return 'site'
  if (pathname.startsWith('/system/backup')) return 'backup'
  if (pathname.startsWith('/system/vars')) return 'sysvars'
  if (pathname.startsWith('/system/storage')) return 'storage'
  return null
}

const CRUMB: Record<string, string> = {
  '/works/new': '新建作品',
  '/posts/new': '新建文章',
  '/resumes/new': '新建简历',
  '/system/users/new': '新建用户',
  '/system/roles/new': '新建角色',
}

function useNavItems(): NavItem[] {
  const { user } = useAuth()
  const { tree } = useNavigation()
  return useMemo(() => (tree ? toNav(tree, user) : []), [tree, user])
}

function LayoutSwitch() {
  const { layout, setLayout } = useLayout()
  return (
    <div className="seg" role="group" aria-label="切换布局">
      {(['sidebar', 'topnav'] as const).map((value) => (
        <button className={layout === value ? 'is-on' : ''} key={value} onClick={() => setLayout(value)} type="button">
          {value === 'sidebar' ? '侧栏' : '顶栏'}
        </button>
      ))}
    </div>
  )
}

export function AdminShell() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const items = useNavItems()

  const currentCode = codeForPath(location.pathname)
  const group = findGroup(items, currentCode)
  const page = group?.children.find((c) => c.code === currentCode) ?? (group?.to ? group : null)

  const actions = (
    <>
      <LayoutSwitch />
      <ThemeToggle />
      <div className="user-menu">
        <span className="avatar">{(user?.display_name ?? '?').slice(0, 1)}</span>
        <span className="name">{user?.display_name}</span>
        <button className="btn btn--sm btn--ghost" onClick={() => void logout()} type="button">
          退出
        </button>
      </div>
    </>
  )

  const hasSubnav = (group?.children.length ?? 0) > 1

  return (
    <div className={'shell-app' + (hasSubnav ? ' has-subnav' : '')}>
      <ShellSidebar currentCode={currentCode} items={items} />
      <ShellHeader actions={actions} crumb={CRUMB[location.pathname]} group={group} page={page} />
      <ShellTopnav actions={actions} currentCode={currentCode} items={items} />
      <ShellSubnav currentCode={currentCode} group={group} />
      <main className="shell-main">
        <Outlet />
      </main>
    </div>
  )
}
