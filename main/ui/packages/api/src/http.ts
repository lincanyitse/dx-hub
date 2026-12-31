import {
  ApiError,
  type AdminClient,
  type ClientOptions,
  type InquiryListQuery,
  type LogListQuery,
  type MediaListQuery,
  type PostListQuery,
  type SiteBuildListQuery,
  type SystemVarListQuery,
  type UserListQuery,
  type WorkListQuery,
} from './client'
import { createRequester } from './http-core'
import type {
  BackupFile,
  BackupRestoreResult,
  Category,
  ColumnItemListOut,
  ColumnItemOut,
  CurrentUser,
  DashboardSummary,
  DictItem,
  DictType,
  InitRequest,
  InitStatus,
  InquiryDetail,
  InquiryList,
  InquiryNote,
  LayoutPreference,
  LoginRequest,
  LoginResponse,
  MediaAsset,
  MediaAssetList,
  MediaDetail,
  MenuNode,
  MenuTree,
  NavigationTree,
  OperationLogList,
  PageColumnListOut,
  PageColumnOut,
  PageTemplateListOut,
  PageTemplateOut,
  Permission,
  PostBatchUpdateResult,
  PostDetail,
  PostImportResult,
  PostList,
  PostSeriesOut,
  RemovedCountOut,
  ResumeDetail,
  ResumeSummary,
  RoleDetail,
  RoleSummary,
  SiteBuilderSettings,
  SiteBuildRunList,
  SiteBuildStatus,
  SiteNavItemListOut,
  SiteNavItemOut,
  StorageSettingsOut,
  SystemVar,
  SystemVarList,
  Tag,
  UserDetail,
  UserList,
} from './types'

