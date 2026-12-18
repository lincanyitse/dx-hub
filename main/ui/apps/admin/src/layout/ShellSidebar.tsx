import { useEffect } from 'react'
import { NavLink } from 'react-router'

import type { NavItem } from './nav'
import { useSystemVars } from '@/lib/useSystemVars'

function Leaf({ item, className }: { item: NavItem; className: string }) {
  if (item.pending || !item.to) {
    return (
      <span className={className + ' is-disabled'} aria-disabled="true" title="该页面尚未实现">
        {item.label}
      </span>
    )
  }
  return (
    <NavLink className={({ isActive }) => className + (isActive ? ' is-active' : '')} end to={item.to}>
      {item.label}
    </NavLink>
  )
}

export function ShellSidebar({ items, currentCode }: { items: NavItem[]; currentCode: string | null }) {
  const { t } = useSystemVars()
  const brand = t('admin.brand_name')
  const subtitle = t('admin.brand_subtitle')

  useEffect(() => {
    document.title = subtitle ? `${brand} ${subtitle}` : brand
  }, [brand, subtitle])

  return (
    <aside className="shell-sidebar">
      <NavLink className="shell-sidebar__brand" to="/works">
        <span className="shell-sidebar__mark">{brand.slice(0, 1).toUpperCase()}</span>
        {brand}
      </NavLink>
      <nav aria-label="后台导航">
        {items.map((group) => {
          const expandable = group.children.length > 1
          if (!expandable) {
            return (
              <div className="nav-group" data-group={group.code} key={group.code}>
                <Leaf className="nav-item" item={group} />
              </div>
            )
          }
          const open = group.code === currentCode || group.children.some((c) => c.code === currentCode)
          return (
            <div className="nav-group" data-group={group.code} key={group.code}>
              {/* key remounts the block when the active module changes, so the
                  initial open state follows the route while staying user-collapsible. */}
              <details className="nav-details" key={String(open)} open={open}>
                <summary className="nav-group__toggle">
                  <span className="nav-group__label">{group.label}</span>
                  <span className="nav-group__chevron" aria-hidden="true">
                    ▸
                  </span>
                </summary>
                <div className="nav-sub">
                  {group.children.map((child) => (
                    <Leaf className="nav-subitem" item={child} key={child.code} />
                  ))}
                </div>
              </details>
            </div>
          )
        })}
      </nav>
      <div className="shell-sidebar__foot">{brand} admin</div>
    </aside>
  )
}
