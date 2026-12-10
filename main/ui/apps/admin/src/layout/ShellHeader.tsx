import type { ReactNode } from 'react'
import { Link } from 'react-router'

import type { NavItem } from './nav'

export function ShellHeader({ group, page, actions, crumb }: { group: NavItem | null; page: NavItem | null; actions: ReactNode; crumb?: string }) {
  const label = crumb ?? page?.label ?? group?.label ?? ''

  return (
    <header className="shell-header">
      <div className="breadcrumb">
        {group && page && group !== page ? (
          <>
            {group.to ? <Link to={group.to}>{group.label}</Link> : <span>{group.label}</span>}
            <span className="sep">/</span>
            <span className="current">{label}</span>
          </>
        ) : (
          <span className="current">{label}</span>
        )}
      </div>
      <div className="header-actions">{actions}</div>
    </header>
  )
}