export function createHttpClient(options: ClientOptions): AdminClient {
  const { request, items } = createRequester(options)

  return {
    initStatus: () => request<InitStatus>('/api/admin/auth/init-status'),
    init: (body: InitRequest) => request<LoginResponse>('/api/admin/auth/init', { method: 'POST', body }),
    login: (body: LoginRequest) => request<LoginResponse>('/api/admin/auth/login', { method: 'POST', body }),
    logout: () => request<void>('/api/admin/auth/logout', { method: 'POST' }),
    me: () => request<CurrentUser>('/api/admin/auth/me'),

    dashboard: () => request<DashboardSummary>('/api/admin/dashboard'),
    siteBuildStatus: () => request<SiteBuildStatus>('/api/admin/site/rebuild'),
    rebuildSite: () => request<SiteBuildStatus>('/api/admin/site/rebuild', { method: 'POST' }),
    siteSettings: () => request<SiteBuilderSettings>('/api/admin/site/settings'),
    updateSiteSettings: (body) => request<SiteBuilderSettings>('/api/admin/site/settings', { method: 'PUT', body }),
    siteBuilds: (query: SiteBuildListQuery = {}) => request<SiteBuildRunList>('/api/admin/site/builds', { query: { page: query.page, size: query.size } }),
    exportBackup: () => request<BackupFile>('/api/admin/backup'),
    restoreBackup: (body) => request<BackupRestoreResult>('/api/admin/backup/restore', { method: 'POST', body }),
    navigation: () => request<NavigationTree>('/api/admin/navigation'),
    listPermissions: () => items<Permission>('/api/admin/permissions'),

    listMedia: (query: MediaListQuery = {}) =>
      request<MediaAssetList>('/api/admin/media', {
        query: { page: query.page, size: query.size, q: query.q, kind: query.kind },
      }),
    getMedia: (id) => request<MediaDetail>(`/api/admin/media/${id}`),
    uploadMedia: async (file) => {
      const form = new FormData()
      form.append('file', file)
      const headers: Record<string, string> = { Accept: 'application/json' }
      const token = options.getToken()
      if (token) headers.Authorization = `Bearer ${token}`
      const url = new URL((options.baseUrl ?? '').replace(/\/$/, '') + '/api/admin/media', location.origin)
      const res = await fetch(url.toString(), { method: 'POST', headers, body: form })
      const payload = await res.json().catch(() => null)
      if (!res.ok) {
        const detail = payload && typeof payload.detail === 'string' ? payload.detail : `请求失败（HTTP ${res.status}）`
        throw new ApiError(res.status, detail)
      }
      return payload as MediaAsset
    },
    deleteMedia: (id) => request<void>(`/api/admin/media/${id}`, { method: 'DELETE' }),

    storageSettings: () => request<StorageSettingsOut>('/api/admin/storage/settings'),
    updateStorageSettings: (body) => request<StorageSettingsOut>('/api/admin/storage/settings', { method: 'PUT', body }),
    testStorage: (body) => request('/api/admin/storage/test', { method: 'POST', body }),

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
          series: query.series,
          ungrouped: query.ungrouped ? 'true' : undefined,
          order: query.order,
        },
      }),
    listSeries: () => items<PostSeriesOut>('/api/admin/series'),
    createSeries: (body) => request<PostSeriesOut>('/api/admin/series', { method: 'POST', body }),
    updateSeries: (id, body) => request<PostSeriesOut>(`/api/admin/series/${id}`, { method: 'PATCH', body }),
    deleteSeries: (id) => request<void>(`/api/admin/series/${id}`, { method: 'DELETE' }),
    getPost: (id) => request<PostDetail>(`/api/admin/posts/${id}`),
    createPost: (body) => request<PostDetail>('/api/admin/posts', { method: 'POST', body }),
    importPosts: (body) => request<PostImportResult>('/api/admin/posts/import', { method: 'POST', body }),
    batchUpdatePosts: (body) => request<PostBatchUpdateResult>('/api/admin/posts/batch-update', { method: 'POST', body }),
    listPageTemplates: () => items<PageTemplateOut>('/api/admin/page-templates'),
    createPageTemplate: (body) => request<PageTemplateOut>('/api/admin/page-templates', { method: 'POST', body }),
    updatePageTemplate: (id, body) => request<PageTemplateOut>(`/api/admin/page-templates/${id}`, { method: 'PATCH', body }),
    orderPageTemplates: async (ids) => (await request<PageTemplateListOut>('/api/admin/page-templates/order', { method: 'POST', body: { ids } })).items,
    activatePageTemplate: (id) => request<PageTemplateOut>(`/api/admin/page-templates/${id}/activate`, { method: 'POST' }),
    deletePageTemplate: (id) => request<void>(`/api/admin/page-templates/${id}`, { method: 'DELETE' }),

    listPageColumns: (templateId?: number) => items<PageColumnOut>('/api/admin/page-columns', { template_id: templateId }),
    createPageColumn: (body) => request<PageColumnOut>('/api/admin/page-columns', { method: 'POST', body }),
    updatePageColumn: (id, body) => request<PageColumnOut>(`/api/admin/page-columns/${id}`, { method: 'PATCH', body }),
    orderPageColumns: async (ids) => (await request<PageColumnListOut>('/api/admin/page-columns/order', { method: 'POST', body: { ids } })).items,
    deletePageColumn: (id) => request<void>(`/api/admin/page-columns/${id}`, { method: 'DELETE' }),

    listColumnItems: (columnId) => items<ColumnItemOut>('/api/admin/page-column-items', { column_id: columnId }),
    addColumnItems: async (body) => (await request<ColumnItemListOut>('/api/admin/page-column-items', { method: 'POST', body })).items,
    orderColumnItems: async (ids) => (await request<ColumnItemListOut>('/api/admin/page-column-items/order', { method: 'POST', body: { ids } })).items,
    updateColumnItem: (id, body) => request<ColumnItemOut>(`/api/admin/page-column-items/${id}`, { method: 'PATCH', body }),
    removeColumnItems: async (ids) => (await request<RemovedCountOut>('/api/admin/page-column-items/remove', { method: 'POST', body: { ids } })).removed,

    listSiteNav: () => items<SiteNavItemOut>('/api/admin/site-nav'),
    createSiteNavItem: (body) => request<SiteNavItemOut>('/api/admin/site-nav', { method: 'POST', body }),
    updateSiteNavItem: (id, body) => request<SiteNavItemOut>(`/api/admin/site-nav/${id}`, { method: 'PATCH', body }),
    orderSiteNav: async (ids) => (await request<SiteNavItemListOut>('/api/admin/site-nav/order', { method: 'POST', body: { ids } })).items,
    deleteSiteNavItem: (id) => request<void>(`/api/admin/site-nav/${id}`, { method: 'DELETE' }),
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

    listSystemVars: (query: SystemVarListQuery = {}) =>
      request<SystemVarList>('/api/admin/sysvars', {
        query: { page: query.page, size: query.size, q: query.q, group_code: query.group_code, status: query.status },
      }),
    createSystemVar: (body) => request<SystemVar>('/api/admin/sysvars', { method: 'POST', body }),
    updateSystemVar: (id, body) => request<SystemVar>(`/api/admin/sysvars/${id}`, { method: 'PATCH', body }),
    deleteSystemVar: (id) => request<void>(`/api/admin/sysvars/${id}`, { method: 'DELETE' }),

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
