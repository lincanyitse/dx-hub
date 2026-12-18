import { DEFAULT_SYSTEM_VARS } from '../../system-vars'
import type { SystemVarList } from '../../types'

const groupOf = (code: string) => {
  if (code.startsWith('common.') || code.startsWith('notfound.')) return 'site'
  return code.split('.')[0]
}

export const sysvarsList = {
  total: Object.keys(DEFAULT_SYSTEM_VARS).length,
  page: 1,
  size: 100,
  items: Object.entries(DEFAULT_SYSTEM_VARS).map(([code, value], index) => ({
    id: 200 + index,
    code,
    name: code,
    value,
    value_type:
      code === 'home.hero_title' ||
      code === 'contact.response_text' ||
      code === 'site.description' ||
      code === 'site.rss_description' ||
      code.endsWith('_desc') ||
      code === 'works.subtitle' ||
      code === 'blog.subtitle' ||
      code === 'contact.subtitle' ||
      code === 'contact.success_message' ||
      code === 'contact.submit_failed' ||
      code === 'contact.form_message_placeholder'
        ? 'textarea'
        : code === 'footer.github_url'
          ? 'url'
          : code === 'contact.email' || code === 'footer.email'
            ? 'email'
            : 'text',
    group_code: groupOf(code),
    description: null,
    is_public: true,
    is_system: true,
    status: 'enabled',
    sort_order: index + 1,
    created_at: '2026-12-18T00:00:00Z',
    updated_at: '2026-12-18T00:00:00Z',
  })),
} satisfies SystemVarList
