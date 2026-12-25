import type { LayoutType, PageColumnOut, SectionConfig, TargetType } from '@dx-hub/api'

export const LAYOUT_TYPE_LABELS: Record<string, string> = {
  list: '条目列表',
  grid: '封面卡片网格',
  hero: '首屏简介',
  nav_cards: '入口卡片',
  post_timeline: '文章时间线',
}

export const NATIVE_LAYOUT_PAGES: Partial<Record<LayoutType, 'home' | 'blog'>> = {
  hero: 'home',
  nav_cards: 'home',
  post_timeline: 'blog',
}

export const TARGET_TYPE_LABELS: Record<TargetType, string> = {
  post: '文章',
  work: '作品',
  series: '专栏',
}

export function isNativeLayout(layoutType: string): boolean {
  return layoutType in NATIVE_LAYOUT_PAGES
}

export function availableLayouts(pageKey: 'home' | 'blog', columns: PageColumnOut[], editingId?: number): LayoutType[] {
  const all: LayoutType[] = ['list', 'grid', 'hero', 'nav_cards', 'post_timeline']
  return all.filter((lt) => {
    const nativePage = NATIVE_LAYOUT_PAGES[lt]
    if (!nativePage) return true
    if (nativePage !== pageKey) return false
    return !columns.some((c) => c.layout_type === lt && c.id !== editingId)
  })
}

export function moveItem<T>(list: T[], index: number, delta: number): T[] {
  const next = index + delta
  if (next < 0 || next >= list.length) return list
  const copy = list.slice()
  const [item] = copy.splice(index, 1)
  copy.splice(next, 0, item)
  return copy
}

export function pageKeyLabel(key: string): string {
  return key === 'home' ? '首页' : '博客页'
}

export function templateUrl(t: { is_active: boolean; page_key: string; code: string }): string {
  if (t.is_active && t.page_key === 'home') return '/'
  if (t.is_active && t.page_key === 'blog') return '/blog/'
  return `/pages/${t.code}/`
}

export function fullConfig(c?: SectionConfig | null): Required<SectionConfig> {
  return {
    show_title: c?.show_title ?? true,
    limit: c?.limit ?? null,
    show_summary: c?.show_summary ?? false,
    more_url: c?.more_url ?? null,
    more_text: c?.more_text ?? null,
  }
}

export function targetAdminLink(targetType: string, targetId: number, slug: string | null): string {
  if (targetType === 'post') return `/posts/${targetId}`
  if (targetType === 'work') return `/works/${targetId}`
  return slug ? `/posts?series=${encodeURIComponent(slug)}` : '/posts'
}
