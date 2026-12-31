import type {
  BackupFile,
  BackupRestoreResult,
  Category,
  ColumnItemAddRequest,
  ColumnItemOut,
  ColumnItemUpdate,
  CurrentUser,
  DashboardSummary,
  DictItem,
  DictItemInput,
  DictType,
  DictTypeInput,
  InitRequest,
  InitStatus,
  InquiryDetail,
  InquiryList,
  InquiryNote,
  InquiryUpdate,
  LayoutPreference,
  LoginRequest,
  LoginResponse,
  MediaAsset,
  MediaAssetList,
  MediaDetail,
  MenuInput,
  MenuNode,
  MenuTree,
  NavigationTree,
  OperationLogList,
  PageColumnInput,
  PageColumnOut,
  PageColumnUpdate,
  PageTemplateInput,
  PageTemplateOut,
  PageTemplateUpdate,
  Permission,
  PermissionCode,
  PostBatchUpdateRequest,
  PostBatchUpdateResult,
  PostCreate,
  PostDetail,
  PostImportRequest,
  PostImportResult,
  PostList,
  PostSeriesInput,
  PostSeriesOut,
  PostSeriesUpdate,
  PostUpdate,
  ResumeCreate,
  ResumeDetail,
  ResumeSummary,
  ResumeUpdate,
  RoleDetail,
  RoleInput,
  RoleSummary,
  SiteBuilderSettings,
  SiteBuilderSettingsInput,
  SiteBuildRunList,
  SiteBuildStatus,
  SiteNavItemInput,
  SiteNavItemOut,
  SiteNavItemUpdate,
  StorageSettingsInput,
  StorageSettingsOut,
  StorageTestResult,
  SystemVar,
  SystemVarCreate,
  SystemVarList,
  SystemVarUpdate,
  Tag,
  UserCreate,
  UserDetail,
  UserList,
  UserUpdate,
  WorkCreate,
  WorkDetail,
  WorkList,
  WorkUpdate,
} from './types'

export type ApiMode = 'mock' | 'http'

export interface WorkListQuery {
  page?: number
  size?: number
  status?: 'draft' | 'published'
  q?: string
  tag?: string
}

export interface PostListQuery {
  page?: number
  size?: number
  status?: 'draft' | 'published' | 'scheduled'
  q?: string
  category?: string
  tag?: string
  series?: string
  ungrouped?: boolean
  order?: 'published_desc' | 'chapter'
}

export interface InquiryListQuery {
  page?: number
  size?: number
  status?: 'new' | 'following' | 'won' | 'closed'
  q?: string
}

export interface MediaListQuery {
  page?: number
  size?: number
  q?: string
  kind?: 'image' | 'pdf'
}

export interface AdminClient {
  initStatus(): Promise<InitStatus>
  init(body: InitRequest): Promise<LoginResponse>
  login(body: LoginRequest): Promise<LoginResponse>
  logout(): Promise<void>
  me(): Promise<CurrentUser>

  dashboard(): Promise<DashboardSummary>
  siteBuildStatus(): Promise<SiteBuildStatus>
  rebuildSite(): Promise<SiteBuildStatus>
  siteSettings(): Promise<SiteBuilderSettings>
  updateSiteSettings(body: SiteBuilderSettingsInput): Promise<SiteBuilderSettings>
  siteBuilds(query?: SiteBuildListQuery): Promise<SiteBuildRunList>
  exportBackup(): Promise<BackupFile>
  restoreBackup(body: BackupFile): Promise<BackupRestoreResult>
  navigation(): Promise<NavigationTree>
  listPermissions(): Promise<Permission[]>

  listMedia(query?: MediaListQuery): Promise<MediaAssetList>
  getMedia(id: number): Promise<MediaDetail>
  uploadMedia(file: File): Promise<MediaAsset>
  deleteMedia(id: number): Promise<void>

  storageSettings(): Promise<StorageSettingsOut>
  updateStorageSettings(body: StorageSettingsInput): Promise<StorageSettingsOut>
  testStorage(body: StorageSettingsInput): Promise<StorageTestResult>

  getLayoutPreference(): Promise<LayoutPreference | null>
  setLayoutPreference(pref: LayoutPreference): Promise<LayoutPreference>

  listTags(): Promise<Tag[]>
  listCategories(): Promise<Category[]>

  listWorks(query?: WorkListQuery): Promise<WorkList>
  getWork(id: number): Promise<WorkDetail>
  createWork(body: WorkCreate): Promise<WorkDetail>
  updateWork(id: number, body: WorkUpdate): Promise<WorkDetail>
  deleteWork(id: number): Promise<void>

