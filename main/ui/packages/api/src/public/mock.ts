import { ApiError } from '../client'
import { categoriesList } from '../mock/fixtures/categories.list'
import { postsList } from '../mock/fixtures/posts.list'
import { resume1 } from '../mock/fixtures/resume.1'
import { tagsList } from '../mock/fixtures/tags.list'
import { worksList } from '../mock/fixtures/works.list'
import type { Category, InquiryCreate, InquiryCreated, PublicResume, Tag } from '../types'
import type { PublicClient, PublicListQuery } from './client'
import { publicPostDetails, publicWorkDetails } from './fixtures'

const LATENCY = 60
const delay = <T>(value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), LATENCY))
const clone = <T>(v: T): T => structuredClone(v)

function page<T>(items: T[], p = 1, size = 20) {
  const start = (p - 1) * size
  return { items: items.slice(start, start + size), total: items.length, page: p, size }
}

const englishResume: PublicResume = {
  ...clone(resume1),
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

// Only published content is visible on the public site.
const visibleWorks = worksList.items.filter((w) => w.status === 'published')
const visiblePosts = postsList.items.filter((p) => p.status === 'published')

let inquirySeq = 1000

export function createMockPublicClient(): PublicClient {
  return {
    async listWorks(query: PublicListQuery = {}) {
      const list = visibleWorks.filter((w) => (!query.tag ? true : w.tags.some((t) => t.slug === query.tag))).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      return delay(page(list, query.page, query.size ?? 100))
    },

    async getWork(slug) {
      const found = publicWorkDetails.find((w) => w.slug === slug)
      if (!found) throw new ApiError(404, '作品不存在')
      return delay(clone(found))
    },

    async listPosts(query: PublicListQuery = {}) {
      const list = visiblePosts
        .filter((p) => (!query.category ? true : p.category?.slug === query.category))
        .filter((p) => (!query.tag ? true : p.tags.some((t) => t.slug === query.tag)))
        .sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? '') || b.id - a.id)
      return delay(page(list, query.page, query.size ?? 100))
    },

    async getPost(slug) {
      const found = publicPostDetails.find((p) => p.slug === slug)
      if (!found) throw new ApiError(404, '文章不存在')
      return delay(clone(found))
    },

    async getDefaultResume() {
      return delay({ ...clone(resume1), is_site_default: true })
    },

    async getResume(slug) {
      if (slug === englishResume.slug) return delay(clone(englishResume))
      if (slug === resume1.slug) return delay({ ...clone(resume1), is_site_default: true })
      throw new ApiError(404, '简历不存在')
    },

    async listCategories() {
      return delay(clone(categoriesList.items) as Category[])
    },

    async listTags() {
      return delay(clone(tagsList.items) as Tag[])
    },

    async submitInquiry(body: InquiryCreate) {
      const issues = []
      if (!body.name?.trim()) issues.push({ loc: ['body', 'name'], msg: '请填写姓名', type: 'value_error' })
      if (!body.email?.includes('@')) issues.push({ loc: ['body', 'email'], msg: '邮箱格式不正确', type: 'value_error' })
      if (!body.message?.trim()) issues.push({ loc: ['body', 'message'], msg: '请描述需求', type: 'value_error' })
      if (issues.length) throw new ApiError(422, '请求校验失败', issues)
      return delay({
        id: ++inquirySeq,
        created_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      } satisfies InquiryCreated)
    },
  }
}
