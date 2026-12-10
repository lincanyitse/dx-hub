// source: docs/design/mockups/data/admin/works.list.json
import type { WorkList } from '../../types'

export const worksList = {
  total: 4,
  page: 1,
  size: 20,
  items: [
    {
      id: 1,
      slug: 'self-serve-publisher',
      title: '内容团队的自助发布台',
      summary: '让三位编辑不用再排队找技术，自己完成从草稿到发布的全流程。',
      year: 2026,
      status: 'published',
      sort_order: 1,
      published_at: '2026-05-20T10:00:00Z',
      tags: [
        {
          id: 1,
          slug: 'web-app',
          name: 'Web 应用',
          color: '#2563eb',
        },
        {
          id: 4,
          slug: 'react',
          name: 'React',
          color: '#0ea5e9',
        },
        {
          id: 6,
          slug: 'fastapi',
          name: 'FastAPI',
          color: '#059669',
        },
      ],
      created_at: '2026-04-02T09:12:00Z',
      updated_at: '2026-12-08T14:20:00Z',
    },
    {
      id: 2,
      slug: 'design-system-sketcher',
      title: '面向设计系统的手稿工具',
      summary: '低 fidelity 画布，产出直接可用的 design token。',
      year: 2025,
      status: 'published',
      sort_order: 2,
      published_at: '2025-09-14T08:00:00Z',
      tags: [
        {
          id: 2,
          slug: 'devtool',
          name: '开发者工具',
          color: '#7c3aed',
        },
        {
          id: 7,
          slug: 'typescript',
          name: 'TypeScript',
          color: '#2563eb',
        },
      ],
      created_at: '2025-08-01T06:40:00Z',
      updated_at: '2026-11-22T09:05:00Z',
    },
    {
      id: 3,
      slug: 'inquiry-workflow',
      title: '小团队的询盘工作流',
      summary: '把零散的邮件询盘收拢成可跟进的状态列表。',
      year: 2024,
      status: 'draft',
      sort_order: 3,
      published_at: null,
      tags: [
        {
          id: 1,
          slug: 'web-app',
          name: 'Web 应用',
          color: '#2563eb',
        },
      ],
      created_at: '2024-11-02T11:00:00Z',
      updated_at: '2026-12-01T18:40:00Z',
    },
    {
      id: 4,
      slug: 'astro-theme-plugin',
      title: '静态站生成器的主题插件',
      summary: '为 Astro 提供一套可组合的排版主题。',
      year: 2025,
      status: 'published',
      sort_order: 4,
      published_at: '2025-06-08T07:30:00Z',
      tags: [
        {
          id: 3,
          slug: 'opensource',
          name: '开源',
          color: '#059669',
        },
        {
          id: 5,
          slug: 'astro',
          name: 'Astro',
          color: '#9c3a26',
        },
      ],
      created_at: '2025-05-10T12:00:00Z',
      updated_at: '2026-10-11T11:30:00Z',
    },
  ],
} satisfies WorkList
