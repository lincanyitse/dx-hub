import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { moduleLinkTo, moduleTargetTo, readLastServiceMap, type ModuleItem } from './nav'
import { useSystemVars } from '@/lib/useSystemVars'

export function ShellTopnav({ modules, activeModuleCode, actions }: { modules: ModuleItem[]; activeModuleCode: string | null; actions: ReactNode }) {
  const { t } = useSystemVars()
  const brand = t('admin.brand_name')
  const lastMap = readLastServiceMap()

  return (
    <header className="shell-topnav">
      <Link className="shell-topnav__brand" to={moduleTargetTo(modules[0]) ?? '/'}>
        <span className="shell-sidebar__mark">{brand.slice(0, 1).toUpperCase()}</span>
        {brand}
      </Link>
      <nav className="shell-topnav__links" aria-label="模块导航">
        {modules.map((m) => {
          const target = moduleLinkTo(m, lastMap)
          if (!target) {
            return (
              <span className="is-disabled" key={m.code} title="该模块暂无可用服务">
                {m.label}
              </span>
            )
          }
          return (
            <Link className={m.code === activeModuleCode ? 'is-active' : ''} key={m.code} to={target}>
              {m.label}
            </Link>
          )
        })}
      </nav>
      <div className="header-actions">{actions}</div>
    </header>
  )
}