  listPosts(query?: PostListQuery): Promise<PostList>
  listSeries(): Promise<PostSeriesOut[]>
  createSeries(body: PostSeriesInput): Promise<PostSeriesOut>
  updateSeries(id: number, body: PostSeriesUpdate): Promise<PostSeriesOut>
  deleteSeries(id: number): Promise<void>
  getPost(id: number): Promise<PostDetail>
  createPost(body: PostCreate): Promise<PostDetail>
  importPosts(body: PostImportRequest): Promise<PostImportResult>
  batchUpdatePosts(body: PostBatchUpdateRequest): Promise<PostBatchUpdateResult>
  listPageTemplates(): Promise<PageTemplateOut[]>
  createPageTemplate(body: PageTemplateInput): Promise<PageTemplateOut>
  updatePageTemplate(id: number, body: PageTemplateUpdate): Promise<PageTemplateOut>
  orderPageTemplates(ids: number[]): Promise<PageTemplateOut[]>
  activatePageTemplate(id: number): Promise<PageTemplateOut>
  deletePageTemplate(id: number): Promise<void>

  listPageColumns(templateId?: number): Promise<PageColumnOut[]>
  createPageColumn(body: PageColumnInput): Promise<PageColumnOut>
  updatePageColumn(id: number, body: PageColumnUpdate): Promise<PageColumnOut>
  orderPageColumns(ids: number[]): Promise<PageColumnOut[]>
  deletePageColumn(id: number): Promise<void>

  listColumnItems(columnId: number): Promise<ColumnItemOut[]>
  addColumnItems(body: ColumnItemAddRequest): Promise<ColumnItemOut[]>
  orderColumnItems(ids: number[]): Promise<ColumnItemOut[]>
  updateColumnItem(id: number, body: ColumnItemUpdate): Promise<ColumnItemOut>
  removeColumnItems(ids: number[]): Promise<number>

  listSiteNav(): Promise<SiteNavItemOut[]>
  createSiteNavItem(body: SiteNavItemInput): Promise<SiteNavItemOut>
  updateSiteNavItem(id: number, body: SiteNavItemUpdate): Promise<SiteNavItemOut>
  orderSiteNav(ids: number[]): Promise<SiteNavItemOut[]>
  deleteSiteNavItem(id: number): Promise<void>
  updatePost(id: number, body: PostUpdate): Promise<PostDetail>
  deletePost(id: number): Promise<void>

  listInquiries(query?: InquiryListQuery): Promise<InquiryList>
  getInquiry(id: number): Promise<InquiryDetail>
  updateInquiry(id: number, body: InquiryUpdate): Promise<InquiryDetail>
  addInquiryNote(id: number, body: string): Promise<InquiryNote>

  listResumes(): Promise<ResumeSummary[]>
  getResume(id: number): Promise<ResumeDetail>
  createResume(body: ResumeCreate): Promise<ResumeDetail>
  updateResume(id: number, body: ResumeUpdate): Promise<ResumeDetail>
  deleteResume(id: number): Promise<void>
  setDefaultResume(id: number): Promise<ResumeDetail>

  listUsers(query?: UserListQuery): Promise<UserList>
  getUser(id: number): Promise<UserDetail>
  createUser(body: UserCreate): Promise<UserDetail>
  updateUser(id: number, body: UserUpdate): Promise<UserDetail>
  resetUserPassword(id: number, password: string): Promise<void>

  listRoles(): Promise<RoleSummary[]>
  getRole(id: number): Promise<RoleDetail>
  createRole(body: RoleInput): Promise<RoleDetail>
  updateRole(id: number, body: RoleInput): Promise<RoleDetail>
  deleteRole(id: number): Promise<void>
  setRolePermissions(id: number, codes: PermissionCode[]): Promise<RoleDetail>

  listMenus(): Promise<MenuTree>
  createMenu(body: MenuInput): Promise<MenuNode>
  updateMenu(id: number, body: MenuInput): Promise<MenuNode>
  deleteMenu(id: number): Promise<void>

  listDictTypes(): Promise<DictType[]>
  createDictType(body: DictTypeInput): Promise<DictType>
  updateDictType(id: number, body: DictTypeInput): Promise<DictType>
  deleteDictType(id: number): Promise<void>
  listDictItems(typeId: number): Promise<DictItem[]>
  createDictItem(typeId: number, body: DictItemInput): Promise<DictItem>
  updateDictItem(typeId: number, itemId: number, body: DictItemInput): Promise<DictItem>
  deleteDictItem(typeId: number, itemId: number): Promise<void>

  listSystemVars(query?: SystemVarListQuery): Promise<SystemVarList>
  createSystemVar(body: SystemVarCreate): Promise<SystemVar>
  updateSystemVar(id: number, body: SystemVarUpdate): Promise<SystemVar>
  deleteSystemVar(id: number): Promise<void>

  listLogs(query?: LogListQuery): Promise<OperationLogList>
}

export interface SystemVarListQuery {
  page?: number
  size?: number
  q?: string
  group_code?: string
  status?: 'enabled' | 'disabled'
}

export interface UserListQuery {
  page?: number
  size?: number
  q?: string
  status?: 'enabled' | 'disabled'
  role_id?: number
}

export interface LogListQuery {
  page?: number
  size?: number
  q?: string
  user_id?: number
  action?: string
  from?: string
  to?: string
}

export interface SiteBuildListQuery {
  page?: number
  size?: number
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
