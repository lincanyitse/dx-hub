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
} from '../client'
import { CONTENT_LAYOUTS, isSafeUrl, NATIVE_LAYOUT_PAGES, resolveTemplateUrl, sectionConfig } from '../pageTemplates'
import type {
  Category,
  ColumnItemOut,
  CurrentUser,
  DictItemInput,
  DictTypeInput,
  InquiryNote,
  LoginRequest,
  LoginResponse,
  MediaAsset,
  MediaReference,
  MenuInput,
  NavigationTree,
  OperationLog,
  PageColumnOut,
  PageTemplateOut,
  PermissionCode,
  PostCreate,
  PostDetail,
  PostSeriesInput,
  PostSeriesOut,
  PostSeriesUpdate,
  PostUpdate,
  ResumeCreate,
  ResumeDetail,
  ResumeUpdate,
  RoleInput,
  SectionConfig,
  SiteNavItemOut,
  StorageSettingsInput,
  StorageSettingsOut,
  SystemVarCreate,
  SystemVarUpdate,
  Tag,
  UserCreate,
  UserUpdate,
  WorkCreate,
  WorkDetail,
  WorkSummary,
  WorkUpdate,
} from '../types'
import { authLogin } from './fixtures/auth.login'
import { authLoginEditor } from './fixtures/auth.login.editor'
import { authMe } from './fixtures/auth.me'
import { authMeEditor } from './fixtures/auth.me.editor'
import { logsList } from './fixtures/logs.list'
import { mediaList } from './fixtures/media.list'
import { MOCK_BRAND, MOCK_SITE_SETTINGS } from './runtime'
import { loadStore, persist, staticData } from './store'
import { page } from './util'

const LATENCY = 120

const delay = <T>(value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), LATENCY))
const clone = <T>(v: T): T => structuredClone(v)
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')

// mock 没有构建器，统一返回未配置。
const UNCONFIGURED_SITE = { enabled: false, building: false } as const

const MENU_KEY = 'dxh.mock.menus.v2'

function loadMenuTree(): NavigationTree['items'] {
  try {
    const raw = sessionStorage.getItem(MENU_KEY)
    if (raw) return JSON.parse(raw) as NavigationTree['items']
  } catch {
    /* storage unavailable */
  }
  return staticData.menus()
}

function persistMenuTree(): void {
  try {
    sessionStorage.setItem(MENU_KEY, JSON.stringify(menuTree))
  } catch {
    /* storage unavailable */
  }
}

let menuTree: NavigationTree['items'] = []

const STORAGE_KEY = 'dxh.mock.storage'

function loadStorageCfg(): StorageSettingsOut {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as StorageSettingsOut
  } catch {
    /* storage unavailable */
  }
  return {
    backend: 'local',
    max_upload_mb: 10,
    s3_endpoint: '',
    s3_bucket: '',
    s3_region: 'auto',
    s3_access_key: '',
    s3_secret_key: '',
    s3_prefix: 'uploads',
    s3_public_url: '',
    s3_force_path_style: false,
    access_policy: 'public',
    presign_ttl_seconds: 300,
    s3_configured: false,
    updated_at: now(),
  }
}

function findMenu(nodes: NavigationTree['items'], id: number): NavigationTree['items'][number] | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const hit = findMenu(node.children ?? [], id)
    if (hit) return hit
  }
  return null
}

