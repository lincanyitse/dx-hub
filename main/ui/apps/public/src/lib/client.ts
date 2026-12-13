import { createPublicClient, ApiError, type PublicClient, type PublicResume } from '@dx-hub/api/public'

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
