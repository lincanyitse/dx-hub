import type { CurrentUser, LayoutPreference, LoginRequest, LoginResponse, NavigationTree, Permission, Tag, WorkCreate, WorkDetail, WorkList, WorkUpdate } from './types'

export type ApiMode = 'mock' | 'http'

export interface WorkListQuery {
  page?: number
  size?: number
  status?: 'draft' | 'published'
  q?: string
  tag?: string
}

export interface AdminClient {
  login(body: LoginRequest): Promise<LoginResponse>
  logout(): Promise<void>
  me(): Promise<CurrentUser>

  navigation(): Promise<NavigationTree>
  listPermissions(): Promise<Permission[]>

  getLayoutPreference(): Promise<LayoutPreference | null>
  setLayoutPreference(pref: LayoutPreference): Promise<LayoutPreference>

  listTags(): Promise<Tag[]>

  listWorks(query?: WorkListQuery): Promise<WorkList>
  getWork(id: number): Promise<WorkDetail>
  createWork(body: WorkCreate): Promise<WorkDetail>
  updateWork(id: number, body: WorkUpdate): Promise<WorkDetail>
  deleteWork(id: number): Promise<void>
}

export interface ApiIssue {
  loc: (string | number)[]
  msg: string
  type: string
}

export class ApiError extends Error {
  readonly status: number
  readonly detail: string
  readonly issues: ApiIssue[]

  constructor(status: number, detail: string, issues: ApiIssue[] = []) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
    this.issues = issues
  }
}

export interface ClientOptions {
  mode: ApiMode
  baseUrl?: string
  getToken: () => string | null
  onUnauthorized?: () => void
}

export async function createClient(options: ClientOptions): Promise<AdminClient> {
  if (options.mode === 'mock') {
    const { createMockClient } = await import('./mock')
    return createMockClient(options)
  }
  const { createHttpClient } = await import('./http')
  return createHttpClient(options)
}
