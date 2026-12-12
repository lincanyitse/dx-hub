import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'

import type { PermissionCode } from '@dx-hub/api'

import { can } from './permissions'
import { useAuth } from './useAuth'
import { ForbiddenPage } from '@/pages/ForbiddenPage'

export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <div className="boot-splash">加载中…</div>
  }
  if (status === 'uninitialized') return <Navigate to="/init" replace />
  if (status === 'anonymous') {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  return <Outlet />
}

export function RequirePermission({ codes, children }: { codes: PermissionCode[]; children: ReactNode }) {
  const { user } = useAuth()
  const missing = codes.filter((c) => !can(user, c))
  if (missing.length) return <ForbiddenPage missing={missing} />
  return <>{children}</>
}

export function Can({ code, children, fallback = null }: { code: PermissionCode; children: ReactNode; fallback?: ReactNode }) {
  const { user } = useAuth()
  return <>{can(user, code) ? children : fallback}</>
}
