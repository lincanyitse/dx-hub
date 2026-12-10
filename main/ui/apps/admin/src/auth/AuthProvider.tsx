import { createContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { createClient, type AdminClient, type CurrentUser, type LoginRequest } from '@dx-hub/api'

import { API_BASE_URL, API_MODE, STORAGE } from '@/lib/env'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

export interface AuthContextValue {
  client: AdminClient | null
  user: CurrentUser | null
  status: AuthStatus
  login: (body: LoginRequest) => Promise<CurrentUser>
  logout: () => Promise<void>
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

      if (!tokenRef.current) {
        setStatus('anonymous')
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
        setStatus('anonymous')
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

  const value = useMemo<AuthContextValue>(() => ({ client, user, status, login, logout }), [client, user, status, login, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
