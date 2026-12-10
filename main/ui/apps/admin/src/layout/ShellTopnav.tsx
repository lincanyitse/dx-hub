import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router'

import type { NavItem } from './nav'

export function ShellTopnav({ items, currentCode, actions }: { items: NavItem[]; currentCode: string | null; actions: ReactNode }) {
  return (
    <header className="shell-topnav">
      <Link className="shell-topnav__brand" to="/works">
        <span className="shell-sidebar__mark">D</span>
        dx-hub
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
