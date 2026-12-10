// source: docs/design/mockups/data/admin/resumes.list.json
import type { ResumeSummaryList } from '../../types'

export const resumesList = {
  items: [
    {
      id: 1,
      slug: 'main',
      name: '主简历 · 中文',
      full_name: '林澈',
      headline: '前端 / 全栈工程师',
      language: 'zh-CN',
      is_default: true,
      updated_at: '2026-12-08T14:20:00Z',
    },
    {
      id: 2,
      slug: 'english',
      name: '英文版',
      full_name: 'Che Lin',
      headline: 'Frontend / Full-stack Engineer',
      language: 'en',
      is_default: false,
      updated_at: '2026-11-30T10:12:00Z',
    },
    {
      id: 3,
      slug: 'concise',
      name: '精简版 · 投递用',
      full_name: '林澈',
      headline: '前端工程师',
      language: 'zh-CN',
      is_default: false,
      updated_at: '2026-10-02T17:45:00Z',
    },
  ],
} satisfies ResumeSummaryList
