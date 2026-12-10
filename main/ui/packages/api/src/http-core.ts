import { ApiError } from './client'

export interface RequestOptions {
  method?: string
  body?: unknown
  query?: Record<string, string | number | undefined>
}

export interface RequestInit2 {
  baseUrl?: string
  getToken?: () => string | null
  onUnauthorized?: () => void
}

/** Relative URLs need an origin: the browser has one, Node (SSG build) may not. */
function origin(): string {
  return typeof location === 'undefined' ? 'http://localhost' : location.origin
}

export function createRequester(options: RequestInit2 = {}) {
  const base = (options.baseUrl ?? '').replace(/\/$/, '')
  let unauthorizedNotified = false

  async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const url = new URL(base + path, origin())
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
    }

    const headers: Record<string, string> = { Accept: 'application/json' }
    const token = options.getToken?.()
    if (token) headers.Authorization = `Bearer ${token}`
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'

    const res = await fetch(url.toString(), {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })

    if (res.status === 204) return undefined as T

    const payload = await res.json().catch(() => null)

    if (!res.ok) {
      if (res.status === 401 && !unauthorizedNotified) {
        unauthorizedNotified = true
        options.onUnauthorized?.()
      }
      if (res.status === 422 && payload && Array.isArray(payload.detail)) {
        throw new ApiError(422, '请求校验失败', payload.detail)
      }
      const detail = payload && typeof payload.detail === 'string' ? payload.detail : `请求失败（HTTP ${res.status}）`
      throw new ApiError(res.status, detail)
    }

    return payload as T
  }

  const items = <T>(path: string, query?: RequestOptions['query']) => request<{ items: T[] }>(path, { query }).then((r) => r.items)

  return { request, items }
}
