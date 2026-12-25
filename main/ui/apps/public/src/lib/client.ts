import { ApiError, createPublicClient, DEFAULT_SYSTEM_VARS, type PublicClient, type PublicNavItem, type PublicResume } from '@dx-hub/api/public'

import { API_BASE_URL, API_MODE, RESUME_SLUGS, SITE_URL } from './env'

let cached: Promise<PublicClient> | null = null

/** One client per build/dev process; mode is fixed at build time. */
export function publicClient(): Promise<PublicClient> {
  if (!cached) {
    // In dev, a relative base goes through the Vite /api proxy; resolve it to the
    // dev server origin because Node's fetch cannot take relative URLs.
    const baseUrl = API_BASE_URL || (import.meta.env.DEV ? SITE_URL : '')
    cached = createPublicClient({ mode: API_MODE, baseUrl })
  }
  return cached
}

export type SiteVars = Record<string, string>

let varsCache: Promise<SiteVars> | null = null

/** 单次构建/开发进程只拉取一次系统变量；接口不可用时回退默认文案。 */
export function getSystemVars(): Promise<SiteVars> {
  if (!varsCache) {
    varsCache = (async () => {
      try {
        const client = await publicClient()
        const { items } = await client.getSystemVars()
        const map = { ...DEFAULT_SYSTEM_VARS }
        for (const item of items) map[item.code] = item.value
        return map
      } catch {
        // 开发期 API 未就绪时不缓存失败，下次请求自动重试；构建期直接报错避免产出错误站点。
        varsCache = null
        if (!import.meta.env.DEV) throw new Error('构建公开站时无法获取系统变量（/api/public/system-vars）')
        return { ...DEFAULT_SYSTEM_VARS }
      }
    })()
  }
  return varsCache
}

const DEFAULT_NAV_ITEMS: PublicNavItem[] = [
  { label: '作品', url: '/works/', target_blank: false },
  { label: '简历', url: '/resume/', target_blank: false },
  { label: '博客', url: '/blog/', target_blank: false },
  { label: '联系', url: '/contact/', target_blank: false },
  { label: '搜索', url: '/search/', target_blank: false },
]

let navCache: Promise<PublicNavItem[]> | null = null

/** 单次构建/开发进程只拉取一次顶部导航；开发期接口未就绪时回退默认导航。 */
export function getNavigationItems(): Promise<PublicNavItem[]> {
  if (!navCache) {
    navCache = (async () => {
      try {
        const client = await publicClient()
        return await client.getNavigation()
      } catch {
        navCache = null
        if (!import.meta.env.DEV) throw new Error('构建公开站时无法获取顶部导航（/api/public/navigation）')
        return DEFAULT_NAV_ITEMS
      }
    })()
  }
  return navCache
}

export async function getVars(): Promise<{ vars: SiteVars; t: (key: string) => string }> {
  const vars = await getSystemVars()
  return { vars, t: (key) => vars[key] ?? DEFAULT_SYSTEM_VARS[key] ?? '' }
}

/** 未发布（404）视为没有；其他错误照常抛出，避免把故障静默成空站。 */
async function absentIf404<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw err
  }
}

export function getOptionalDefaultResume(client: PublicClient): Promise<PublicResume | null> {
  return absentIf404(client.getDefaultResume())
}

/** 声明的非默认简历 slug 中实际已发布的版本。 */
export async function getPublishedResumes(client: PublicClient): Promise<PublicResume[]> {
  const results = await Promise.all(RESUME_SLUGS.map((slug) => absentIf404(client.getResume(slug))))
  return results.filter((r): r is PublicResume => r !== null)
}
