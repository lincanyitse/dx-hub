import { createRequester } from '../http-core'
import type {
  Category,
  InquiryCreate,
  InquiryCreated,
  PageViewCreate,
  PostList,
  PublicDicts,
  PublicPageLayoutOut,
  PublicPostDetail,
  PublicResume,
  PublicSeriesDetail,
  PublicSiteInfo,
  PublicSystemVars,
  PublicWorkDetail,
  Tag,
  WorkList,
} from '../types'
import type { PublicClient, PublicClientOptions, PublicListQuery } from './client'

export function createHttpPublicClient(options: PublicClientOptions): PublicClient {
  const base = (options.baseUrl ?? '').replace(/\/$/, '')
  // Relative URLs only work when an origin exists (dev server, browser).
  if (!base && typeof location === 'undefined') {
    throw new Error('HTTP 模式需要 PUBLIC_API_BASE_URL；构建时不能用相对地址。')
  }

  const { request, items } = createRequester({ baseUrl: base })

  return {
    listWorks: (q: PublicListQuery = {}) => request<WorkList>('/api/public/works', { query: { page: q.page, size: q.size, tag: q.tag } }),
    getWork: (slug) => request<PublicWorkDetail>(`/api/public/works/${encodeURIComponent(slug)}`),
    listPosts: (q: PublicListQuery = {}) =>
      request<PostList>('/api/public/posts', {
        query: { page: q.page, size: q.size, tag: q.tag, category: q.category, series: q.series },
      }),
    getPost: (slug) => request<PublicPostDetail>(`/api/public/posts/${encodeURIComponent(slug)}`),
    listSeries: () => items<PublicSeriesDetail>('/api/public/series'),
    getSeries: (slug) => request<PublicSeriesDetail>(`/api/public/series/${encodeURIComponent(slug)}`),
    getDefaultResume: () => request<PublicResume>('/api/public/resume'),
    getResume: (slug) => request<PublicResume>(`/api/public/resumes/${encodeURIComponent(slug)}`),
    listCategories: () => items<Category>('/api/public/categories'),
    listTags: () => items<Tag>('/api/public/tags'),
    listDicts: () => request<PublicDicts>('/api/public/dicts'),
    getSystemVars: () => request<PublicSystemVars>('/api/public/system-vars'),
    getSiteInfo: () => request<PublicSiteInfo>('/api/public/site-info'),
    getPageLayout: (params) => request<PublicPageLayoutOut>('/api/public/page-layout', { query: { ...params } }),
    listPublicPageTemplates: () => items('/api/public/page-templates'),
    getNavigation: () => items('/api/public/navigation'),
    trackPageView: (body: PageViewCreate) => request<void>('/api/public/pageviews', { method: 'POST', body }),
    submitInquiry: (body: InquiryCreate) => request<InquiryCreated>('/api/public/inquiries', { method: 'POST', body }),
  }
}
