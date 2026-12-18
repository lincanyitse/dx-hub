import { useEffect, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router'

import type { NavItem } from './nav'
import { useSystemVars } from '@/lib/useSystemVars'

export function ShellTopnav({ items, currentCode, actions }: { items: NavItem[]; currentCode: string | null; actions: ReactNode }) {
  const { t } = useSystemVars()
  const brand = t('admin.brand_name')
  const subtitle = t('admin.brand_subtitle')

  useEffect(() => {
    document.title = subtitle ? `${brand} ${subtitle}` : brand
  }, [brand, subtitle])

  return (
    <header className="shell-topnav">
      <Link className="shell-topnav__brand" to="/works">
        <span className="shell-sidebar__mark">{brand.slice(0, 1).toUpperCase()}</span>
        {brand}
      </Link>
      <nav className="shell-topnav__links" aria-label="一级导航">
        {items.map((group) => {
          const active = group.code === currentCode || group.children.some((c) => c.code === currentCode)
          const first = group.to ?? group.children.find((c) => c.to)?.to ?? null
          if (!first) {
            return (
              <span className="is-disabled" key={group.code} title="该模块尚未实现">
                {group.label}
              </span>
            )
          }
          return (
            <NavLink className={() => (active ? 'is-active' : '')} key={group.code} to={first}>
              {group.label}
            </NavLink>
          )
        })}
      </nav>
      <div className="header-actions">{actions}</div>
    </header>
  )
}
