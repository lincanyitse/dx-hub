import { createPublicClient, type PublicClient } from '@dx-hub/api/public'

import { API_BASE_URL, API_MODE, SITE_URL } from './env'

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
