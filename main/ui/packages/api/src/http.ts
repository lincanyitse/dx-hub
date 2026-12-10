import { ApiError, type AdminClient, type ClientOptions, type WorkListQuery } from './client'
import type {
  CurrentUser,
  LayoutPreference,
  LoginRequest,
  LoginResponse,
  NavigationTree,
  Permission,
  PermissionCode,
  Tag,
  WorkCreate,
  WorkDetail,
  WorkList,
  WorkUpdate,
} from './types'

type RequestOptions = {
  method?: string
  body?: unknown
  query?: Record<string, string | number | undefined>
}

export function createHttpClient(options: ClientOptions): AdminClient {
  const base = (options.baseUrl ?? '').replace(/\/$/, '')
  let unauthorizedNotified = false

  async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const url = new URL(base + path, location.origin)
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
    }

    const headers: Record<string, string> = { Accept: 'application/json' }
    const token = options.getToken()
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

  return {
    login: (body: LoginRequest) => request<LoginResponse>('/api/admin/auth/login', { method: 'POST', body }),
    logout: () => request<void>('/api/admin/auth/logout', { method: 'POST' }),
    me: () => request<CurrentUser>('/api/admin/auth/me'),

    navigation: () => request<NavigationTree>('/api/admin/navigation'),
    listPermissions: () => request<{ items: Permission[] }>('/api/admin/permissions').then((r) => r.items),

    getLayoutPreference: () =>
      request<LayoutPreference>('/api/admin/preferences/layout').catch((e) => {
        if (e instanceof ApiError && e.status === 404) return null
        throw e
      }),
    setLayoutPreference: (pref: LayoutPreference) => request<LayoutPreference>('/api/admin/preferences/layout', { method: 'PUT', body: pref }),

    listTags: () => request<{ items: Tag[] }>('/api/admin/tags').then((r) => r.items),

    listWorks: (query: WorkListQuery = {}) =>
      request<WorkList>('/api/admin/works', {
        query: {
          page: query.page,
          size: query.size,
          status: query.status,
          q: query.q,
          tag: query.tag,
        },
      }),
    getWork: (id) => request<WorkDetail>(`/api/admin/works/${id}`),
    createWork: (body: WorkCreate) => request<WorkDetail>('/api/admin/works', { method: 'POST', body }),
    updateWork: (id, body: WorkUpdate) => request<WorkDetail>(`/api/admin/works/${id}`, { method: 'PATCH', body }),
    deleteWork: (id) => request<void>(`/api/admin/works/${id}`, { method: 'DELETE' }),
  }
}

// Kept for callers that only need the shape of a permission list.
export type PermissionCodeName = PermissionCode
