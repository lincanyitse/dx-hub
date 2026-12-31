import type { ColumnItemOut, PageColumnOut, PageTemplateOut, PostSeriesOut, SectionConfig, SiteNavItemOut } from './types'

export const NATIVE_LAYOUT_PAGES: Record<string, 'home' | 'blog'> = {
  hero: 'home',
  nav_cards: 'home',
  post_timeline: 'blog',
}

export const CONTENT_LAYOUTS = ['list', 'grid']

export function sectionConfig(c?: Partial<SectionConfig> | null): Required<SectionConfig> {
  return {
    show_title: c?.show_title ?? true,
    limit: c?.limit ?? null,
    show_summary: c?.show_summary ?? false,
    more_url: c?.more_url ?? null,
    more_text: c?.more_text ?? null,
  }
}

export function resolveTemplateUrl(t: { is_active: boolean; page_key: string; code: string }): string {
  if (t.is_active && t.page_key === 'home') return '/'
  if (t.is_active && t.page_key === 'blog') return '/blog/'
  return `/pages/${t.code}/`
}

export function isSafeUrl(u: string): boolean {
  const v = u.trim()
  if (!v || v.startsWith('//') || v.includes('\\') || /\s/.test(v)) return false
  if (v.startsWith('/')) return true
  return /^https?:\/\/[^/\s]+/i.test(v)
}

export interface DefaultTemplateSeed {
  pageTemplates: PageTemplateOut[]
  pageColumns: PageColumnOut[]
  pageColumnItems: ColumnItemOut[]
  siteNav: SiteNavItemOut[]
}

/** mock 后台与公开站共用的默认模板/栏目/导航初始结构（纯数据，不读写存储）。 */
export function defaultTemplateSeed(series: PostSeriesOut[]): DefaultTemplateSeed {
  const ts = '2026-12-01T00:00:00Z'
  const pageTemplates: PageTemplateOut[] = [
    { id: 1, name: '默认首页模板', code: 'default-home', page_key: 'home', description: null, is_active: true, sort_order: 0, column_count: 2, created_at: ts, updated_at: ts },
    { id: 2, name: '默认博客模板', code: 'default-blog', page_key: 'blog', description: null, is_active: true, sort_order: 0, column_count: 2, created_at: ts, updated_at: ts },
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
    enabled: true,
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
