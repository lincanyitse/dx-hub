import { useCallback, useEffect, useState } from 'react'

import { createPublicClient, DEFAULT_SYSTEM_VARS } from '@dx-hub/api/public'

import { API_BASE_URL, API_MODE } from './env'

export type SystemVarsMap = Record<string, string>

let cachedVars: SystemVarsMap | null = null
let pending: Promise<SystemVarsMap> | null = null

const EVENT = 'dxh:system-vars-changed'

async function fetchVars(force = false): Promise<SystemVarsMap> {
  if (!force && cachedVars) return cachedVars
  if (!force && pending) return pending
  pending = (async () => {
    try {
      const client = await createPublicClient({ mode: API_MODE, baseUrl: API_BASE_URL })
      const { items } = await client.getSystemVars()
      const map = { ...DEFAULT_SYSTEM_VARS }
      for (const item of items) map[item.code] = item.value
      cachedVars = map
      return map
    } catch {
      return { ...DEFAULT_SYSTEM_VARS }
    } finally {
      pending = null
    }
  })()
  return pending
}

/** 保存或删除系统变量后调用，使后台品牌等实时刷新。 */
export function invalidateSystemVars() {
  cachedVars = null
  pending = null
  window.dispatchEvent(new Event(EVENT))
}

export function useSystemVars(): { vars: SystemVarsMap; t: (key: string) => string; reload: () => Promise<void> } {
  const [vars, setVars] = useState<SystemVarsMap>(() => cachedVars ?? { ...DEFAULT_SYSTEM_VARS })

  const load = useCallback(async (force = false) => {
    const next = await fetchVars(force)
    setVars(next)
  }, [])

  useEffect(() => {
    void load(false)
    const onChanged = () => void load(true)
    window.addEventListener(EVENT, onChanged)
    return () => window.removeEventListener(EVENT, onChanged)
  }, [load])

  const t = useCallback((key: string) => vars[key] ?? DEFAULT_SYSTEM_VARS[key] ?? '', [vars])
  return { vars, t, reload: () => load(true) }
}
