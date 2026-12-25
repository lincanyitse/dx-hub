import { useEffect } from 'react'
import { Link } from 'react-router'

import type { GroupItem, ServiceItem } from './nav'
import { NavGroupTree } from './NavGroupTree'
import { useSystemVars } from '@/lib/useSystemVars'

export interface ShellSidebarProps {
  groups: GroupItem[]
  directServices?: ServiceItem[]
  activeGroupCode: string | null
  activeServiceCode: string | null
  /** 顶栏模式下显示当前模块名小标题；侧栏模式传 null（只显示分组与服务）。 */
  scopeLabel: string | null
  scopeKey: string
  brandTo: string
  drawerOpen?: boolean
  onCloseDrawer?: () => void
  /** 顶栏模式下品牌已在顶栏展示，左侧栏不重复显示品牌块。 */
  showBrand?: boolean
}

export function ShellSidebar({
  groups,
  directServices,
  activeGroupCode,
  activeServiceCode,
  scopeLabel,
  scopeKey,
  brandTo,
  drawerOpen = false,
  onCloseDrawer,
  showBrand = true,
}: ShellSidebarProps) {
  const { t } = useSystemVars()
  const brand = t('admin.brand_name')
  const subtitle = t('admin.brand_subtitle')

  useEffect(() => {
    document.title = subtitle ? `${brand} ${subtitle}` : brand
  }, [brand, subtitle])

  return (
    <aside className={'shell-sidebar' + (drawerOpen ? ' is-drawer' : '')}>
      {showBrand ? (
        <Link className="shell-sidebar__brand" onClick={onCloseDrawer} to={brandTo}>
          <span className="shell-sidebar__mark">{brand.slice(0, 1).toUpperCase()}</span>
          {brand}
        </Link>
      ) : null}
      {scopeLabel ? <div className="sidenav-scope">{scopeLabel}</div> : null}
      <nav aria-label={scopeLabel ? `${scopeLabel}导航` : '后台导航'}>
        <NavGroupTree
          activeGroupCode={activeGroupCode}
          activeServiceCode={activeServiceCode}
          directServices={directServices}
          groups={groups}
          onNavigate={onCloseDrawer}
          scopeKey={scopeKey}
        />
      </nav>
      <div className="shell-sidebar__foot">{brand} admin</div>
    </aside>
  )
}
