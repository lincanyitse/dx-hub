import { ApiError, type ApiIssue, type ApiMode } from '../client'
import type {
  Category,
  InquiryCreate,
  InquiryCreated,
  PageViewCreate,
  PostList,
  PublicDicts,
  PublicNavItem,
  PublicPageLayoutOut,
  PublicPostDetail,
  PublicResume,
  PublicSeriesDetail,
  PublicSiteInfo,
  PublicSystemVars,
  PublicTemplateBrief,
  PublicWorkDetail,
  Tag,
  WorkList,
} from '../types'

export type { ApiMode }

export interface PublicListQuery {
  page?: number
  size?: number
  tag?: string
  category?: string
  series?: string
}

export interface PublicClient {
  listWorks(query?: PublicListQuery): Promise<WorkList>
  getWork(slug: string): Promise<PublicWorkDetail>
  listPosts(query?: PublicListQuery): Promise<PostList>
  getPost(slug: string): Promise<PublicPostDetail>
  listSeries(): Promise<PublicSeriesDetail[]>
  getSeries(slug: string): Promise<PublicSeriesDetail>
  getDefaultResume(): Promise<PublicResume>
  getResume(slug: string): Promise<PublicResume>
  listCategories(): Promise<Category[]>
  listTags(): Promise<Tag[]>
  listDicts(): Promise<PublicDicts>
  getSystemVars(): Promise<PublicSystemVars>
  getSiteInfo(): Promise<PublicSiteInfo>
  getPageLayout(params: { page: 'home' | 'blog' } | { code: string }): Promise<PublicPageLayoutOut>
  listPublicPageTemplates(): Promise<PublicTemplateBrief[]>
  getNavigation(): Promise<PublicNavItem[]>
  trackPageView(body: PageViewCreate): Promise<void>
  submitInquiry(body: InquiryCreate): Promise<InquiryCreated>
}

export interface PublicClientOptions {
  mode: ApiMode
  baseUrl?: string
}

export { ApiError }
export type { ApiIssue }
