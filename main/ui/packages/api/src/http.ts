import { ApiError, type AdminClient, type ClientOptions, type InquiryListQuery, type LogListQuery, type PostListQuery, type UserListQuery, type WorkListQuery } from './client'
import type {
  Category,
  CurrentUser,
  DictItem,
  DictType,
  InquiryDetail,
  InquiryList,
  InquiryNote,
  LayoutPreference,
  LoginRequest,
  LoginResponse,
  MenuNode,
  MenuTree,
  NavigationTree,
  OperationLogList,
  Permission,
  PostDetail,
  PostList,
  ResumeDetail,
  ResumeSummary,
  RoleDetail,
  RoleSummary,
  Tag,
  UserDetail,
  UserList,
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

  const items = <T>(path: string, query?: RequestOptions['query']) => request<{ items: T[] }>(path, { query }).then((r) => r.items)

  return {
    login: (body: LoginRequest) => request<LoginResponse>('/api/admin/auth/login', { method: 'POST', body }),
    logout: () => request<void>('/api/admin/auth/logout', { method: 'POST' }),
    me: () => request<CurrentUser>('/api/admin/auth/me'),

    navigation: () => request<NavigationTree>('/api/admin/navigation'),
    listPermissions: () => items<Permission>('/api/admin/permissions'),

    getLayoutPreference: () =>
      request<LayoutPreference>('/api/admin/preferences/layout').catch((e) => {
        if (e instanceof ApiError && e.status === 404) return null
        throw e
      }),
    setLayoutPreference: (pref) => request<LayoutPreference>('/api/admin/preferences/layout', { method: 'PUT', body: pref }),

    listTags: () => items<Tag>('/api/admin/tags'),
    listCategories: () => items<Category>('/api/admin/categories'),

    listWorks: (query: WorkListQuery = {}) =>
      request('/api/admin/works', {
        query: { page: query.page, size: query.size, status: query.status, q: query.q, tag: query.tag },
      }),
    getWork: (id) => request(`/api/admin/works/${id}`),
    createWork: (body) => request('/api/admin/works', { method: 'POST', body }),
    updateWork: (id, body) => request(`/api/admin/works/${id}`, { method: 'PATCH', body }),
    deleteWork: (id) => request<void>(`/api/admin/works/${id}`, { method: 'DELETE' }),

    listPosts: (query: PostListQuery = {}) =>
      request<PostList>('/api/admin/posts', {
        query: {
          page: query.page,
          size: query.size,
          status: query.status,
          q: query.q,
          category: query.category,
          tag: query.tag,
        },
      }),
    getPost: (id) => request<PostDetail>(`/api/admin/posts/${id}`),
    createPost: (body) => request<PostDetail>('/api/admin/posts', { method: 'POST', body }),
    updatePost: (id, body) => request<PostDetail>(`/api/admin/posts/${id}`, { method: 'PATCH', body }),
    deletePost: (id) => request<void>(`/api/admin/posts/${id}`, { method: 'DELETE' }),

    listInquiries: (query: InquiryListQuery = {}) =>
      request<InquiryList>('/api/admin/inquiries', {
        query: { page: query.page, size: query.size, status: query.status, q: query.q },
      }),
    getInquiry: (id) => request<InquiryDetail>(`/api/admin/inquiries/${id}`),
    updateInquiry: (id, body) => request<InquiryDetail>(`/api/admin/inquiries/${id}`, { method: 'PATCH', body }),
    addInquiryNote: (id, body) => request<InquiryNote>(`/api/admin/inquiries/${id}/notes`, { method: 'POST', body: { body } }),

    listResumes: () => items<ResumeSummary>('/api/admin/resumes'),
    getResume: (id) => request<ResumeDetail>(`/api/admin/resumes/${id}`),
    createResume: (body) => request<ResumeDetail>('/api/admin/resumes', { method: 'POST', body }),
    updateResume: (id, body) => request<ResumeDetail>(`/api/admin/resumes/${id}`, { method: 'PATCH', body }),
    deleteResume: (id) => request<void>(`/api/admin/resumes/${id}`, { method: 'DELETE' }),
    setDefaultResume: (id) => request<ResumeDetail>(`/api/admin/resumes/${id}/default`, { method: 'POST' }),

    listUsers: (query: UserListQuery = {}) =>
      request<UserList>('/api/admin/users', {
        query: { page: query.page, size: query.size, q: query.q, status: query.status, role_id: query.role_id },
      }),
    getUser: (id) => request<UserDetail>(`/api/admin/users/${id}`),
    createUser: (body) => request<UserDetail>('/api/admin/users', { method: 'POST', body }),
    updateUser: (id, body) => request<UserDetail>(`/api/admin/users/${id}`, { method: 'PATCH', body }),
    resetUserPassword: (id, password) => request<void>(`/api/admin/users/${id}/password`, { method: 'PUT', body: { new_password: password } }),

    listRoles: () => items<RoleSummary>('/api/admin/roles'),
    getRole: (id) => request<RoleDetail>(`/api/admin/roles/${id}`),
    createRole: (body) => request<RoleDetail>('/api/admin/roles', { method: 'POST', body }),
    updateRole: (id, body) => request<RoleDetail>(`/api/admin/roles/${id}`, { method: 'PATCH', body }),
    deleteRole: (id) => request<void>(`/api/admin/roles/${id}`, { method: 'DELETE' }),
    setRolePermissions: (id, codes) =>
      request<RoleDetail>(`/api/admin/roles/${id}/permissions`, {
        method: 'PUT',
        body: { permission_codes: codes },
      }),

    listMenus: () => request<MenuTree>('/api/admin/menus'),
    createMenu: (body) => request<MenuNode>('/api/admin/menus', { method: 'POST', body }),
    updateMenu: (id, body) => request<MenuNode>(`/api/admin/menus/${id}`, { method: 'PATCH', body }),
    deleteMenu: (id) => request<void>(`/api/admin/menus/${id}`, { method: 'DELETE' }),

    listDictTypes: () => items<DictType>('/api/admin/dict-types'),
    createDictType: (body) => request<DictType>('/api/admin/dict-types', { method: 'POST', body }),
    updateDictType: (id, body) => request<DictType>(`/api/admin/dict-types/${id}`, { method: 'PATCH', body }),
    deleteDictType: (id) => request<void>(`/api/admin/dict-types/${id}`, { method: 'DELETE' }),
    listDictItems: (typeId) => items<DictItem>(`/api/admin/dict-types/${typeId}/items`),
    createDictItem: (typeId, body) => request<DictItem>(`/api/admin/dict-types/${typeId}/items`, { method: 'POST', body }),
    updateDictItem: (typeId, itemId, body) => request<DictItem>(`/api/admin/dict-types/${typeId}/items/${itemId}`, { method: 'PATCH', body }),
    deleteDictItem: (typeId, itemId) => request<void>(`/api/admin/dict-types/${typeId}/items/${itemId}`, { method: 'DELETE' }),

    listLogs: (query: LogListQuery = {}) =>
      request<OperationLogList>('/api/admin/logs', {
        query: {
          page: query.page,
          size: query.size,
          q: query.q,
          user_id: query.user_id,
          action: query.action,
          from: query.from,
          to: query.to,
        },
      }),
  }
}
