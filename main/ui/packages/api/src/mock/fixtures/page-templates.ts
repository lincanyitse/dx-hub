import type { SectionConfig } from '../../types'

export const NATIVE_LAYOUT_PAGES: Record<string, 'home' | 'blog'> = {
  hero: 'home',
  nav_cards: 'home',
  post_timeline: 'blog',
}

export const CONTENT_LAYOUTS = ['list', 'grid']

export function sectionConfig(c?: Partial<SectionConfig> | null): SectionConfig {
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