export function createMockClient(options: ClientOptions): AdminClient {
  menuTree = loadMenuTree()
  const restored = options.getToken()
  let currentUser: CurrentUser | null = restored ? clone(restored.includes('editor') ? authMeEditor : authMe) : null

  const store = loadStore()
  const mediaItems: MediaAsset[] = clone(mediaList)
  let mediaSeq = Math.max(...mediaItems.map((m) => m.id))
  let storageCfg: StorageSettingsOut = loadStorageCfg()
  // 初始化标记只存在当前浏览器；首个管理员创建后即视为已初始化。
  let initialized = sessionStorage.getItem('dxh.mock.initialized') === '1'
  const logs: OperationLog[] = clone(logsList.items)
  let nextLogId = Math.max(...logs.map((l) => l.id)) + 1

  function can(code: PermissionCode): boolean {
    const perms: readonly string[] = currentUser?.permissions ?? []
    if (perms.includes(code)) return true
    const manage = code.replace(/:read$/, ':manage')
    return manage !== code && perms.includes(manage)
  }

  const requireAuth = () => {
    if (!currentUser) throw new ApiError(401, '未登录或登录已过期')
    return currentUser
  }

  const requirePerm = (code: PermissionCode) => {
    requireAuth()
    if (!can(code)) throw new ApiError(403, `缺少权限：${code}`)
  }

  function validateCredentials(body: { email?: string; password?: string }) {
    if (!body.password || body.password.length < 8) {
      throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'password'], msg: '密码至少 8 位', type: 'value_error' }])
    }
    if (!body.email?.includes('@')) {
      throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'email'], msg: '邮箱格式不正确', type: 'value_error' }])
    }
  }

  function log(action: string, targetType: string | null, targetId: string | null, summary: string) {
    logs.unshift({
      id: nextLogId++,
      user_id: currentUser?.id ?? null,
      user_email: currentUser?.email ?? 'system',
      action: action as OperationLog['action'],
      target_type: targetType,
      target_id: targetId,
      summary,
      ip: '127.0.0.1',
      user_agent: navigator.userAgent,
      created_at: now(),
    })
  }

  function tagsFor(ids: number[] | undefined): Tag[] {
    const all = staticData.tags()
    return (ids ?? []).map((id) => all.find((t) => t.id === id)).filter((t): t is Tag => Boolean(t))
  }

  function resolveCategory(id: number | null | undefined) {
    if (id == null) return null
    return staticData.categories().find((c) => c.id === id) ?? null
  }

  function resolveSeries(id: number | null | undefined) {
    if (id == null) return { series_id: null, series: null }
    const s = store.series.find((x) => x.id === id)
    if (!s) throw new ApiError(422, '专栏不存在')
    return { series_id: s.id, series: { slug: s.slug, title: s.title } }
  }

  function withSeriesCounts(rows: PostSeriesOut[]): PostSeriesOut[] {
    return rows.map((s) => ({ ...s, post_count: store.posts.filter((p) => p.series_id === s.id).length }))
  }

  const toWorkSummary = (w: WorkDetail): WorkSummary => ({
    id: w.id,
    slug: w.slug,
    title: w.title,
    summary: w.summary,
    year: w.year,
    cover_url: w.cover_url,
    status: w.status,
    sort_order: w.sort_order,
    published_at: w.published_at,
    tags: w.tags,
    created_at: w.created_at,
    updated_at: w.updated_at,
  })

  function visibleMenus(nodes: NavigationTree['items']): NavigationTree['items'] {
    return nodes
      .filter((n) => !n.hidden && (!n.permission_code || can(n.permission_code)))
      .map((n) => ({ ...n, children: visibleMenus(n.children ?? []) }))
      .filter((n) => (n.menu_type !== 'module' && n.menu_type !== 'group') || n.children.length > 0)
  }

  function loginUser(req: LoginRequest): CurrentUser {
    const forced = sessionStorage.getItem('dxh.mock.role')
    const isEditor = forced === 'editor' || (!forced && req.email.toLowerCase().startsWith('editor'))
    return clone(isEditor ? authMeEditor : authMe)
  }

  const nextId = (rows: { id: number }[]) => Math.max(0, ...rows.map((x) => x.id)) + 1

  const tplOut = (t: PageTemplateOut): PageTemplateOut => ({
    ...clone(t),
    column_count: store.pageColumns.filter((c) => c.template_id === t.id).length,
  })

  const templatesListOut = (rows: PageTemplateOut[]): PageTemplateOut[] => {
    const colCounts = new Map<number, number>()
    for (const c of store.pageColumns) colCounts.set(c.template_id, (colCounts.get(c.template_id) ?? 0) + 1)
    return rows.map((t) => ({ ...clone(t), column_count: colCounts.get(t.id) ?? 0 }))
  }

  const sortedTemplates = (): PageTemplateOut[] =>
    store.pageTemplates.slice().sort((a, b) => (a.page_key === 'home' ? 0 : 1) - (b.page_key === 'home' ? 0 : 1) || a.sort_order - b.sort_order || a.id - b.id)

  const colOut = (c: PageColumnOut, tpl?: PageTemplateOut, itemCount?: number): PageColumnOut => {
    const template = tpl ?? store.pageTemplates.find((t) => t.id === c.template_id)
    return {
      ...clone(c),
      template_name: template?.name ?? '',
      template_page_key: template?.page_key ?? 'home',
      item_count: itemCount ?? store.pageColumnItems.filter((ci) => ci.column_id === c.id).length,
    }
  }

  const columnsListOut = (rows: PageColumnOut[]): PageColumnOut[] => {
    const tplById = new Map(store.pageTemplates.map((t) => [t.id, t]))
    const itemCounts = new Map<number, number>()
    for (const ci of store.pageColumnItems) itemCounts.set(ci.column_id, (itemCounts.get(ci.column_id) ?? 0) + 1)
    return rows.map((c) => colOut(c, tplById.get(c.template_id), itemCounts.get(c.id) ?? 0))
  }

  type TargetLookup = {
    posts: Map<number, (typeof store.posts)[number]>
    works: Map<number, (typeof store.works)[number]>
    series: Map<number, (typeof store.series)[number]>
    seriesChapters: Map<number, number>
  }

  const buildTargetLookup = (): TargetLookup => {
    const seriesChapters = new Map<number, number>()
    const nowMs = Date.now()
    for (const p of store.posts) {
      if (p.series_id != null && p.status === 'published' && (!p.published_at || new Date(p.published_at).getTime() <= nowMs)) {
        seriesChapters.set(p.series_id, (seriesChapters.get(p.series_id) ?? 0) + 1)
      }
    }
    return {
      posts: new Map(store.posts.map((p) => [p.id, p])),
      works: new Map(store.works.map((w) => [w.id, w])),
      series: new Map(store.series.map((s) => [s.id, s])),
      seriesChapters,
    }
  }

  const missingTarget = () => ({
    title: '（原内容已删除）',
    slug: null,
    summary: null,
    cover_url: null,
    meta: '',
    is_public: false,
    missing: true,
  })

  const targetInfo = (targetType: string, targetId: number, lookup: TargetLookup) => {
    if (targetType === 'post') {
      const p = lookup.posts.get(targetId)
      if (!p) return missingTarget()
      const isPublic = p.status === 'published' && !!p.published_at && new Date(p.published_at) <= new Date()
      const meta = [p.category?.name ?? '', (p.published_at ?? '').slice(0, 10)].filter(Boolean).join(' · ')
      return {
        title: p.title,
        slug: p.slug,
        summary: p.seo_description ?? (p.body_md ? p.body_md.slice(0, 120) : null),
        cover_url: p.cover_url ?? null,
        meta,
        is_public: isPublic,
        missing: false,
      }
    }
    if (targetType === 'work') {
      const w = lookup.works.get(targetId)
      if (!w) return missingTarget()
      const isPublic = w.status === 'published' && (!w.published_at || new Date(w.published_at) <= new Date())
      const meta = [
        w.year ? String(w.year) : '',
        w.tags
          .slice(0, 3)
          .map((t) => t.name)
          .join(' · '),
      ]
        .filter(Boolean)
        .join(' · ')
      return { title: w.title, slug: w.slug, summary: w.summary ?? null, cover_url: w.cover_url ?? null, meta, is_public: isPublic, missing: false }
    }
    const ser = lookup.series.get(targetId)
    if (!ser) return missingTarget()
    const count = lookup.seriesChapters.get(ser.id) ?? 0
    return {
      title: ser.title,
      slug: ser.slug,
      summary: ser.summary ?? null,
      cover_url: ser.cover_url ?? null,
      meta: `${ser.status === 'completed' ? '已完结' : '连载中'} · ${count} 章`,
      is_public: count > 0,
      missing: false,
    }
  }

  const colItemsOut = (columnId: number): ColumnItemOut[] => {
    const lookup = buildTargetLookup()
    return store.pageColumnItems
      .filter((ci) => ci.column_id === columnId)
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      .map((ci) => ({ ...clone(ci), ...targetInfo(ci.target_type, ci.target_id, lookup) }))
  }

  const navOut = (n: SiteNavItemOut, tplById?: Map<number, PageTemplateOut>): SiteNavItemOut => {
    const tpl = n.template_id != null ? (tplById ? tplById.get(n.template_id) : store.pageTemplates.find((t) => t.id === n.template_id)) : undefined
    return { ...clone(n), template_name: tpl?.name ?? null, url: tpl ? resolveTemplateUrl(tpl) : (n.url ?? '/') }
  }

  const sortedNavOut = () => {
    const tplById = new Map(store.pageTemplates.map((t) => [t.id, t]))
    return store.siteNav
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      .map((n) => navOut(n, tplById))
  }

  const applyOrder = <T extends { id: number; sort_order: number }>(all: T[], ids: number[], scopeOf?: (row: T) => number, scopeNoun = '记录'): T[] => {
    if (!ids.length || new Set(ids).size !== ids.length) throw new ApiError(422, '排序列表无效，请刷新后重试')
    const byId = new Map(all.map((r) => [r.id, r]))
    const rows = ids.map((id) => byId.get(id))
    if (rows.some((r) => !r)) throw new ApiError(422, '排序列表无效，请刷新后重试')
    const valid = rows as T[]
    let scoped = all
    if (scopeOf) {
      const scopes = new Set(valid.map(scopeOf))
      if (scopes.size !== 1) throw new ApiError(422, `排序列表必须属于同一${scopeNoun}`)
      const scopeVal = scopeOf(valid[0])
      scoped = all.filter((r) => scopeOf(r) === scopeVal)
    }
    if (scoped.length !== ids.length) throw new ApiError(422, `排序列表与当前${scopeNoun}不一致`)
    ids.forEach((id, idx) => {
      byId.get(id)!.sort_order = idx
    })
    return scoped.slice().sort((a, b) => a.sort_order - b.sort_order)
  }

  const checkSectionConfig = (cfg?: Partial<SectionConfig> | null) => {
    if (!cfg) return
    if (cfg.more_url != null && !isSafeUrl(cfg.more_url)) throw new ApiError(422, 'more_url 必须是站内路径或 http(s) 链接')
    if (cfg.limit != null && (cfg.limit < 1 || cfg.limit > 50)) throw new ApiError(422, 'limit 需在 1-50 之间')
  }

  const validateLayout = (layoutType: string, pageKey: string, siblings: PageColumnOut[], excludeId?: number) => {
    const nativePage = NATIVE_LAYOUT_PAGES[layoutType]
    if (nativePage && nativePage !== pageKey) throw new ApiError(422, '该原生版式不适用于所选模板位置')
    if (nativePage && siblings.some((c) => c.layout_type === layoutType && c.id !== excludeId)) {
      throw new ApiError(422, '同一种原生版式在同一模板内最多添加一个')
    }
  }

  const normalizeTarget = (templateId: number | null | undefined, url: string | null | undefined): [number | null, string | null] => {
    if ((templateId == null) === (url == null)) throw new ApiError(422, '导航需二选一：关联内容模板，或填写自定义链接')
    if (templateId != null) {
      if (!store.pageTemplates.some((t) => t.id === templateId)) throw new ApiError(422, '关联的内容模板不存在')
      return [templateId, null]
    }
    if (!url || !isSafeUrl(url)) throw new ApiError(422, '链接必须以单个 / 或 http(s):// 开头')
    return [null, url.trim()]
  }

  return {
    async initStatus() {
      return delay({ initialized })
    },

    async init(body) {
      if (initialized) throw new ApiError(409, '系统已初始化')
      validateCredentials(body)
      initialized = true
      MOCK_SITE_SETTINGS.site_enabled = body.enable_public_site ?? false
      MOCK_SITE_SETTINGS.schedule_enabled = body.enable_public_site ?? false
      const brand = body.site_name?.trim()
      if (brand) MOCK_BRAND['site.name'] = brand
      if (body.owner_email) {
        MOCK_BRAND['contact.email'] = body.owner_email
        MOCK_BRAND['footer.email'] = body.owner_email
      }
      currentUser = clone({
        ...authMe,
        email: body.email,
        display_name: body.display_name,
        roles: [{ id: 1, code: 'admin', name: '管理员' }],
      })
      return delay({ token: authLogin.token, user: clone(currentUser) } as LoginResponse)
    },

    async login(body) {
      validateCredentials(body)
      currentUser = loginUser(body)
      const isEditor = currentUser.email.startsWith('editor')
      return delay({
        token: isEditor ? authLoginEditor.token : authLogin.token,
        user: clone(currentUser),
      } as LoginResponse)
    },

    async logout() {
      currentUser = null
      return delay(undefined)
    },

    async me() {
      return delay(clone(requireAuth()))
    },

    async navigation() {
      requireAuth()
      return delay({ items: visibleMenus(menuTree) })
    },

    async listPermissions() {
      requireAuth()
      return delay(staticData.permissions())
    },

    async listMedia(query: MediaListQuery = {}) {
      requirePerm('media:read')
      const list = mediaItems
        .filter((m) => (query.kind === 'image' ? m.mime_type.startsWith('image/') : query.kind === 'pdf' ? m.mime_type === 'application/pdf' : true))
        .filter((m) => (!query.q ? true : m.original_name.toLowerCase().includes(query.q.toLowerCase())))
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
      return delay({ ...page(list, query.page, query.size), default_storage: storageCfg.backend, access_policy: storageCfg.access_policy })
    },

    async getMedia(id) {
      requirePerm('media:read')
      const asset = mediaItems.find((m) => m.id === id)
      if (!asset) throw new ApiError(404, '媒体不存在')
      const needle = `/${asset.url.split('/').pop() ?? ''}`
      const references: MediaReference[] = [
        ...store.posts.filter((p) => p.cover_url?.includes(needle) || p.body_md?.includes(needle)).map((p) => ({ target_type: 'post' as const, id: p.id, title: p.title })),
        ...store.works.filter((w) => w.cover_url?.includes(needle) || w.body_md?.includes(needle)).map((w) => ({ target_type: 'work' as const, id: w.id, title: w.title })),
        ...store.resumes.filter((r) => r.pdf_url?.includes(needle)).map((r) => ({ target_type: 'resume' as const, id: r.id, title: r.full_name })),
      ]
      return delay({ ...asset, references })
    },

    async uploadMedia(file) {
      requirePerm('media:write')
      const asset: MediaAsset = {
        id: ++mediaSeq,
        url: URL.createObjectURL(file),
        original_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        storage: 'local',
        created_at: now(),
      }
      mediaItems.unshift(asset)
      log('media.create', 'media', String(asset.id), `上传媒体 ${asset.original_name}`)
      return delay(asset)
    },

    async deleteMedia(id) {
      requirePerm('media:write')
      const idx = mediaItems.findIndex((m) => m.id === id)
      if (idx < 0) throw new ApiError(404, '媒体不存在')
      const [removed] = mediaItems.splice(idx, 1)
      log('media.delete', 'media', String(id), `删除媒体 ${removed.original_name}`)
      return delay(undefined)
    },

    async storageSettings() {
      requirePerm('storage:read')
      return delay(clone(storageCfg))
    },

    async updateStorageSettings(body: StorageSettingsInput) {
      requirePerm('storage:manage')
      if (body.backend === 's3' && (!body.s3_bucket || !body.s3_access_key || (!body.s3_secret_key && !storageCfg.s3_secret_key))) {
        throw new ApiError(422, '使用 S3 存储时必须填写 Bucket、AccessKey 与 SecretKey')
      }
      const secret = body.s3_secret_key && body.s3_secret_key !== '********' ? body.s3_secret_key : storageCfg.s3_secret_key
      storageCfg = {
        ...storageCfg,
        ...body,
        s3_secret_key: secret,
        s3_configured: Boolean(body.s3_bucket && body.s3_access_key && secret),
        updated_at: now(),
      }
      log('storage.update', 'storage_settings', '1', `更新存储设置：${body.backend} / ${body.access_policy}`)
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(storageCfg))
      } catch {
        /* storage unavailable */
      }
      return delay(clone(storageCfg))
    },

    async testStorage(body: StorageSettingsInput) {
      requirePerm('storage:manage')
      if (body.backend !== 's3') throw new ApiError(422, '本地磁盘无需测试 S3 连接')
      if (!body.s3_bucket || !body.s3_access_key) return delay({ ok: false, message: '连接失败：MissingCredentials', latency_ms: 1 })
      log('storage.test', 'storage_settings', '1', `测试 S3 连接（${body.s3_bucket}）：成功`)
      return delay({ ok: true, message: '连接成功，读写权限正常（12 ms）（mock）', latency_ms: 12 })
    },

    async dashboard() {
      requireAuth()
      const works = store.works.length
      const posts = store.posts.length
      const resumes = store.resumes.length
      const inquiries = store.inquiries.length
      return delay({
        counts: { works, posts, resumes, inquiries },
        recent_inquiries: store.inquiries
          .slice()
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 5)
          .map((q) => ({ id: q.id, name: q.name, status: q.status, created_at: q.created_at })),
        recent_logs: logs
          .slice()
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 5)
          .map((log) => ({ id: log.id, user_email: log.user_email, action: log.action, summary: log.summary, created_at: log.created_at })),
        views: { today: 3, last_7_days: 18, total: 42 },
        top_posts: [
          { slug: 'why-astro', title: '为什么我把静态站换成了 Astro', views: 7 },
          { slug: 'api-contract-habits', title: '接口契约先行的三个小习惯', views: 5 },
        ],
        top_works: [{ slug: 'self-serve-publisher', title: '内容团队的自助发布台', views: 4 }],
        top_sources: [
          { source: 'direct', label: '直接访问 / 站内', views: 8 },
          { source: 'xiaohongshu', label: '小红书', views: 6 },
          { source: 'wechat', label: '微信公众号', views: 3 },
          { source: 'github', label: 'GitHub', views: 1 },
        ],
        daily_views: [2, 4, 1, 3, 2, 3, 3].map((count, i) => ({ date: `2026-12-${String(13 + i).padStart(2, '0')}`, count })),
      })
    },

    async siteBuildStatus() {
      requireAuth()
      return delay(UNCONFIGURED_SITE)
    },

    async rebuildSite() {
      requireAuth()
      return delay(UNCONFIGURED_SITE)
    },

    async siteSettings() {
      requireAuth()
      return delay(MOCK_SITE_SETTINGS)
    },

    async updateSiteSettings(body) {
      requirePerm('site:rebuild')
      if (body.interval_minutes < 1 || body.interval_minutes > 1440) {
        throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'interval_minutes'], msg: '间隔需在 1–1440 分钟之间', type: 'value_error' }])
      }
      MOCK_SITE_SETTINGS.site_enabled = body.site_enabled ?? false
      MOCK_SITE_SETTINGS.schedule_enabled = body.schedule_enabled
      return delay({ ...body, site_enabled: MOCK_SITE_SETTINGS.site_enabled, next_scheduled_at: null, updated_at: now() })
    },

    async exportBackup() {
      requirePerm('backup:read')
      return delay({
        format: 'dxhub-backup',
        version: 1,
        exported_at: now(),
        app_version: 'mock',
        data: { works: [], posts: [], resumes: [], categories: [], tags: [], inquiries: [], roles: [], menus: [], dict_types: [], media: [] },
      })
    },

    async restoreBackup(_body) {
      requirePerm('backup:restore')
      const zero = {
        categories: 0,
        tags: 0,
        works: 0,
        post_series: 0,
        posts: 0,
        resumes: 0,
        inquiries: 0,
        roles: 0,
        menus: 0,
        dict_types: 0,
        dict_items: 0,
        site_settings: 0,
        system_variables: 0,
        media: 0,
      }
      return delay({ created: zero, updated: { ...zero } })
    },

    async siteBuilds(query: SiteBuildListQuery = {}) {
      requireAuth()
      const page = query.page ?? 1
      const size = query.size ?? 20
      return delay({ items: [], total: 0, page, size })
    },

    async getLayoutPreference() {
      requireAuth()
      return delay(null)
    },

    async setLayoutPreference(pref) {
      requireAuth()
      return delay(clone(pref))
    },

    async listTags() {
      requireAuth()
      return delay(staticData.tags())
    },

    async listCategories() {
      requireAuth()
      return delay(staticData.categories())
    },

    // ---- works ----
    async listWorks(query: WorkListQuery = {}) {
      requirePerm('work:read')
      const list = store.works
        .filter((w) => (!query.status ? true : w.status === query.status))
        .filter((w) => (!query.q ? true : `${w.title} ${w.summary ?? ''}`.toLowerCase().includes(query.q.toLowerCase())))
        .filter((w) => (!query.tag ? true : w.tags.some((t) => t.slug === query.tag)))
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .map(toWorkSummary)
      return delay(page(list, query.page, query.size))
    },

    async getWork(id) {
      requirePerm('work:read')
      const w = store.works.find((x) => x.id === id)
      if (!w) throw new ApiError(404, '作品不存在')
      return delay(clone(w))
    },

    async createWork(body: WorkCreate) {
      requirePerm('work:write')
      const ts = now()
      const work: WorkDetail = {
        id: store.nextWorkId++,
        slug: body.slug,
        title: body.title,
        summary: body.summary ?? null,
        year: body.year ?? null,
        status: body.status ?? 'draft',
        sort_order: body.sort_order ?? 0,
        published_at: body.published_at ?? null,
        tags: tagsFor(body.tag_ids),
        created_at: ts,
        updated_at: ts,
        body_md: body.body_md ?? null,
        cover_url: body.cover_url ?? null,
        role: body.role ?? null,
        tech_stack: body.tech_stack ?? [],
        gallery: body.gallery ?? [],
        period: body.period ?? null,
        external_url: body.external_url ?? null,
        seo_title: body.seo_title ?? null,
        seo_description: body.seo_description ?? null,
      }
      store.works.push(work)
      log('work.create', 'work', String(work.id), `新建作品《${work.title}》`)
      persist(store)
      return delay(clone(work))
    },

    async updateWork(id, body: WorkUpdate) {
      requirePerm('work:write')
      const idx = store.works.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '作品不存在')
      const next: WorkDetail = {
        ...store.works[idx],
        ...body,
        gallery: body.gallery ?? store.works[idx].gallery ?? [],
        ...(body.tag_ids !== undefined ? { tags: tagsFor(body.tag_ids) } : {}),
        updated_at: now(),
      }
      store.works[idx] = next
      log('work.update', 'work', String(id), `更新作品《${next.title}》`)
      persist(store)
      return delay(clone(next))
    },

    async deleteWork(id) {
      requirePerm('work:write')
      const idx = store.works.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '作品不存在')
      const [removed] = store.works.splice(idx, 1)
      log('work.delete', 'work', String(id), `删除作品《${removed.title}》`)
      persist(store)
      return delay(undefined)
    },

    // ---- posts ----
    async listPosts(query: PostListQuery = {}) {
      requirePerm('post:read')
      const list = store.posts
        .filter((p) => {
          if (!query.status) return true
          if (query.status === 'scheduled') return p.status === 'published' && !!p.published_at && new Date(p.published_at) > new Date()
          if (query.status === 'published') return p.status === 'published' && (!p.published_at || new Date(p.published_at) <= new Date())
          return p.status === 'draft'
        })
        .filter((p) => (!query.q ? true : p.title.toLowerCase().includes(query.q.toLowerCase())))
        .filter((p) => (!query.category ? true : p.category?.slug === query.category))
        .filter((p) => (!query.tag ? true : p.tags.some((t) => t.slug === query.tag)))
        .filter((p) => (!query.series ? true : p.series?.slug === query.series))
        .filter((p) => (query.series || !query.ungrouped ? true : !p.series_id))
        .sort((a, b) =>
          query.order === 'chapter'
            ? (a.series_order ?? 2147483647) - (b.series_order ?? 2147483647) || (a.published_at ?? '').localeCompare(b.published_at ?? '') || a.id - b.id
            : (b.published_at ?? '').localeCompare(a.published_at ?? '') || b.id - a.id,
        )
      return delay(page(list, query.page, query.size))
    },

    async listSeries() {
      requirePerm('post:read')
      const rows = store.series.slice().sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      return delay(clone(withSeriesCounts(rows)))
    },

    async createSeries(body: PostSeriesInput) {
      requirePerm('post:write')
      if (store.series.some((s) => s.slug === body.slug)) throw new ApiError(409, '专栏 slug 已存在')
      const ts = now()
      const row: PostSeriesOut = {
        id: Math.max(0, ...store.series.map((s) => s.id)) + 1,
        slug: body.slug,
        title: body.title,
        summary: body.summary ?? null,
        cover_url: body.cover_url ?? null,
        status: body.status ?? 'ongoing',
        sort_order: body.sort_order ?? 0,
        post_count: 0,
        created_at: ts,
        updated_at: ts,
      }
      store.series.push(row)
      log('series.create', 'post_series', String(row.id), `新建专栏 ${row.title}`)
      persist(store)
      return delay(clone(row))
    },

    async updateSeries(id, body: PostSeriesUpdate) {
      requirePerm('post:write')
      const idx = store.series.findIndex((s) => s.id === id)
      if (idx < 0) throw new ApiError(404, '专栏不存在')
      if (body.slug && body.slug !== store.series[idx].slug && store.series.some((s) => s.slug === body.slug)) {
        throw new ApiError(409, '专栏 slug 已存在')
      }
      const next = { ...store.series[idx], ...body, updated_at: now() }
      store.series[idx] = next
      store.posts = store.posts.map((p) => (p.series_id === id ? { ...p, series: { slug: next.slug, title: next.title } } : p))
      log('series.update', 'post_series', String(id), `更新专栏 ${next.title}`)
      persist(store)
      return delay(clone(withSeriesCounts([next])[0]))
    },

    async deleteSeries(id) {
      requirePerm('post:write')
      const idx = store.series.findIndex((s) => s.id === id)
      if (idx < 0) throw new ApiError(404, '专栏不存在')
      const [removed] = store.series.splice(idx, 1)
      store.posts = store.posts.map((p) => (p.series_id === id ? { ...p, series_id: null, series_order: null, series: null } : p))
      log('series.delete', 'post_series', String(id), `删除专栏 ${removed.title}`)
      persist(store)
      return delay(undefined)
    },

    async getPost(id) {
      requirePerm('post:read')
      const p = store.posts.find((x) => x.id === id)
      if (!p) throw new ApiError(404, '文章不存在')
      return delay(clone(p))
    },

    async createPost(body: PostCreate) {
      requirePerm('post:write')
      if (body.status === 'published' && !can('post:publish')) {
        throw new ApiError(403, '缺少权限：post:publish')
      }
      const ts = now()
      const post: PostDetail = {
        id: store.nextPostId++,
        slug: body.slug,
        title: body.title,
        status: body.status ?? 'draft',
        category: resolveCategory(body.category_id),
        ...resolveSeries(body.series_id),
        series_order: !body.series_id
          ? null
          : 'series_order' in body && body.series_order !== undefined
            ? body.series_order
            : Math.max(0, ...store.posts.filter((x) => x.series_id === body.series_id).map((x) => x.series_order ?? 0)) + 1,
        tags: tagsFor(body.tag_ids),
        published_at: body.published_at ?? null,
        created_at: ts,
        updated_at: ts,
        body_md: body.body_md ?? null,
        cover_url: body.cover_url ?? null,
        seo_title: body.seo_title ?? null,
        seo_description: body.seo_description ?? null,
      }
      store.posts.push(post)
      log('post.create', 'post', String(post.id), `新建文章《${post.title}》`)
      persist(store)
      return delay(clone(post))
    },

    async importPosts(body) {
      requirePerm('post:write')
      if (body.status === 'published' && !can('post:publish')) {
        throw new ApiError(403, '缺少权限：post:publish')
      }
      if (!body.items.length) throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'items'], msg: '至少选择一个文件', type: 'value_error' }])
      const category =
        staticData.categories().find((c) => c.slug === body.category_slug) ??
        ({ id: 0, slug: body.category_slug ?? 'novel', name: body.category_name ?? '小说', sort_order: 0 } satisfies Category)
      const seriesRef = body.series_id != null ? resolveSeries(body.series_id) : null
      let created = 0
      let updated = 0
      const imported: PostDetail[] = []
      body.items.forEach((item, index) => {
        const chapter = /第\s*(\d+)\s*章/.exec(item.filename)
        const slug = chapter ? `c${Number(chapter[1]).toString().padStart(2, '0')}` : `chapter-${index + 1}`
        const heading = /^#\s+(.+)$/m.exec(item.body_md)
        const title = heading ? heading[1] : item.filename.replace(/\.md$/, '')
        const interval = body.interval_minutes ?? 1440
        const publishedAt = new Date(new Date(body.schedule_start).getTime() + index * interval * 60_000).toISOString()
        const existing = store.posts.find((p) => p.slug === slug)
        const ts = now()
        if (existing) {
          existing.title = title
          existing.body_md = item.body_md
          existing.category = category ?? null
          if (seriesRef) {
            existing.series_id = seriesRef.series_id
            existing.series = seriesRef.series
            existing.series_order = (body.start_order ?? 1) + index
          }
          if (body.reschedule) {
            existing.status = body.status ?? 'published'
            existing.published_at = publishedAt
          }
          existing.updated_at = ts
          updated += 1
          imported.push(existing)
        } else {
          const post: PostDetail = {
            id: store.nextPostId++,
            slug,
            title,
            status: body.status ?? 'published',
            category: category ?? null,
            series_id: seriesRef?.series_id ?? null,
            series: seriesRef?.series ?? null,
            series_order: seriesRef ? (body.start_order ?? 1) + index : null,
            tags: [],
            published_at: publishedAt,
            created_at: ts,
            updated_at: ts,
            body_md: item.body_md,
            cover_url: null,
            seo_title: null,
            seo_description: null,
          }
          store.posts.push(post)
          created += 1
          imported.push(post)
        }
      })
      log('post.import', 'post', '', `批量导入 ${body.items.length} 章（新建 ${created}、更新 ${updated}）`)
      persist(store)
      return delay({ created, updated, items: imported.map((p) => clone(p)) })
    },

    async updatePost(id, body: PostUpdate) {
      requirePerm('post:write')
      if (body.status === 'published' && !can('post:publish')) {
        throw new ApiError(403, '缺少权限：post:publish')
      }
      const idx = store.posts.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '文章不存在')
      const next: PostDetail = {
        ...store.posts[idx],
        ...body,
        ...(body.category_id !== undefined ? { category: resolveCategory(body.category_id) } : {}),
        ...(body.series_id !== undefined ? resolveSeries(body.series_id) : {}),
        ...(body.series_id === null ? { series_order: null } : {}),
        ...(body.tag_ids !== undefined ? { tags: tagsFor(body.tag_ids) } : {}),
        updated_at: now(),
      }
      store.posts[idx] = next
      log(body.status === 'published' ? 'post.publish' : 'post.update', 'post', String(id), `更新文章《${next.title}》`)
      persist(store)
      return delay(clone(next))
    },

    async deletePost(id) {
      requirePerm('post:write')
      const idx = store.posts.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '文章不存在')
      const [removed] = store.posts.splice(idx, 1)
      log('post.delete', 'post', String(id), `删除文章《${removed.title}》`)
      persist(store)
      return delay(undefined)
    },

    // ---- inquiries ----
    async listInquiries(query: InquiryListQuery = {}) {
      requirePerm('inquiry:read')
      const all = store.inquiries
      const filtered = all
        .filter((q) => (!query.status ? true : q.status === query.status))
        .filter((q) => (!query.q ? true : `${q.name} ${q.email}`.toLowerCase().includes(query.q.toLowerCase())))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
      const counts = {
        all: all.length,
        new: all.filter((q) => q.status === 'new').length,
        following: all.filter((q) => q.status === 'following').length,
        won: all.filter((q) => q.status === 'won').length,
        closed: all.filter((q) => q.status === 'closed').length,
      }
      const paged = page(filtered, query.page, query.size)
      return delay({
        items: paged.items.map(({ message: _m, notes: _n, ...rest }) => rest),
        total: paged.total,
        page: paged.page,
        size: paged.size,
        counts,
      })
    },

    async getInquiry(id) {
      requirePerm('inquiry:read')
      const q = store.inquiries.find((x) => x.id === id)
      if (!q) throw new ApiError(404, '询盘不存在')
      return delay(clone(q))
    },

    async updateInquiry(id, body) {
      requirePerm('inquiry:update')
      const idx = store.inquiries.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '询盘不存在')
      const next = { ...store.inquiries[idx], status: body.status, updated_at: now() }
      store.inquiries[idx] = next
      log('inquiry.update_status', 'inquiry', String(id), `询盘状态：${body.status}`)
      persist(store)
      return delay(clone(next))
    },

    async addInquiryNote(id, text) {
      requirePerm('inquiry:update')
      const idx = store.inquiries.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '询盘不存在')
      const note: InquiryNote = {
        id: Math.max(0, ...store.inquiries[idx].notes.map((n) => n.id)) + 1,
        body: text,
        created_at: now(),
      }
      store.inquiries[idx] = {
        ...store.inquiries[idx],
        notes: [note, ...store.inquiries[idx].notes],
        updated_at: now(),
      }
      log('inquiry.add_note', 'inquiry', String(id), '添加备注')
      persist(store)
      return delay(clone(note))
    },

    // ---- resumes ----
    async listResumes() {
      requirePerm('resume:read')
      const list = [...store.resumes].sort((a, b) => Number(b.is_default) - Number(a.is_default) || b.updated_at.localeCompare(a.updated_at))
      return delay(
        list.map(({ id, slug, name, full_name, headline, language, is_default, updated_at }) => ({
          id,
          slug,
          name,
          full_name,
          headline,
          language,
          is_default,
          updated_at,
        })),
      )
    },

    async getResume(id) {
      requirePerm('resume:read')
      const r = store.resumes.find((x) => x.id === id)
      if (!r) throw new ApiError(404, '简历不存在')
      return delay(clone(r))
    },

    async createResume(body: ResumeCreate) {
      requirePerm('resume:write')
      const ts = now()
      const isFirst = store.resumes.length === 0
      const resume: ResumeDetail = {
        id: store.nextResumeId++,
        slug: body.slug,
        name: body.name,
        full_name: body.full_name,
        headline: body.headline,
        language: body.language,
        email: body.email,
        location: body.location ?? null,
        summary: body.summary ?? null,
        content: body.content ?? { experiences: [], education: [], skills: [] },
        pdf_url: body.pdf_url ?? null,
        is_default: isFirst,
        created_at: ts,
        updated_at: ts,
      }
      store.resumes.push(resume)
      log('resume.create', 'resume', String(resume.id), `新建简历《${resume.name}》`)
      persist(store)
      return delay(clone(resume))
    },

    async updateResume(id, body: ResumeUpdate) {
      requirePerm('resume:write')
      const idx = store.resumes.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '简历不存在')
      const next = { ...store.resumes[idx], ...body, updated_at: now() }
      store.resumes[idx] = next
      log('resume.update', 'resume', String(id), `更新简历《${next.name}》`)
      persist(store)
      return delay(clone(next))
    },

    async deleteResume(id) {
      requirePerm('resume:write')
      const idx = store.resumes.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '简历不存在')
      if (store.resumes[idx].is_default && store.resumes.length > 1) {
        throw new ApiError(409, '不能删除默认简历，请先切换默认')
      }
      const [removed] = store.resumes.splice(idx, 1)
      log('resume.delete', 'resume', String(id), `删除简历《${removed.name}》`)
      persist(store)
      return delay(undefined)
    },

    async setDefaultResume(id) {
      requirePerm('resume:write')
      const idx = store.resumes.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '简历不存在')
      store.resumes = store.resumes.map((r) => ({ ...r, is_default: r.id === id }))
      log('resume.set_default', 'resume', String(id), `设为默认：${store.resumes[idx].name}`)
      persist(store)
      return delay(clone(store.resumes[idx]))
    },

    // ---- users ----
    async listUsers(query: UserListQuery = {}) {
      requirePerm('user:read')
      const list = store.users
        .filter((u) => (!query.status ? true : u.status === query.status))
        .filter((u) => (!query.q ? true : `${u.display_name} ${u.email}`.toLowerCase().includes(query.q.toLowerCase())))
        .filter((u) => (!query.role_id ? true : u.roles.some((r) => r.id === query.role_id)))
      return delay(page(list, query.page, query.size))
    },

    async getUser(id) {
      requirePerm('user:read')
      const u = store.users.find((x) => x.id === id)
      if (!u) throw new ApiError(404, '用户不存在')
      return delay(clone(u))
    },

    async createUser(body: UserCreate) {
      requirePerm('user:manage')
      if (store.users.some((u) => u.email === body.email)) {
        throw new ApiError(409, '邮箱已存在')
      }
      const ts = now()
      const roles = store.roles.filter((r) => (body.role_ids ?? []).includes(r.id)).map(({ id, code, name }) => ({ id, code, name }))
      const user = {
        id: store.nextUserId++,
        email: body.email,
        display_name: body.display_name,
        status: body.status ?? 'enabled',
        roles,
        last_login_at: null,
        created_at: ts,
        updated_at: ts,
      }
      store.users.push(user)
      log('user.create', 'user', String(user.id), `新建用户《${user.display_name}》`)
      persist(store)
      return delay(clone(user))
    },

    async updateUser(id, body: UserUpdate) {
      requirePerm('user:manage')
      const idx = store.users.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '用户不存在')
      const prev = store.users[idx]
      if (id === currentUser?.id && body.status === 'disabled') {
        throw new ApiError(409, '不能禁用自己')
      }
      const roles = body.role_ids !== undefined ? store.roles.filter((r) => body.role_ids!.includes(r.id)).map(({ id: rid, code, name }) => ({ id: rid, code, name })) : prev.roles
      const next = { ...prev, ...body, roles, updated_at: now() }
      store.users[idx] = next
      log(body.status !== undefined ? 'user.change_status' : 'user.update', 'user', String(id), `更新用户《${next.display_name}》`)
      persist(store)
      return delay(clone(next))
    },

    async resetUserPassword(id, password) {
      requirePerm('user:manage')
      if (!store.users.some((u) => u.id === id)) throw new ApiError(404, '用户不存在')
      if (password.length < 8) {
        throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'new_password'], msg: '密码至少 8 位', type: 'value_error' }])
      }
      log('user.reset_password', 'user', String(id), '重置密码')
      persist(store)
      return delay(undefined)
    },

    // ---- roles ----
    async listRoles() {
      requirePerm('role:read')
      return delay(
        store.roles.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          description: r.description,
          is_system: r.is_system,
          status: r.status,
          user_count: store.users.filter((u) => u.roles.some((ur) => ur.id === r.id)).length,
          permission_count: r.permission_codes.length,
          created_at: r.created_at,
        })),
      )
    },

    async getRole(id) {
      requirePerm('role:read')
      const r = store.roles.find((x) => x.id === id)
      if (!r) throw new ApiError(404, '角色不存在')
      return delay(clone(r))
    },

    async createRole(body: RoleInput) {
      requirePerm('role:manage')
      if (!body.code || !body.name) {
        throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'code'], msg: 'code 与名称必填', type: 'value_error' }])
      }
      if (store.roles.some((r) => r.code === body.code)) throw new ApiError(409, '角色 code 已存在')
      const role = {
        id: store.nextRoleId++,
        code: body.code,
        name: body.name,
        description: body.description ?? null,
        is_system: false,
        status: body.status ?? 'enabled',
        user_count: 0,
        permission_count: 0,
        permission_codes: [] as PermissionCode[],
        created_at: now(),
      }
      store.roles.push(role)
      log('role.create', 'role', String(role.id), `新建角色《${role.name}》`)
      persist(store)
      return delay(clone(role))
    },

    async updateRole(id, body: RoleInput) {
      requirePerm('role:manage')
      const idx = store.roles.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '角色不存在')
      const prev = store.roles[idx]
      if (prev.is_system && body.code && body.code !== prev.code) {
        throw new ApiError(409, '系统角色 code 不可修改')
      }
      const next = { ...prev, name: body.name ?? prev.name, description: body.description ?? prev.description, status: body.status ?? prev.status }
      store.roles[idx] = next
      log('role.update', 'role', String(id), `更新角色《${next.name}》`)
      persist(store)
      return delay(clone(next))
    },

    async deleteRole(id) {
      requirePerm('role:manage')
      const idx = store.roles.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '角色不存在')
      if (store.roles[idx].is_system) throw new ApiError(409, '系统角色不可删除')
      if (store.users.some((u) => u.roles.some((r) => r.id === id))) {
        throw new ApiError(409, '仍有用户使用该角色')
      }
      const [removed] = store.roles.splice(idx, 1)
      log('role.delete', 'role', String(id), `删除角色《${removed.name}》`)
      persist(store)
      return delay(undefined)
    },

    async setRolePermissions(id, codes) {
      requirePerm('role:manage')
      const idx = store.roles.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '角色不存在')
      if (store.roles[idx].is_system) throw new ApiError(409, '系统角色权限不可修改')
      const valid = new Set(staticData.permissions().map((p) => p.code))
      const next = { ...store.roles[idx], permission_codes: codes.filter((c) => valid.has(c)), permission_count: codes.length }
      store.roles[idx] = next
      log('role.set_permissions', 'role', String(id), `更新角色权限《${next.name}》`)
      persist(store)
      return delay(clone(next))
    },

    async batchUpdatePosts(body) {
      requirePerm('post:write')
      const ids = Array.from(new Set(body.items.map((it) => it.id)))
      const itemsFound = ids.map((id) => store.posts.find((p) => p.id === id))
      if (itemsFound.some((p) => !p)) throw new ApiError(404, '部分文章不存在或已被删除')
      for (const it of body.items) {
        if ('series_id' in it && it.series_id != null && !store.series.some((s) => s.id === it.series_id)) {
          throw new ApiError(422, '专栏不存在')
        }
      }
      const nextOrder: Record<number, number> = {}
      for (const it of body.items) {
        if ('series_id' in it && it.series_id != null) {
          const sid = it.series_id
          if (nextOrder[sid] === undefined) {
            nextOrder[sid] = Math.max(0, ...store.posts.filter((p) => p.series_id === sid).map((p) => p.series_order ?? 0)) + 1
          }
        }
      }
      for (const it of body.items) {
        const post = store.posts.find((p) => p.id === it.id)!
        if ('series_id' in it) {
          Object.assign(post, resolveSeries(it.series_id ?? null))
          if (it.series_id == null) post.series_order = null
          else if ('series_order' in it) post.series_order = it.series_order ?? null
          else {
            post.series_order = nextOrder[it.series_id]
            nextOrder[it.series_id] += 1
          }
        } else if ('series_order' in it) {
          post.series_order = it.series_order ?? null
        }
        post.updated_at = now()
      }
      log('post.batch_update', 'post', '', `批量更新 ${ids.length} 篇文章的专栏关联或章节序号`)
      persist(store)
      const items = ids.map((id) => store.posts.find((p) => p.id === id)!)
      return delay({ updated: items.length, items: clone(items) })
    },

    async listPageTemplates() {
      requirePerm('page:read')
      return delay(templatesListOut(sortedTemplates()))
    },

    async orderPageTemplates(ids) {
      requirePerm('page:manage')
      const ordered = applyOrder(store.pageTemplates, ids)
      // 序号按主入口位置分组编号：首页组与博客页组各自从 0 连续计数。
      const counters = new Map<string, number>()
      for (const tpl of ordered) {
        const so = counters.get(tpl.page_key) ?? 0
        tpl.sort_order = so
        counters.set(tpl.page_key, so + 1)
      }
      log('page_modules.update', 'page_template', null, `调整 ${ordered.length} 套模板展示顺序`)
      persist(store)
      return delay(templatesListOut(sortedTemplates()))
    },

    async createPageTemplate(body) {
      requirePerm('page:manage')
      const code = body.code.trim()
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) || code.length < 2) throw new ApiError(422, 'code 格式不正确')
      if (store.pageTemplates.some((t) => t.code === code)) throw new ApiError(409, '模板标识 code 已存在')
      const source = body.copy_from_id != null ? store.pageTemplates.find((t) => t.id === body.copy_from_id) : null
      if (body.copy_from_id != null && !source) throw new ApiError(404, '源模板不存在')

      const ts = now()
      const id = nextId(store.pageTemplates)
      const sortOrder = Math.max(-1, ...store.pageTemplates.filter((t) => t.page_key === body.page_key).map((t) => t.sort_order)) + 1
      const tpl: PageTemplateOut = {
        id,
        name: body.name.trim(),
        code,
        page_key: body.page_key,
        description: body.description ?? null,
        is_active: false,
        sort_order: sortOrder,
        column_count: 0,
        created_at: ts,
        updated_at: ts,
      }
      store.pageTemplates.push(tpl)

      let nextColId = nextId(store.pageColumns)
      let nextItemId = nextId(store.pageColumnItems)
      if (source) {
        const srcCols = store.pageColumns.filter((c) => c.template_id === source.id).sort((a, b) => a.sort_order - b.sort_order)
        for (const sc of srcCols) {
          const nc: PageColumnOut = {
            ...clone(sc),
            id: nextColId++,
            template_id: id,
            template_name: tpl.name,
            template_page_key: tpl.page_key,
            created_at: ts,
            updated_at: ts,
          }
          store.pageColumns.push(nc)
          for (const si of store.pageColumnItems.filter((ci) => ci.column_id === sc.id)) {
            store.pageColumnItems.push({ ...clone(si), id: nextItemId++, column_id: nc.id, created_at: ts })
          }
        }
      }
      log('page_modules.update', 'page_template', String(id), source ? `复制模板「${source.name}」新建「${tpl.name}」` : `新建模板「${tpl.name}」`)
      persist(store)
      return delay(tplOut(tpl))
    },

    async updatePageTemplate(id, body) {
      requirePerm('page:manage')
      const tpl = store.pageTemplates.find((t) => t.id === id)
      if (!tpl) throw new ApiError(404, '模板不存在')
      if (body.code != null) {
        const code = body.code.trim()
        if (store.pageTemplates.some((t) => t.id !== id && t.code === code)) throw new ApiError(409, '模板标识 code 已存在')
        tpl.code = code
      }
      if (body.name != null) tpl.name = body.name.trim()
      if ('description' in body) tpl.description = body.description ?? null
      tpl.updated_at = now()
      log('page_modules.update', 'page_template', String(id), `编辑模板「${tpl.name}」`)
      persist(store)
      return delay(tplOut(tpl))
    },

    async activatePageTemplate(id) {
      requirePerm('page:manage')
      const tpl = store.pageTemplates.find((t) => t.id === id)
      if (!tpl) throw new ApiError(404, '模板不存在')
      for (const other of store.pageTemplates) {
        if (other.page_key === tpl.page_key && other.id !== id) other.is_active = false
      }
      tpl.is_active = true
      tpl.updated_at = now()
      log('page_modules.update', 'page_template', String(id), `切换当前使用模板为「${tpl.name}」`)
      persist(store)
      return delay(tplOut(tpl))
    },

    async deletePageTemplate(id) {
      requirePerm('page:manage')
      const tpl = store.pageTemplates.find((t) => t.id === id)
      if (!tpl) throw new ApiError(404, '模板不存在')
      if (tpl.is_active) throw new ApiError(409, '当前使用中的模板不可删除，请先将其他模板设为当前使用')
      const colIds = new Set(store.pageColumns.filter((c) => c.template_id === id).map((c) => c.id))
      store.pageColumnItems = store.pageColumnItems.filter((ci) => !colIds.has(ci.column_id))
      store.pageColumns = store.pageColumns.filter((c) => c.template_id !== id)
      store.siteNav = store.siteNav.filter((n) => n.template_id !== id)
      store.pageTemplates = store.pageTemplates.filter((t) => t.id !== id)
      log('page_modules.update', 'page_template', String(id), `删除模板「${tpl.name}」`)
      persist(store)
      return delay(undefined)
    },

    async listPageColumns(templateId?: number) {
      requirePerm('page:read')
      if (templateId != null && !store.pageTemplates.some((t) => t.id === templateId)) throw new ApiError(404, '模板不存在')
      return delay(
        columnsListOut(
          store.pageColumns
            .filter((c) => (templateId == null ? true : c.template_id === templateId))
            .sort((a, b) => a.template_id - b.template_id || a.sort_order - b.sort_order || a.id - b.id),
        ),
      )
    },

    async createPageColumn(body) {
      requirePerm('page:manage')
      const tpl = store.pageTemplates.find((t) => t.id === body.template_id)
      if (!tpl) throw new ApiError(404, '模板不存在')
      const siblings = store.pageColumns.filter((c) => c.template_id === tpl.id)
      validateLayout(body.layout_type, tpl.page_key, siblings)
      checkSectionConfig(body.config)
      const ts = now()
      const row: PageColumnOut = {
        id: nextId(store.pageColumns),
        template_id: tpl.id,
        template_name: tpl.name,
        template_page_key: tpl.page_key,
        name: body.name.trim(),
        layout_type: body.layout_type,
        description: body.description ?? null,
        enabled: body.enabled ?? true,
        sort_order: Math.max(-1, ...siblings.map((c) => c.sort_order)) + 1,
        config: sectionConfig(body.config),
        item_count: 0,
        created_at: ts,
        updated_at: ts,
      }
      store.pageColumns.push(row)
      log('page_modules.update', 'page_column', String(row.id), `新建子栏目「${row.name}」`)
      persist(store)
      return delay(colOut(row))
    },

    async orderPageColumns(ids) {
      requirePerm('page:manage')
      const ordered = applyOrder(store.pageColumns, ids, (c) => c.template_id, '模板')
      for (const row of ordered) row.updated_at = now()
      const tid = ordered[0].template_id
      log('page_modules.update', 'page_template', String(tid), '调整子栏目顺序')
      persist(store)
      return delay(columnsListOut(ordered))
    },

    async updatePageColumn(id, body) {
      requirePerm('page:manage')
      const row = store.pageColumns.find((c) => c.id === id)
      if (!row) throw new ApiError(404, '子栏目不存在')
      const tpl = store.pageTemplates.find((t) => t.id === row.template_id)!
      if (body.layout_type != null && body.layout_type !== row.layout_type) {
        const siblings = store.pageColumns.filter((c) => c.template_id === row.template_id)
        validateLayout(body.layout_type, tpl.page_key, siblings, id)
        row.layout_type = body.layout_type
      }
      if (body.name != null) row.name = body.name.trim()
      if ('description' in body) row.description = body.description ?? null
      if (body.enabled != null) row.enabled = body.enabled
      if (body.config != null) {
        checkSectionConfig(body.config)
        row.config = sectionConfig(body.config)
      }
      row.updated_at = now()
      log('page_modules.update', 'page_column', String(id), `编辑子栏目「${row.name}」`)
      persist(store)
      return delay(colOut(row))
    },

    async deletePageColumn(id) {
      requirePerm('page:manage')
      const row = store.pageColumns.find((c) => c.id === id)
      if (!row) throw new ApiError(404, '子栏目不存在')
      store.pageColumns = store.pageColumns.filter((c) => c.id !== id)
      store.pageColumnItems = store.pageColumnItems.filter((ci) => ci.column_id !== id)
      log('page_modules.update', 'page_column', String(id), `删除子栏目「${row.name}」`)
      persist(store)
      return delay(undefined)
    },

    async listColumnItems(columnId) {
      requirePerm('page:read')
      if (!store.pageColumns.some((c) => c.id === columnId)) throw new ApiError(404, '子栏目不存在')
      return delay(colItemsOut(columnId))
    },

    async addColumnItems(body) {
      requirePerm('page:manage')
      const col = store.pageColumns.find((c) => c.id === body.column_id)
      if (!col) throw new ApiError(404, '子栏目不存在')
      if (!CONTENT_LAYOUTS.includes(col.layout_type)) throw new ApiError(422, '原生栏目由系统自动取数，无需添加内容关联')
      const dedup = Array.from(new Set(body.target_ids))
      const table = body.target_type === 'post' ? store.posts : body.target_type === 'work' ? store.works : store.series
      const missing = dedup.filter((tid) => !table.some((row) => row.id === tid))
      if (missing.length) throw new ApiError(422, `所选内容不存在或不属于所选类型：${missing.slice(0, 5).join(',')}`)

      const existingIds = new Set(store.pageColumnItems.filter((ci) => ci.column_id === col.id && ci.target_type === body.target_type).map((ci) => ci.target_id))
      const toAdd = dedup.filter((tid) => !existingIds.has(tid))
      let maxOrder = Math.max(-1, ...store.pageColumnItems.filter((ci) => ci.column_id === col.id).map((ci) => ci.sort_order))
      let nextItemId = nextId(store.pageColumnItems)
      const ts = now()
      for (const tid of toAdd) {
        const base: ColumnItemOut = {
          id: nextItemId++,
          column_id: col.id,
          target_type: body.target_type,
          target_id: tid,
          sort_order: ++maxOrder,
          enabled: true,
          title: '',
          slug: null,
          summary: null,
          cover_url: null,
          meta: '',
          is_public: false,
          missing: false,
          created_at: ts,
        }
        store.pageColumnItems.push(base)
      }
      log('column_items.update', 'page_column', String(col.id), `向栏目「${col.name}」添加 ${toAdd.length} 条关联`)
      persist(store)
      return delay(colItemsOut(col.id))
    },

    async orderColumnItems(ids) {
      requirePerm('page:manage')
      const ordered = applyOrder(store.pageColumnItems, ids, (ci) => ci.column_id, '栏目')
      log('column_items.update', 'page_column', String(ordered[0].column_id), '调整内容关联顺序')
      persist(store)
      return delay(colItemsOut(ordered[0].column_id))
    },

    async updateColumnItem(id, body) {
      requirePerm('page:manage')
      const row = store.pageColumnItems.find((ci) => ci.id === id)
      if (!row) throw new ApiError(404, '内容关联不存在')
      if (body.enabled != null) row.enabled = body.enabled
      log('column_items.update', 'page_column', String(row.column_id), `${row.enabled ? '显示' : '隐藏'}内容关联`)
      persist(store)
      return delay(colItemsOut(row.column_id).find((ci) => ci.id === id)!)
    },

    async removeColumnItems(ids) {
      requirePerm('page:manage')
      const before = store.pageColumnItems.length
      const set = new Set(ids)
      store.pageColumnItems = store.pageColumnItems.filter((ci) => !set.has(ci.id))
      const removed = before - store.pageColumnItems.length
      log('column_items.update', 'page_column', null, `移除 ${removed} 条内容关联`)
      persist(store)
      return delay(removed)
    },

    async listSiteNav() {
      requirePerm('page:read')
      return delay(sortedNavOut())
    },

    async createSiteNavItem(body) {
      requirePerm('page:manage')
      const [tid, url] = normalizeTarget(body.template_id, body.url)
      const ts = now()
      const row: SiteNavItemOut = {
        id: nextId(store.siteNav),
        label: body.label.trim(),
        template_id: tid,
        template_name: null,
        url: url ?? '',
        target_blank: body.target_blank ?? false,
        enabled: body.enabled ?? true,
        sort_order: Math.max(-1, ...store.siteNav.map((n) => n.sort_order)) + 1,
        created_at: ts,
        updated_at: ts,
      }
      store.siteNav.push(row)
      log('site_nav.update', 'site_nav_item', String(row.id), `新增导航项「${row.label}」`)
      persist(store)
      return delay(navOut(row))
    },

    async orderSiteNav(ids) {
      requirePerm('page:manage')
      applyOrder(store.siteNav, ids)
      log('site_nav.update', 'site_nav_item', null, '调整导航顺序')
      persist(store)
      return delay(sortedNavOut())
    },

    async updateSiteNavItem(id, body) {
      requirePerm('page:manage')
      const row = store.siteNav.find((n) => n.id === id)
      if (!row) throw new ApiError(404, '导航项不存在')
      let tid = 'template_id' in body ? (body.template_id ?? null) : row.template_id
      let url = 'url' in body ? (body.url ?? null) : row.url
      if ('template_id' in body && !('url' in body) && body.template_id != null) url = null
      else if ('url' in body && !('template_id' in body) && body.url != null) tid = null
      const [ntid, nu] = normalizeTarget(tid, url)
      row.template_id = ntid
      row.url = nu ?? ''
      if (body.label != null) row.label = body.label.trim()
      if (body.target_blank != null) row.target_blank = body.target_blank
      if (body.enabled != null) row.enabled = body.enabled
      row.updated_at = now()
      log('site_nav.update', 'site_nav_item', String(id), `编辑导航项「${row.label}」`)
      persist(store)
      return delay(navOut(row))
    },

    async deleteSiteNavItem(id) {
      requirePerm('page:manage')
      if (!store.siteNav.some((n) => n.id === id)) throw new ApiError(404, '导航项不存在')
      store.siteNav = store.siteNav.filter((n) => n.id !== id)
      log('site_nav.update', 'site_nav_item', String(id), '删除导航项')
      persist(store)
      return delay(undefined)
    },

    // ---- menus ----
    async listMenus() {
      requirePerm('menu:read')
      return delay({ items: clone(menuTree) })
    },

    async createMenu(body: MenuInput) {
      requirePerm('menu:manage')
      log('menu.create', 'menu', null, `新建菜单《${body.label ?? ''}》`)
      throw new ApiError(501, '菜单编辑在契约中已定义，视觉稿阶段的 mock 不落库')
    },

    async updateMenu(id, body: MenuInput) {
      requirePerm('menu:manage')
      const node = findMenu(menuTree, id)
      if (!node) throw new ApiError(404, '菜单不存在')
      if (body.label !== undefined) node.label = body.label
      if (body.path !== undefined) node.path = body.path
      if (body.sort_order !== undefined) node.sort_order = body.sort_order
      if (body.permission_code !== undefined) node.permission_code = body.permission_code
      if (body.hidden !== undefined) node.hidden = body.hidden
      persistMenuTree()
      log('menu.update', 'menu', String(id), `更新菜单《${node.label}》`)
      return delay(clone(node))
    },

    async deleteMenu(id) {
      requirePerm('menu:manage')
      log('menu.delete', 'menu', String(id), '删除菜单')
      throw new ApiError(501, '菜单编辑在契约中已定义，视觉稿阶段的 mock 不落库')
    },

    // ---- dicts ----
    async listDictTypes() {
      requirePerm('dict:read')
      return delay(clone(store.dictTypes))
    },

    async createDictType(body: DictTypeInput) {
      requirePerm('dict:manage')
      if (!body.code || !body.name) throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'code'], msg: 'code 与名称必填', type: 'value_error' }])
      if (store.dictTypes.some((t) => t.code === body.code)) throw new ApiError(409, '字典 code 已存在')
      const t = {
        id: store.nextDictTypeId++,
        code: body.code,
        name: body.name,
        description: body.description ?? null,
        is_system: false,
        status: body.status ?? 'enabled',
        item_count: 0,
        created_at: now(),
        updated_at: now(),
      }
      store.dictTypes.push(t)
      log('dict_type.create', 'dict_type', String(t.id), `新建字典《${t.name}》`)
      persist(store)
      return delay(clone(t))
    },

    async updateDictType(id, body: DictTypeInput) {
      requirePerm('dict:manage')
      const idx = store.dictTypes.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '字典不存在')
      const prev = store.dictTypes[idx]
      if (prev.is_system && body.code && body.code !== prev.code) throw new ApiError(409, '系统字典 code 不可修改')
      const next = { ...prev, name: body.name ?? prev.name, description: body.description ?? prev.description, status: body.status ?? prev.status, updated_at: now() }
      store.dictTypes[idx] = next
      log('dict_type.update', 'dict_type', String(id), `更新字典《${next.name}》`)
      persist(store)
      return delay(clone(next))
    },

    async deleteDictType(id) {
      requirePerm('dict:manage')
      const idx = store.dictTypes.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '字典不存在')
      if (store.dictTypes[idx].is_system) throw new ApiError(409, '系统字典不可删除')
      const [removed] = store.dictTypes.splice(idx, 1)
      store.dictItems = store.dictItems.filter((i) => i.type_id !== id)
      log('dict_type.delete', 'dict_type', String(id), `删除字典《${removed.name}》`)
      persist(store)
      return delay(undefined)
    },

    async listDictItems(typeId) {
      requirePerm('dict:read')
      return delay(clone(store.dictItems.filter((i) => i.type_id === typeId)))
    },

    async createDictItem(typeId, body: DictItemInput) {
      requirePerm('dict:manage')
      if (!store.dictTypes.some((t) => t.id === typeId)) throw new ApiError(404, '字典不存在')
      if (store.dictItems.some((i) => i.type_id === typeId && i.value === body.value)) throw new ApiError(409, '值已存在')
      const item = {
        id: store.nextDictItemId++,
        type_id: typeId,
        value: body.value,
        label: body.label,
        sort_order: body.sort_order ?? 0,
        is_default: body.is_default ?? false,
        status: body.status ?? 'enabled',
        created_at: now(),
        updated_at: now(),
      }
      store.dictItems.push(item)
      const t = store.dictTypes.find((x) => x.id === typeId)!
      t.item_count += 1
      log('dict_item.create', 'dict_item', String(item.id), `新建字典项《${item.label}》`)
      persist(store)
      return delay(clone(item))
    },

    async updateDictItem(typeId, itemId, body: DictItemInput) {
      requirePerm('dict:manage')
      const idx = store.dictItems.findIndex((i) => i.id === itemId && i.type_id === typeId)
      if (idx < 0) throw new ApiError(404, '字典项不存在')
      const next = { ...store.dictItems[idx], ...body, updated_at: now() }
      store.dictItems[idx] = next
      log('dict_item.update', 'dict_item', String(itemId), `更新字典项《${next.label}》`)
      persist(store)
      return delay(clone(next))
    },

    async deleteDictItem(typeId, itemId) {
      requirePerm('dict:manage')
      const idx = store.dictItems.findIndex((i) => i.id === itemId && i.type_id === typeId)
      if (idx < 0) throw new ApiError(404, '字典项不存在')
      const [removed] = store.dictItems.splice(idx, 1)
      const t = store.dictTypes.find((x) => x.id === typeId)
      if (t) t.item_count = Math.max(0, t.item_count - 1)
      log('dict_item.delete', 'dict_item', String(itemId), `删除字典项《${removed.label}》`)
      persist(store)
      return delay(undefined)
    },

    // ---- system vars ----
    async listSystemVars(query: SystemVarListQuery = {}) {
      requirePerm('sysvar:read')
      const list = store.systemVars
        .filter((v) => (!query.group_code ? true : v.group_code === query.group_code))
        .filter((v) => (!query.status ? true : v.status === query.status))
        .filter((v) => (!query.q ? true : `${v.code} ${v.name}`.toLowerCase().includes(query.q.toLowerCase())))
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      return delay(page(list, query.page, query.size))
    },

    async createSystemVar(body: SystemVarCreate) {
      requirePerm('sysvar:manage')
      if (store.systemVars.some((v) => v.code === body.code)) throw new ApiError(409, '变量 code 已存在')
      const row = {
        id: Math.max(...store.systemVars.map((v) => v.id)) + 1,
        code: body.code,
        name: body.name,
        value: body.value ?? '',
        value_type: body.value_type ?? 'text',
        group_code: body.group_code ?? 'site',
        description: body.description ?? null,
        is_public: body.is_public ?? true,
        is_system: false,
        status: body.status ?? 'enabled',
        sort_order: body.sort_order ?? 0,
        created_at: now(),
        updated_at: now(),
      }
      store.systemVars.push(row)
      log('sysvar.create', 'system_var', row.code, `新建系统变量 ${row.code}（${row.name}）`)
      persist(store)
      return delay(clone(row))
    },

    async updateSystemVar(id, body: SystemVarUpdate) {
      requirePerm('sysvar:manage')
      const idx = store.systemVars.findIndex((v) => v.id === id)
      if (idx < 0) throw new ApiError(404, '系统变量不存在')
      const prev = store.systemVars[idx]
      if (prev.is_system && body.code && body.code !== prev.code) throw new ApiError(409, '系统变量 code 不可修改')
      const next = {
        ...prev,
        code: body.code ?? prev.code,
        name: body.name ?? prev.name,
        value: body.value ?? prev.value,
        value_type: body.value_type ?? prev.value_type,
        group_code: body.group_code ?? prev.group_code,
        description: body.description !== undefined ? body.description : prev.description,
        is_public: body.is_public ?? prev.is_public,
        status: body.status ?? prev.status,
        sort_order: body.sort_order ?? prev.sort_order,
        updated_at: now(),
      }
      store.systemVars[idx] = next
      log('sysvar.update', 'system_var', next.code, `更新系统变量 ${next.code}（${next.name}）`)
      persist(store)
      return delay(clone(next))
    },

    async deleteSystemVar(id) {
      requirePerm('sysvar:manage')
      const idx = store.systemVars.findIndex((v) => v.id === id)
      if (idx < 0) throw new ApiError(404, '系统变量不存在')
      if (store.systemVars[idx].is_system) throw new ApiError(409, '系统变量不可删除')
      const [removed] = store.systemVars.splice(idx, 1)
      log('sysvar.delete', 'system_var', removed.code, `删除系统变量 ${removed.code}（${removed.name}）`)
      persist(store)
      return delay(undefined)
    },

    // ---- logs ----
    async listLogs(query: LogListQuery = {}) {
      requirePerm('log:read')
      const list = logs
        .filter((l) => (!query.action ? true : l.action === query.action))
        .filter((l) => (!query.user_id ? true : l.user_id === query.user_id))
        .filter((l) => (!query.q ? true : `${l.user_email} ${l.summary}`.toLowerCase().includes(query.q.toLowerCase())))
        .filter((l) => (!query.from ? true : l.created_at >= query.from))
        .filter((l) => (!query.to ? true : l.created_at <= query.to))
      return delay(page(list, query.page, query.size))
    },
  }
}
