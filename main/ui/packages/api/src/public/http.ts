import { ApiError } from '../client'
import type { Category, InquiryCreate, InquiryCreated, PostList, PublicPostDetail, PublicResume, PublicWorkDetail, Tag, WorkList } from '../types'
import type { PublicClient, PublicClientOptions, PublicListQuery } from './client'

type RequestOptions = {
  method?: string
  body?: unknown
  query?: Record<string, string | number | undefined>
}

export function createHttpPublicClient(options: PublicClientOptions): PublicClient {
  const base = (options.baseUrl ?? '').replace(/\/$/, '')
  // Relative URLs only work when an origin exists (dev server, browser).
  const hasOrigin = typeof location !== 'undefined'
  if (!base && !hasOrigin) {
    throw new Error('HTTP 模式需要 PUBLIC_API_BASE_URL；构建时不能用相对地址。')
  }

  async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const url = new URL(base + path, typeof location === 'undefined' ? 'http://localhost' : location.origin)
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
    }
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'

    const res = await fetch(url.toString(), {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
    if (res.status === 204) return undefined as T
    const payload = await res.json().catch(() => null)
    if (!res.ok) {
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
    listWorks: (q: PublicListQuery = {}) => request<WorkList>('/api/public/works', { query: { page: q.page, size: q.size, tag: q.tag } }),
    getWork: (slug) => request<PublicWorkDetail>(`/api/public/works/${encodeURIComponent(slug)}`),
    listPosts: (q: PublicListQuery = {}) =>
      request<PostList>('/api/public/posts', {
        query: { page: q.page, size: q.size, tag: q.tag, category: q.category },
      }),
    getPost: (slug) => request<PublicPostDetail>(`/api/public/posts/${encodeURIComponent(slug)}`),
    getDefaultResume: () => request<PublicResume>('/api/public/resume'),
    getResume: (slug) => request<PublicResume>(`/api/public/resumes/${encodeURIComponent(slug)}`),
    listCategories: () => items<Category>('/api/public/categories'),
    listTags: () => items<Tag>('/api/public/tags'),
    submitInquiry: (body: InquiryCreate) => request<InquiryCreated>('/api/public/inquiries', { method: 'POST', body }),
  }
}
