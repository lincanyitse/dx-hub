import type { ReactNode } from 'react'

export interface BreadcrumbProps {
  moduleLabel?: string | null
  groupLabel?: string | null
  serviceLabel?: string | null
  crumb?: string
}

export function Breadcrumb({ moduleLabel, groupLabel, serviceLabel, crumb }: BreadcrumbProps) {
  const parts = [moduleLabel, groupLabel, crumb ?? serviceLabel].filter((x): x is string => Boolean(x))
  return (
    <div className="breadcrumb">
      {parts.length === 0 ? (
        <span className="current">管理后台</span>
      ) : (
        parts.map((part, idx) => (
          <span key={`${part}-${idx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {idx > 0 ? <span className="sep">/</span> : null}
            <span className={idx === parts.length - 1 ? 'current' : undefined}>{part}</span>
          </span>
        ))
      )}
    </div>
  )
}

export function ShellHeader({ moduleLabel, groupLabel, serviceLabel, crumb, actions, onMenuClick }: BreadcrumbProps & { actions: ReactNode; onMenuClick: () => void }) {
  return (
    <header className="shell-header">
      <button className="shell-mobile-toggle" aria-label="打开导航菜单" onClick={onMenuClick} type="button">
        ☰
      </button>
      <Breadcrumb crumb={crumb} groupLabel={groupLabel} moduleLabel={moduleLabel} serviceLabel={serviceLabel} />
      <div className="header-actions">{actions}</div>
    </header>
  )
}
