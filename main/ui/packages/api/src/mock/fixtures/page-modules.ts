import type { AdminPageModule, PageModuleInput, PublicPageModule } from '../../types'

/** 与后端 app/services/page_modules.py 的 _DEFAULT_TEMPLATES 保持一致。 */
export const DEFAULT_PAGE_MODULE_INPUTS: Record<'home' | 'blog', PageModuleInput[]> = {
  home: [
    { module_type: 'hero', title: null, enabled: true, config: {} },
    { module_type: 'nav_cards', title: null, enabled: true, config: {} },
  ],
  blog: [
    { module_type: 'series_list', title: null, enabled: true, config: { source: 'all' } },
    { module_type: 'post_timeline', title: null, enabled: true, config: {} },
  ],
}

export function buildDefaultAdminModules(page: 'home' | 'blog', startId = 1): AdminPageModule[] {
  const ts = new Date().toISOString()
  return DEFAULT_PAGE_MODULE_INPUTS[page].map((item, index) => ({
    id: startId + index,
    module_type: item.module_type,
    title: item.title ?? null,
    enabled: item.enabled ?? true,
    sort_order: index,
    config: { ...item.config },
    updated_at: ts,
  }))
}

export function toPublicPageModules(items: AdminPageModule[]): PublicPageModule[] {
  return items.filter((m) => m.enabled).map(({ id, module_type, title, sort_order, config }) => ({ id, module_type, title, sort_order, config: { ...config } }))
}
