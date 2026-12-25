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
import { sectionConfig } from './fixtures/page-templates'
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

function seedTemplateData(series: PostSeriesOut[]): Pick<Store, 'pageTemplates' | 'pageColumns' | 'pageColumnItems' | 'siteNav'> {
  const ts = '2026-12-01T00:00:00Z'
  const pageTemplates: PageTemplateOut[] = [
    { id: 1, name: '默认首页模板', code: 'default-home', page_key: 'home', description: null, is_active: true, column_count: 2, created_at: ts, updated_at: ts },
    { id: 2, name: '默认博客模板', code: 'default-blog', page_key: 'blog', description: null, is_active: true, column_count: 2, created_at: ts, updated_at: ts },
  ]
  const pageColumns: PageColumnOut[] = [
    {
      id: 1,
      template_id: 1,
      template_name: '默认首页模板',
      template_page_key: 'home',
      name: '首屏简介',
      layout_type: 'hero',
      description: null,
      enabled: true,
      sort_order: 0,
      config: sectionConfig(),
      item_count: 0,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: 2,
      template_id: 1,
      template_name: '默认首页模板',
      template_page_key: 'home',
      name: '入口卡片',
      layout_type: 'nav_cards',
      description: null,
      enabled: true,
      sort_order: 1,
      config: sectionConfig(),
      item_count: 0,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: 3,
      template_id: 2,
      template_name: '默认博客模板',
      template_page_key: 'blog',
      name: '专栏连载',
      layout_type: 'grid',
      description: null,
      enabled: true,
      sort_order: 0,
      config: sectionConfig(),
      item_count: series.length,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: 4,
      template_id: 2,
      template_name: '默认博客模板',
      template_page_key: 'blog',
      name: '文章时间线',
      layout_type: 'post_timeline',
      description: null,
      enabled: true,
      sort_order: 1,
      config: sectionConfig(),
      item_count: 0,
      created_at: ts,
      updated_at: ts,
    },
  ]
  const pageColumnItems: ColumnItemOut[] = series.map((s, idx) => ({
    id: idx + 1,
    column_id: 3,
    target_type: 'series',
    target_id: s.id,
    sort_order: idx,
    title: s.title,
    slug: s.slug,
    summary: s.summary ?? null,
    cover_url: s.cover_url ?? null,
    meta: `${s.status === 'completed' ? '已完结' : '连载中'} · ${s.post_count ?? 0} 章`,
    is_public: (s.post_count ?? 0) > 0,
    missing: false,
    created_at: ts,
  }))
  const siteNav: SiteNavItemOut[] = [
    { id: 1, label: '作品', template_id: null, template_name: null, url: '/works/', target_blank: false, enabled: true, sort_order: 0, created_at: ts, updated_at: ts },
    { id: 2, label: '简历', template_id: null, template_name: null, url: '/resume/', target_blank: false, enabled: true, sort_order: 1, created_at: ts, updated_at: ts },
    { id: 3, label: '博客', template_id: 2, template_name: '默认博客模板', url: '/blog/', target_blank: false, enabled: true, sort_order: 2, created_at: ts, updated_at: ts },
    { id: 4, label: '联系', template_id: null, template_name: null, url: '/contact/', target_blank: false, enabled: true, sort_order: 3, created_at: ts, updated_at: ts },
    { id: 5, label: '搜索', template_id: null, template_name: null, url: '/search/', target_blank: false, enabled: true, sort_order: 4, created_at: ts, updated_at: ts },
  ]
  return { pageTemplates, pageColumns, pageColumnItems, siteNav }
}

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
    ...seedTemplateData(series),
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
        const tplSeed = seedTemplateData(saved.series)
        saved.pageTemplates = saved.pageTemplates ?? tplSeed.pageTemplates
        saved.pageColumns = saved.pageColumns ?? tplSeed.pageColumns
        saved.pageColumnItems = saved.pageColumnItems ?? tplSeed.pageColumnItems
        saved.siteNav = saved.siteNav ?? tplSeed.siteNav
      }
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
