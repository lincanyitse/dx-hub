import { defaultTemplateSeed } from '../pageTemplates'
import type {
  Category,
  ColumnItemOut,
  DictItem,
  DictType,
  InquiryDetail,
  PageColumnOut,
  PageTemplateOut,
  PostDetail,
  PostSeriesOut,
  ResumeDetail,
  RoleDetail,
  SiteNavItemOut,
  SystemVar,
  Tag,
  UserDetail,
  WorkDetail,
} from '../types'
import { categoriesList } from './fixtures/categories.list'
import { dictItemsList } from './fixtures/dict-items.list'
import { dictTypesList } from './fixtures/dict-types.list'
import { inquiriesList } from './fixtures/inquiries.list'
import { inquiry1 } from './fixtures/inquiry.1'
import { menusList } from './fixtures/menus.list'
import { permissionsList } from './fixtures/permissions.list'
import { post1 } from './fixtures/post.1'
import { postsList } from './fixtures/posts.list'
import { resume1 } from './fixtures/resume.1'
import { resumesList } from './fixtures/resumes.list'
import { role1 } from './fixtures/role.1'
import { role2 } from './fixtures/role.2'
import { role3 } from './fixtures/role.3'
import { seriesList } from './fixtures/series.list'
import { sysvarsList } from './fixtures/sysvars.list'
import { tagsList } from './fixtures/tags.list'
import { user1 } from './fixtures/user.1'
import { user2 } from './fixtures/user.2'
import { work1 } from './fixtures/work.1'
import { worksList } from './fixtures/works.list'

export interface Store {
  pageTemplates: PageTemplateOut[]
  pageColumns: PageColumnOut[]
  pageColumnItems: ColumnItemOut[]
  siteNav: SiteNavItemOut[]
  works: WorkDetail[]
  posts: PostDetail[]
  resumes: ResumeDetail[]
  inquiries: InquiryDetail[]
  users: UserDetail[]
  roles: RoleDetail[]
  dictTypes: DictType[]
  dictItems: DictItem[]
  systemVars: SystemVar[]
  series: PostSeriesOut[]
  nextWorkId: number
  nextPostId: number
  nextResumeId: number
  nextUserId: number
  nextRoleId: number
  nextDictTypeId: number
  nextDictItemId: number
}

const STORE_KEY = 'dxh.mock.store'

const clone = <T>(v: T): T => structuredClone(v)

function seed(): Store {
  const works: WorkDetail[] = worksList.items.map((w) =>
    w.id === work1.id
      ? clone(work1)
      : {
          ...clone(w),
          body_md: null,
          role: null,
          tech_stack: [] as string[],
          gallery: [],
          period: null,
          external_url: null,
          seo_title: null,
          seo_description: null,
        },
  )

  const posts: PostDetail[] = postsList.items.map((p) =>
    p.id === post1.id
      ? clone(post1)
      : {
          ...clone(p),
          body_md: null,
          cover_url: null,
          seo_title: null,
          seo_description: null,
        },
  )

  const resumes: ResumeDetail[] = resumesList.items.map((r) => {
    const detail = resume1.id === r.id ? clone(resume1) : null
    return (
      detail ?? {
        ...clone(r),
        email: 'hi@example.com',
        location: null,
        summary: null,
        content: { experiences: [], education: [], skills: [] },
        pdf_url: null,
        created_at: '2025-01-05T00:00:00Z',
      }
    )
  })

  const inquiries: InquiryDetail[] = inquiriesList.items.map((q) => (q.id === inquiry1.id ? clone(inquiry1) : { ...clone(q), message: '（示例询盘，内容略）', notes: [] }))

  const users: UserDetail[] = [clone(user1), clone(user2)]
  const roles: RoleDetail[] = [clone(role1), clone(role2), clone(role3)]
  const series = clone(seriesList.items)

  return {
    ...defaultTemplateSeed(series),
    works,
    posts,
    resumes,
    inquiries,
    users,
    roles,
    dictTypes: clone(dictTypesList.items),
    dictItems: clone(dictItemsList.items),
    systemVars: clone(sysvarsList.items),
    series,
    nextWorkId: Math.max(...works.map((x) => x.id)) + 1,
    nextPostId: Math.max(...posts.map((x) => x.id)) + 1,
    nextResumeId: Math.max(...resumes.map((x) => x.id)) + 1,
    nextUserId: Math.max(...users.map((x) => x.id)) + 1,
    nextRoleId: Math.max(...roles.map((x) => x.id)) + 1,
    nextDictTypeId: Math.max(...dictTypesList.items.map((x) => x.id)) + 1,
    nextDictItemId: Math.max(...dictItemsList.items.map((x) => x.id)) + 1,
  }
}

export function loadStore(): Store {
  try {
    const raw = sessionStorage.getItem(STORE_KEY)
    if (raw) {
      const saved = JSON.parse(raw) as Store
      const base = seed()
      if (!saved.systemVars) saved.systemVars = base.systemVars
      if (!saved.series) saved.series = base.series
      if (!saved.pageTemplates || !saved.pageColumns || !saved.pageColumnItems || !saved.siteNav) {
        const tplSeed = defaultTemplateSeed(saved.series)
        saved.pageTemplates = saved.pageTemplates ?? tplSeed.pageTemplates
        saved.pageColumns = saved.pageColumns ?? tplSeed.pageColumns
        saved.pageColumnItems = saved.pageColumnItems ?? tplSeed.pageColumnItems
        saved.siteNav = saved.siteNav ?? tplSeed.siteNav
      }
      // 兼容升级前 sessionStorage 里没有新字段的旧数据（序号按 page_key 组内补齐）。
      const perKey = new Map<string, number>()
      saved.pageTemplates = saved.pageTemplates.map((t) => {
        if (t.sort_order != null) return t
        const so = perKey.get(t.page_key) ?? 0
        perKey.set(t.page_key, so + 1)
        return { ...t, sort_order: so }
      })
      saved.pageColumnItems = saved.pageColumnItems.map((ci) => ({ ...ci, enabled: ci.enabled ?? true }))
      return saved
    }
  } catch {
    /* storage unavailable */
  }
  return seed()
}

export function persist(s: Store): void {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(s))
  } catch {
    /* storage unavailable */
  }
}

export const staticData = {
  tags: (): Tag[] => clone(tagsList.items),
  categories: (): Category[] => clone(categoriesList.items),
  menus: () => clone(menusList.items),
  permissions: () => clone(permissionsList.items),
  systemVars: () => clone(sysvarsList.items),
}
