export const API_MODE: 'mock' | 'http' = import.meta.env.PUBLIC_API_MODE === 'mock' ? 'mock' : 'http'

// 浏览器端默认同源（由前端容器转发 /api）；SSG 构建期用 PUBLIC_API_SSR_BASE_URL 直连内部 API。
export const API_BASE_URL = (import.meta.env.SSR ? import.meta.env.PUBLIC_API_SSR_BASE_URL : undefined) ?? import.meta.env.PUBLIC_API_BASE_URL ?? ''

export const SITE_URL = import.meta.env.PUBLIC_SITE_URL ?? 'http://localhost:4321'

/**
 * The public contract has no resume list endpoint — only the default resume and
 * one by slug — so non-default versions must be declared up front.
 */
export const RESUME_SLUGS = (import.meta.env.PUBLIC_RESUME_SLUGS ?? 'english')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
