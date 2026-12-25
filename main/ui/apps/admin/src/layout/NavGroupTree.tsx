import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import type { GroupItem, ServiceItem } from './nav'

function ServiceLink({ item, activeCode, onNavigate }: { item: ServiceItem; activeCode: string | null; onNavigate?: () => void }) {
  if (item.pending || !item.to) {
    return (
      <span className="nav-subitem is-disabled" aria-disabled="true" title="该页面尚未实现">
        {item.label}
      </span>
    )
  }
  return (
    <Link className={'nav-subitem' + (item.code === activeCode ? ' is-active' : '')} onClick={onNavigate} to={item.to}>
      {item.label}
    </Link>
  )
}

interface Props {
  groups: GroupItem[]
  directServices?: ServiceItem[]
  activeGroupCode: string | null
  activeServiceCode: string | null
  /** 切换该标识时重置展开集合（如侧栏模式 'sidebar'、顶栏模式下当前模块 code）。 */
  scopeKey: string
  onNavigate?: () => void
}

export function NavGroupTree({ groups, directServices = [], activeGroupCode, activeServiceCode, scopeKey, onNavigate }: Props) {
  const [openCodes, setOpenCodes] = useState<Set<string>>(() => new Set(activeGroupCode ? [activeGroupCode] : []))
  const prevRef = useRef({ scopeKey, activeGroupCode })

  useEffect(() => {
    const prev = prevRef.current
    if (prev.scopeKey === scopeKey && prev.activeGroupCode === activeGroupCode) return
    prevRef.current = { scopeKey, activeGroupCode }
    if (prev.scopeKey !== scopeKey) {
      setOpenCodes(new Set(activeGroupCode ? [activeGroupCode] : []))
    } else if (activeGroupCode) {
      setOpenCodes((curr) => {
        if (curr.has(activeGroupCode)) return curr
        const next = new Set(curr)
        next.add(activeGroupCode)
        return next
      })
    }
  }, [scopeKey, activeGroupCode])

  function toggle(code: string) {
    setOpenCodes((prev) => {
      const next = new Set(prev)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })
  }

  return (
    <>
      {directServices.length ? (
        <div className="nav-group">
          <div className="nav-sub" style={{ paddingLeft: 0 }}>
            {directServices.map((s) => (
              <ServiceLink activeCode={activeServiceCode} item={s} key={s.code} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ) : null}
      {groups.map((g) => {
        const isOpen = openCodes.has(g.code)
        return (
          <div className="nav-group" data-group={g.code} key={g.code}>
            <button aria-expanded={isOpen} className={'nav-group__toggle' + (activeGroupCode === g.code ? ' is-active' : '')} onClick={() => toggle(g.code)} type="button">
              <span className="nav-group__label">{g.label}</span>
              <span className="nav-group__chevron" aria-hidden="true">
                ▸
              </span>
            </button>
            <div className="nav-sub" hidden={!isOpen}>
              {g.services.map((s) => (
                <ServiceLink activeCode={activeServiceCode} item={s} key={s.code} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        )
      })}
    </>
  )
}
