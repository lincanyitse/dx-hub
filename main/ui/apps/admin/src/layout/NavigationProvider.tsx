import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import type { MenuNode } from '@dx-hub/api'

import { useAuth } from '@/auth/useAuth'

interface NavigationContextValue {
  tree: MenuNode[] | null
  /** 当前用户的导航树里是否存在指定 code 的按钮节点。 */
  hasAction: (code: string) => boolean
  reload: () => void
}

const NavigationContext = createContext<NavigationContextValue | null>(null)

function collectButtonCodes(nodes: MenuNode[], out: Set<string> = new Set()): Set<string> {
  for (const node of nodes) {
    if (node.menu_type === 'button') out.add(node.code)
    if (node.children?.length) collectButtonCodes(node.children, out)
  }
  return out
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const { client, status } = useAuth()
  const [tree, setTree] = useState<MenuNode[] | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (status !== 'authenticated' || !client) {
      setTree(null)
      return
    }
    let cancelled = false
    client
      .navigation()
      .then((res) => {
        if (!cancelled) setTree(res.items)
      })
      .catch(() => {
        if (!cancelled) setTree([])
      })
    return () => {
      cancelled = true
    }
  }, [client, status, tick])

  const reload = useCallback(() => setTick((n) => n + 1), [])
  const actionCodes = useMemo(() => (tree ? collectButtonCodes(tree) : null), [tree])
  const hasAction = useCallback((code: string) => actionCodes?.has(code) ?? false, [actionCodes])

  const value = useMemo(() => ({ tree, hasAction, reload }), [tree, hasAction, reload])
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>
}

export function useNavigation(): NavigationContextValue {
  const ctx = useContext(NavigationContext)
  if (!ctx) throw new Error('useNavigation 必须在 NavigationProvider 内使用')
  return ctx
}
