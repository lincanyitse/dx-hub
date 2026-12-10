export const API_MODE: 'mock' | 'http' = import.meta.env.PUBLIC_API_MODE === 'http' ? 'http' : 'mock'

export const API_BASE_URL = import.meta.env.PUBLIC_API_BASE_URL ?? ''

export const SITE_URL = import.meta.env.PUBLIC_SITE_URL ?? 'http://localhost:4321'

export const SITE_NAME = 'dx-hub'

/**
 * The public contract has no resume list endpoint — only the default resume and
 * one by slug — so non-default versions must be declared up front.
 */
export const RESUME_SLUGS = (import.meta.env.PUBLIC_RESUME_SLUGS ?? 'english')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
