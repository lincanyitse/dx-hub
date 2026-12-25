import { useEffect, useState, type ReactNode } from 'react'

export function TreeGroup({ label, badge, active = false, children }: { label: ReactNode; badge?: ReactNode; active?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(active)

  useEffect(() => {
    if (active) setOpen((curr) => (curr ? curr : true))
  }, [active])

  return (
    <div className="tree-group">
      <button aria-expanded={open} className="tree-group__toggle" onClick={() => setOpen((v) => !v)} type="button">
        <span aria-hidden="true" className="tree-group__chevron">
          ▸
        </span>
        <span className="tree__label" style={{ flex: 1 }}>
          {label}
        </span>
        {badge ? (
          <span className="tree-group__badge" style={{ flexShrink: 0 }}>
            {badge}
          </span>
        ) : null}
      </button>
      {open ? <div className="tree-group__list">{children}</div> : null}
    </div>
  )
}
