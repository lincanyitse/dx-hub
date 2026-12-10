import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { useAuth } from '@/auth/useAuth'
import { DEFAULT_LAYOUT, layoutKey } from '@/lib/env'

export type ShellLayout = 'sidebar' | 'topnav'

interface LayoutContextValue {
  layout: ShellLayout
  setLayout: (next: ShellLayout) => void
}

const LayoutContext = createContext<LayoutContextValue | null>(null)

function urlOverride(): ShellLayout | null {
  const v = new URLSearchParams(location.search).get('layout')
  return v === 'sidebar' || v === 'topnav' ? v : null
}

function apply(layout: ShellLayout) {
  document.documentElement.setAttribute('data-layout', layout)
}

export function LayoutProvider({ children }: { children: ReactNode }) {
  const { client, user, status } = useAuth()
  const [layout, setLayoutState] = useState<ShellLayout>(() => (document.documentElement.getAttribute('data-layout') as ShellLayout | null) ?? DEFAULT_LAYOUT)
  const reconciled = useRef(false)
  const override = useRef(urlOverride())

  // Carry the pre-login layout over to the user key once signed in.
  useEffect(() => {
    if (status !== 'authenticated' || !user) return
    try {
      const guest = localStorage.getItem(layoutKey(null))
      const mine = localStorage.getItem(layoutKey(user.id))
      if (guest && !mine) localStorage.setItem(layoutKey(user.id), guest)
    } catch {
      /* storage unavailable */
    }
  }, [status, user])

  // Reconcile with the server preference once, after authentication.
  useEffect(() => {
    if (status !== 'authenticated' || !client || reconciled.current) return
    reconciled.current = true
    if (override.current) return

    void (async () => {
      try {
        const pref = await client.getLayoutPreference()
        if (!pref) return
        apply(pref.layout)
        setLayoutState(pref.layout)
        try {
          localStorage.setItem(layoutKey(user?.id), pref.layout)
        } catch {
          /* storage unavailable */
        }
      } catch {
        /* 404 / 401 / network: keep local value */
      }
    })()
  }, [status, client, user?.id])

  const userId = user?.id ?? null
  const setLayout = useCallback(
    (next: ShellLayout) => {
      apply(next)
      setLayoutState(next)
      try {
        localStorage.setItem(layoutKey(userId), next)
      } catch {
        /* storage unavailable */
      }
      void client?.setLayoutPreference({ layout: next }).catch(() => {
        /* preference save failure keeps the local value */
      })
    },
    [client, userId],
  )

  const value = useMemo(() => ({ layout, setLayout }), [layout, setLayout])
  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>
}

export function useLayout(): LayoutContextValue {
  const ctx = useContext(LayoutContext)
  if (!ctx) throw new Error('useLayout 必须在 LayoutProvider 内使用')
  return ctx
}
