import { useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation } from 'react-router'

import { useLayout } from './LayoutProvider'
import { buildNavData, resolveActive, writeLastService, type NavTreeData } from './nav'
import { useNavigation } from './NavigationProvider'
import { Breadcrumb, ShellHeader } from './ShellHeader'
import { ShellSidebar } from './ShellSidebar'
import { ShellTopnav } from './ShellTopnav'
import { ThemeToggle } from './ThemeToggle'
import { useAuth } from '@/auth/useAuth'

/** 新建/编辑子页面的面包屑末级名称覆盖；模块/分组归属仍由服务路由前缀自动推导。 */
const CRUMB: Record<string, string> = {
  '/works/new': '新建作品',
  '/posts/new': '新建文章',
  '/resumes/new': '新建简历',
  '/system/users/new': '新建用户',
  '/system/roles/new': '新建角色',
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
  const { layout } = useLayout()
  const location = useLocation()
  const { tree } = useNavigation()
  const [drawerOpen, setDrawerOpen] = useState(false)

  const navData: NavTreeData = useMemo(() => (tree ? buildNavData(tree, user) : { modules: [], groups: [] }), [tree, user])
  const active = useMemo(() => resolveActive(navData, location.pathname), [navData, location.pathname])
  const currentModule = active.module ?? navData.modules[0] ?? null
  const activeGroup = active.group ?? null
  const activeService = active.service ?? null

  useEffect(() => {
    if (active.module && active.service?.to) writeLastService(active.module.code, active.service.to)
  }, [active.module, active.service])

  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  const closeDrawer = () => setDrawerOpen(false)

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

  const isTopnav = layout === 'topnav'
  const crumb = CRUMB[location.pathname]

  return (
    <div className="shell-app">
      <ShellSidebar
        activeGroupCode={activeGroup?.code ?? null}
        activeServiceCode={activeService?.code ?? null}
        brandTo="/"
        directServices={isTopnav ? currentModule?.directServices : undefined}
        drawerOpen={drawerOpen}
        groups={isTopnav ? (currentModule?.groups ?? []) : navData.groups}
        onCloseDrawer={closeDrawer}
        scopeKey={isTopnav ? `topnav:${currentModule?.code ?? 'none'}` : 'sidebar:all'}
        scopeLabel={isTopnav && currentModule ? currentModule.label : null}
        showBrand={!isTopnav}
      />
      <ShellHeader
        actions={actions}
        crumb={crumb}
        groupLabel={activeGroup?.label ?? null}
        moduleLabel={active.module?.label ?? null}
        onMenuClick={() => setDrawerOpen(true)}
        serviceLabel={activeService?.label ?? null}
      />
      <ShellTopnav actions={actions} activeModuleCode={currentModule?.code ?? null} modules={navData.modules} />
      <div className={'drawer-backdrop' + (drawerOpen ? ' is-open' : '')} onClick={closeDrawer} aria-hidden="true" />
      <main className="shell-main">
        <div className="shell-breadcrumb-bar">
          <button className="shell-mobile-toggle" aria-label="打开导航菜单" onClick={() => setDrawerOpen(true)} type="button">
            ☰
          </button>
          <Breadcrumb crumb={crumb} groupLabel={activeGroup?.label ?? null} moduleLabel={active.module?.label ?? null} serviceLabel={activeService?.label ?? null} />
        </div>
        <Outlet />
      </main>
    </div>
  )
}
