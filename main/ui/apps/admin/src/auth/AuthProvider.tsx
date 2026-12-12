import { createContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { createClient, type AdminClient, type CurrentUser, type LoginRequest } from '@dx-hub/api'

import { API_BASE_URL, API_MODE, STORAGE } from '@/lib/env'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'uninitialized'

export interface AuthContextValue {
  client: AdminClient | null
  user: CurrentUser | null
  status: AuthStatus
  login: (body: LoginRequest) => Promise<CurrentUser>
  logout: () => Promise<void>
  /** 初始化首个管理员，成功后直接进入已登录状态。 */
  initialize: (body: { email: string; display_name: string; password: string }) => Promise<CurrentUser>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

function readToken(): string | null {
  try {
    return localStorage.getItem(STORAGE.token)
  } catch {
    return null
  }
}

function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(STORAGE.token, token)
    else localStorage.removeItem(STORAGE.token)
  } catch {
    /* storage unavailable (private mode) — token stays in memory only */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [client, setClient] = useState<AdminClient | null>(null)
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')
  const tokenRef = useRef<string | null>(readToken())

  useEffect(() => {
    let cancelled = false

    void (async () => {
      const c = await createClient({
        mode: API_MODE,
        baseUrl: API_BASE_URL,
        getToken: () => tokenRef.current,
        onUnauthorized: () => {
          tokenRef.current = null
          writeToken(null)
          setUser(null)
          setStatus('anonymous')
        },
      })
      if (cancelled) return
      setClient(c)

      const init = await c.initStatus().catch(() => ({ initialized: true }))
      if (cancelled) return

      if (!tokenRef.current) {
        setStatus(init.initialized ? 'anonymous' : 'uninitialized')
        return
      }
      try {
        const me = await c.me()
        if (cancelled) return
        setUser(me)
        setStatus('authenticated')
      } catch {
        if (cancelled) return
        tokenRef.current = null
        writeToken(null)
        setStatus(init.initialized ? 'anonymous' : 'uninitialized')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(
    async (body: LoginRequest) => {
      if (!client) throw new Error('客户端尚未就绪')
      const res = await client.login(body)
      tokenRef.current = res.token
      writeToken(res.token)
      setUser(res.user)
      setStatus('authenticated')
      return res.user
    },
    [client],
  )

  const initialize = useCallback(
    async (body: { email: string; display_name: string; password: string }) => {
      if (!client) throw new Error('客户端尚未就绪')
      const res = await client.init(body)
      tokenRef.current = res.token
      writeToken(res.token)
      setUser(res.user)
      setStatus('authenticated')
      return res.user
    },
    [client],
  )

  const logout = useCallback(async () => {
    try {
      await client?.logout()
    } finally {
      tokenRef.current = null
      writeToken(null)
      setUser(null)
      setStatus('anonymous')
    }
  }, [client])

  const value = useMemo<AuthContextValue>(() => ({ client, user, status, login, logout, initialize }), [client, user, status, login, logout, initialize])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
