import { ApiError } from '../client'
import { categoriesList } from '../mock/fixtures/categories.list'
import { postsList } from '../mock/fixtures/posts.list'
import { resume1 } from '../mock/fixtures/resume.1'
import { seriesList } from '../mock/fixtures/series.list'
import { tagsList } from '../mock/fixtures/tags.list'
import { worksList } from '../mock/fixtures/works.list'
import { page } from '../mock/util'
import { defaultTemplateSeed, resolveTemplateUrl, sectionConfig } from '../pageTemplates'
import type { Category, InquiryCreate, InquiryCreated, PostSeriesOut, PublicResume, PublicSectionItem, PublicSeriesDetail, Tag } from '../types'
import type { PublicClient, PublicListQuery } from './client'
import { publicPostDetails, publicWorkDetails } from './fixtures'
import { validateInquiry } from './inquiry'

// Lists are pre-sorted once; the public site reads them as-is.
const visibleWorks = worksList.items.filter((w) => w.status === 'published').sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
const visiblePosts = postsList.items.filter((p) => p.status === 'published').sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? '') || b.id - a.id)

const englishResume: PublicResume = {
  ...resume1,
  id: 2,
  slug: 'english',
  name: '英文版',
  full_name: 'Che Lin',
  headline: 'Frontend / Full-stack Engineer',
  language: 'en',
  location: 'Shanghai',
  is_default: false,
  is_site_default: false,
  summary:
    'Frontend engineer with 8 years of experience building content platforms, data tools and design systems. Comfortable owning a feature from interface to API and deployment.',
  content: {
    experiences: [
      {
        period: '2022 — Now',
        role: 'Independent Developer',
        org: 'Freelance · Remote',
        highlights: ['Built public sites and admin consoles for three content teams.'],
      },
      {
        period: '2019 — 2022',
        role: 'Senior Frontend Engineer',
        org: 'Content Platform · Shanghai',
        highlights: [],
      },
    ],
    education: [{ period: '2013 — 2017', degree: 'B.Sc. Computer Science', school: 'University' }],
    skills: ['TypeScript', 'React', 'Astro', 'FastAPI', 'Docker'],
  },
  updated_at: '2026-11-30T10:12:00Z',
}

const defaultResume: PublicResume = { ...resume1, is_site_default: true }
const altResume: PublicResume = { ...englishResume }
const resumesBySlug = new Map([defaultResume, altResume].map((r) => [r.slug, r]))

const worksBySlug = new Map(publicWorkDetails.map((w) => [w.slug, w]))
const postsBySlug = new Map(publicPostDetails.map((p) => [p.slug, p]))

let inquirySeq = 1000

