import { NavLink } from 'react-router'

import type { NavItem } from './nav'

export function ShellSubnav({ group, currentCode }: { group: NavItem | null; currentCode: string | null }) {
  if (!group || group.children.length < 2) return null
  return (
    <nav className="shell-subnav" aria-label="二级导航">
      {group.children.map((child) =>
        child.to ? (
          <NavLink className={({ isActive }) => (child.code === currentCode || isActive ? 'is-active' : '')} end key={child.code} to={child.to}>
            {child.label}
          </NavLink>
        ) : (
          <span className="is-disabled" key={child.code} title="该页面尚未实现">
            {child.label}
          </span>
        ),
      )}
    </nav>
  )
}
