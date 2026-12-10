import { ApiError, type AdminClient, type ClientOptions, type WorkListQuery } from '../client'
import type { CurrentUser, LoginRequest, LoginResponse, NavigationTree, Permission, PermissionCode, Tag, WorkCreate, WorkDetail, WorkList, WorkSummary, WorkUpdate } from '../types'
import { authLogin } from './fixtures/auth.login'
import { authLoginEditor } from './fixtures/auth.login.editor'
import { authMe } from './fixtures/auth.me'
import { authMeEditor } from './fixtures/auth.me.editor'
import { menusList } from './fixtures/menus.list'
import { permissionsList } from './fixtures/permissions.list'
import { tagsList } from './fixtures/tags.list'
import { work1 } from './fixtures/work.1'
import { worksList } from './fixtures/works.list'

const LATENCY = 120

function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), LATENCY))
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

// ---- in-memory store -------------------------------------------------------

type Store = {
  works: WorkDetail[]
  nextWorkId: number
}

const STORE_KEY = 'dxh.mock.works'

function seed(): Store {
  const list = clone(worksList.items)
  const works: WorkDetail[] = list.map((w) => {
    if (w.id === work1.id) return clone(work1)
    return {
      ...clone(w),
      body_md: null,
      cover_url: null,
      role: null,
      tech_stack: [],
      period: null,
      external_url: null,
      seo_title: null,
      seo_description: null,
    }
  })
  return { works, nextWorkId: Math.max(...works.map((w) => w.id)) + 1 }
}

function loadStore(): Store {
  try {
    const raw = sessionStorage.getItem(STORE_KEY)
    if (raw) return JSON.parse(raw) as Store
  } catch {
    /* storage unavailable */
  }
  return seed()
}

function persist(s: Store) {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(s))
  } catch {
    /* storage unavailable */
  }
}

let store: Store = loadStore()

// ---- helpers ---------------------------------------------------------------

function toSummary(w: WorkDetail): WorkSummary {
  return {
    id: w.id,
    slug: w.slug,
    title: w.title,
    summary: w.summary,
    year: w.year,
    status: w.status,
    sort_order: w.sort_order,
    published_at: w.published_at,
    tags: w.tags,
    created_at: w.created_at,
    updated_at: w.updated_at,
  }
}

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function matches(w: WorkDetail, query: WorkListQuery): boolean {
  if (query.status && w.status !== query.status) return false
  if (query.q) {
    const q = query.q.toLowerCase()
    const hay = `${w.title} ${w.summary ?? ''}`.toLowerCase()
    if (!hay.includes(q)) return false
  }
  if (query.tag && !w.tags.some((t) => t.slug === query.tag)) return false
  return true
}

function visibleMenus(nodes: NavigationTree['items'], can: (code: PermissionCode) => boolean): NavigationTree['items'] {
  return nodes
    .filter((n) => n.menu_type !== 'button' && !n.hidden && (!n.permission_code || can(n.permission_code)))
    .map((n) => ({ ...n, children: visibleMenus(n.children ?? [], can) }))
    .filter((n) => n.menu_type !== 'directory' || n.children.length > 0)
}

// ---- client ----------------------------------------------------------------

