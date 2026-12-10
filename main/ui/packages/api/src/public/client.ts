import { ApiError, type ApiIssue, type ApiMode } from '../client'
import type { Category, InquiryCreate, InquiryCreated, PostList, PublicPostDetail, PublicResume, PublicWorkDetail, Tag, WorkList } from '../types'

export type { ApiMode }

export interface PublicListQuery {
  page?: number
  size?: number
  tag?: string
  category?: string
}

export interface PublicClient {
  listWorks(query?: PublicListQuery): Promise<WorkList>
  getWork(slug: string): Promise<PublicWorkDetail>
  listPosts(query?: PublicListQuery): Promise<PostList>
  getPost(slug: string): Promise<PublicPostDetail>
  getDefaultResume(): Promise<PublicResume>
  getResume(slug: string): Promise<PublicResume>
  listCategories(): Promise<Category[]>
  listTags(): Promise<Tag[]>
  submitInquiry(body: InquiryCreate): Promise<InquiryCreated>
}

export interface PublicClientOptions {
  mode: ApiMode
  baseUrl?: string
}

export { ApiError }
export type { ApiIssue }