export function createMockPublicClient(): PublicClient {
  return {
    async listWorks(query: PublicListQuery = {}) {
      const list = query.tag ? visibleWorks.filter((w) => w.tags.some((t) => t.slug === query.tag)) : visibleWorks
      return page(list, query.page, query.size ?? 100)
    },

    async getWork(slug) {
      const found = worksBySlug.get(slug)
      if (!found) throw new ApiError(404, '作品不存在')
      return found
    },

    async listPosts(query: PublicListQuery = {}) {
      const list = visiblePosts
        .filter((p) => (!query.category ? true : p.category?.slug === query.category))
        .filter((p) => (!query.tag ? true : p.tags.some((t) => t.slug === query.tag)))
        .filter((p) => (!query.series ? true : p.series?.slug === query.series))
      return page(list, query.page, query.size ?? 100)
    },

    async getPost(slug) {
      const found = postsBySlug.get(slug)
      if (!found) throw new ApiError(404, '文章不存在')
      return found
    },

    async listSeries() {
      const items: PublicSeriesDetail[] = seriesList.items
        .map((s) => {
          const chapters = visiblePosts
            .filter((p) => p.series_id === s.id)
            .slice()
            .sort((a, b) => (a.series_order ?? 2147483647) - (b.series_order ?? 2147483647) || (a.published_at ?? '').localeCompare(b.published_at ?? ''))
          const last = chapters.at(-1)
          return { ...s, post_count: chapters.length, chapters, latest: last ? { slug: last.slug, title: last.title } : null }
        })
        .filter((s) => s.chapters.length > 0)
      return items
    },

    async getSeries(slug) {
      const found = (await this.listSeries()).find((s) => s.slug === slug)
      if (!found) throw new ApiError(404, '专栏不存在')
      return found
    },

    async getDefaultResume() {
      return defaultResume
    },

    async getResume(slug) {
      const found = resumesBySlug.get(slug)
      if (!found) throw new ApiError(404, '简历不存在')
      return found
    },

    async listCategories() {
      return categoriesList.items as Category[]
    },

    async listTags() {
      return tagsList.items as Tag[]
    },

    async listDicts() {
      return {
        items: [
          {
            code: 'inquiry_project_type',
            name: '询盘项目类型',
            items: [
              { value: 'content-site', label: '内容站 / 博客', is_default: true },
              { value: 'admin-console', label: '管理后台', is_default: false },
              { value: 'fullstack-product', label: '前后端一体的产品', is_default: false },
              { value: 'other', label: '其他', is_default: false },
            ],
          },
          {
            code: 'inquiry_budget',
            name: '询盘预算范围',
            items: [
              { value: 'under-20k', label: '2 万以内', is_default: true },
              { value: '20k-50k', label: '2–5 万', is_default: false },
              { value: '50k-100k', label: '5–10 万', is_default: false },
              { value: 'over-100k', label: '10 万以上', is_default: false },
            ],
          },
        ],
      }
    },

    async getSystemVars() {
      const { staticData } = await import('../mock/store')
      const { MOCK_BRAND } = await import('../mock/runtime')
      return {
        items: staticData
          .systemVars()
          .filter((v) => v.status === 'enabled' && v.is_public)
          .map((v) => ({ code: v.code, value: MOCK_BRAND[v.code] ?? v.value })),
      }
    },

    async getPageLayout(params) {
      const seriesRows = seriesList.items as PostSeriesOut[]
      const seed = defaultTemplateSeed(seriesRows)
      const tpl =
        'page' in params
          ? (seed.pageTemplates.find((t) => t.page_key === params.page && t.is_active) ?? seed.pageTemplates[0])
          : (seed.pageTemplates.find((t) => t.code === params.code) ?? seed.pageTemplates[0])
      const seriesById = new Map(seriesRows.map((s) => [s.id, s]))
      const sections = seed.pageColumns
        .filter((c) => c.template_id === tpl.id && c.enabled)
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        .flatMap((c) => {
          let items: PublicSectionItem[] = []
          if (c.layout_type === 'list' || c.layout_type === 'grid') {
            const linked = seed.pageColumnItems.filter((ci) => ci.column_id === c.id && ci.enabled).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
            for (const ci of linked) {
              if (ci.target_type !== 'series') continue
              const s = seriesById.get(ci.target_id)
              if (!s) continue
              const count = visiblePosts.filter((p) => p.series_id === s.id).length
              if (count === 0) continue
              items.push({
                target_type: 'series',
                id: s.id,
                slug: s.slug,
                title: s.title,
                url: `/blog/series/${s.slug}/`,
                cover_url: s.cover_url ?? null,
                summary: s.summary ?? null,
                meta: `${s.status === 'completed' ? '已完结' : '连载中'} · ${count} 章`,
              })
            }
            if (c.config.limit != null) items = items.slice(0, c.config.limit)
            if (!items.length) return []
          }
          return [{ id: c.id, layout_type: c.layout_type, name: c.name, description: c.description, config: sectionConfig(c.config), items }]
        })
      return {
        template_id: tpl.id,
        template_code: tpl.code,
        template_name: tpl.name,
        template_description: tpl.description,
        page_key: tpl.page_key,
        url: resolveTemplateUrl(tpl),
        sections,
      }
    },

    async listPublicPageTemplates() {
      return defaultTemplateSeed([]).pageTemplates.map((t) => ({ code: t.code, name: t.name }))
    },

    async getNavigation() {
      const { siteNav, pageTemplates } = defaultTemplateSeed([])
      const tplById = new Map(pageTemplates.map((t) => [t.id, t]))
      return siteNav
        .filter((n) => n.enabled)
        .map((n) => {
          const tpl = n.template_id != null ? tplById.get(n.template_id) : undefined
          return { label: n.label, url: tpl ? resolveTemplateUrl(tpl) : (n.url ?? '/'), target_blank: n.target_blank }
        })
    },

    async getSiteInfo() {
      const { MOCK_SITE_SETTINGS } = await import('../mock/runtime')
      return { site_enabled: MOCK_SITE_SETTINGS.site_enabled }
    },

    async trackPageView() {
      // mock 模式不记录浏览统计。
    },

    async submitInquiry(body: InquiryCreate) {
      const issues = validateInquiry(body)
      if (issues.length) throw new ApiError(422, '请求校验失败', issues)
      return {
        id: ++inquirySeq,
        created_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      } satisfies InquiryCreated
    },
  }
}