export function createMockClient(options: ClientOptions): AdminClient {
  // Restore the identity from a persisted token so a page reload stays signed in.
  function userForToken(): CurrentUser | null {
    const token = options.getToken()
    if (!token) return null
    return token.includes('editor') ? clone(authMeEditor) : clone(authMe)
  }

  let currentUser: CurrentUser | null = userForToken()

  function can(code: PermissionCode): boolean {
    const perms: readonly string[] = currentUser?.permissions ?? []
    if (perms.includes(code)) return true
    const manage = code.replace(/:read$/, ':manage')
    return manage !== code && perms.includes(manage)
  }

  function requireAuth(): CurrentUser {
    if (!currentUser) throw new ApiError(401, '未登录或登录已过期')
    return currentUser
  }

  function requirePerm(code: PermissionCode): void {
    requireAuth()
    if (!can(code)) throw new ApiError(403, `缺少权限：${code}`)
  }

  function allowedTags(): Tag[] {
    return clone(tagsList.items)
  }

  function applyTags(ids: number[] | undefined): WorkDetail['tags'] {
    if (!ids) return []
    const all = allowedTags()
    return ids.map((id) => all.find((t) => t.id === id)).filter((t): t is Tag => Boolean(t))
  }

  function pickUser(req: LoginRequest): LoginResponse {
    const editorByEmail = req.email.toLowerCase().startsWith('editor')
    const forced = sessionStorage.getItem('dxh.mock.role')
    const isEditor = forced === 'editor' || (!forced && editorByEmail)
    return clone(isEditor ? loginEditorPayload() : authLogin)
  }

  function loginEditorPayload(): LoginResponse {
    // auth.login.editor shares the user object with auth.me.editor.
    return { token: authLoginEditor.token, user: authMeEditor }
  }

  function userFor(req: LoginRequest): CurrentUser {
    const forced = sessionStorage.getItem('dxh.mock.role')
    const isEditor = forced === 'editor' || (!forced && req.email.toLowerCase().startsWith('editor'))
    return clone(isEditor ? authMeEditor : authMe)
  }

  return {
    async login(body) {
      if (!body.password || body.password.length < 8) {
        throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'password'], msg: '密码至少 8 位', type: 'value_error' }])
      }
      if (!body.email || !body.email.includes('@')) {
        throw new ApiError(422, '请求校验失败', [{ loc: ['body', 'email'], msg: '邮箱格式不正确', type: 'value_error' }])
      }
      const base = pickUser(body)
      currentUser = userFor(body)
      return delay({ ...base, user: clone(currentUser) })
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
      return delay({ items: visibleMenus(clone(menusList.items), can) })
    },

    async listPermissions() {
      requireAuth()
      return delay(clone(permissionsList.items) as Permission[])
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
      return delay(allowedTags())
    },

    async listWorks(query = {}) {
      requirePerm('work:read')
      const page = query.page ?? 1
      const size = query.size ?? 20
      const filtered = store.works.filter((w) => matches(w, query)).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      const start = (page - 1) * size
      return delay({
        items: filtered.slice(start, start + size).map(toSummary),
        total: filtered.length,
        page,
        size,
      } satisfies WorkList)
    },

    async getWork(id) {
      requirePerm('work:read')
      const w = store.works.find((x) => x.id === id)
      if (!w) throw new ApiError(404, '作品不存在')
      return delay(clone(w))
    },

    async createWork(body: WorkCreate) {
      requirePerm('work:write')
      const ts = nowIso()
      const work: WorkDetail = {
        id: store.nextWorkId++,
        slug: body.slug,
        title: body.title,
        summary: body.summary ?? null,
        year: body.year ?? null,
        status: body.status ?? 'draft',
        sort_order: body.sort_order ?? 0,
        published_at: body.published_at ?? null,
        tags: applyTags(body.tag_ids),
        created_at: ts,
        updated_at: ts,
        body_md: body.body_md ?? null,
        cover_url: body.cover_url ?? null,
        role: body.role ?? null,
        tech_stack: body.tech_stack ?? [],
        period: body.period ?? null,
        external_url: body.external_url ?? null,
        seo_title: body.seo_title ?? null,
        seo_description: body.seo_description ?? null,
      }
      store.works.push(work)
      persist(store)
      return delay(clone(work))
    },

    async updateWork(id, body: WorkUpdate) {
      requirePerm('work:write')
      const idx = store.works.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '作品不存在')
      const prev = store.works[idx]
      const next: WorkDetail = {
        ...prev,
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.slug !== undefined ? { slug: body.slug } : {}),
        ...(body.summary !== undefined ? { summary: body.summary } : {}),
        ...(body.year !== undefined ? { year: body.year } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.sort_order !== undefined ? { sort_order: body.sort_order } : {}),
        ...(body.published_at !== undefined ? { published_at: body.published_at } : {}),
        ...(body.body_md !== undefined ? { body_md: body.body_md } : {}),
        ...(body.cover_url !== undefined ? { cover_url: body.cover_url } : {}),
        ...(body.role !== undefined ? { role: body.role } : {}),
        ...(body.tech_stack !== undefined ? { tech_stack: body.tech_stack } : {}),
        ...(body.period !== undefined ? { period: body.period } : {}),
        ...(body.external_url !== undefined ? { external_url: body.external_url } : {}),
        ...(body.seo_title !== undefined ? { seo_title: body.seo_title } : {}),
        ...(body.seo_description !== undefined ? { seo_description: body.seo_description } : {}),
        ...(body.tag_ids !== undefined ? { tags: applyTags(body.tag_ids) } : {}),
        updated_at: nowIso(),
      }
      store.works[idx] = next
      persist(store)
      return delay(clone(next))
    },

    async deleteWork(id) {
      requirePerm('work:write')
      const idx = store.works.findIndex((x) => x.id === id)
      if (idx < 0) throw new ApiError(404, '作品不存在')
      store.works.splice(idx, 1)
      persist(store)
      return delay(undefined)
    },
  }
}
