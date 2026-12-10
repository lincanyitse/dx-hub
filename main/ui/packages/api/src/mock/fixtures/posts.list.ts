// source: docs/design/mockups/data/admin/posts.list.json
import type { PostList } from '../../types'

export const postsList = {
  total: 5,
  page: 1,
  size: 20,
  items: [
    {
      id: 1,
      slug: 'why-astro',
      title: '为什么我把静态站换成了 Astro',
      status: 'published',
      category: {
        id: 1,
        slug: 'engineering',
        name: '工程',
        sort_order: 1,
      },
      tags: [
        {
          id: 5,
          slug: 'astro',
          name: 'Astro',
          color: '#9c3a26',
        },
        {
          id: 7,
          slug: 'typescript',
          name: 'TypeScript',
          color: '#2563eb',
        },
      ],
      published_at: '2026-12-03T02:00:00Z',
      reading_minutes: 8,
      created_at: '2026-11-20T12:00:00Z',
      updated_at: '2026-12-03T02:00:00Z',
    },
    {
      id: 2,
      slug: 'api-contract-habits',
      title: '接口契约先行的三个小习惯',
      status: 'published',
      category: {
        id: 1,
        slug: 'engineering',
        name: '工程',
        sort_order: 1,
      },
      tags: [
        {
          id: 6,
          slug: 'fastapi',
          name: 'FastAPI',
          color: '#059669',
        },
      ],
      published_at: '2026-10-18T01:30:00Z',
      reading_minutes: 6,
      created_at: '2026-10-10T09:00:00Z',
      updated_at: '2026-10-18T01:30:00Z',
    },
    {
      id: 3,
      slug: 'freelance-year-one',
      title: '自由职业第一年：报价与排期',
      status: 'published',
      category: {
        id: 3,
        slug: 'essay',
        name: '随笔',
        sort_order: 3,
      },
      tags: [
        {
          id: 8,
          slug: 'freelance',
          name: '自由职业',
          color: '#c2410c',
        },
      ],
      published_at: '2025-12-15T00:00:00Z',
      reading_minutes: 11,
      created_at: '2025-12-01T03:00:00Z',
      updated_at: '2025-12-15T00:00:00Z',
    },
    {
      id: 4,
      slug: 'form-anatomy',
      title: '后台表单的 80% 都是同一件事',
      status: 'draft',
      category: {
        id: 2,
        slug: 'tooling',
        name: '工具',
        sort_order: 2,
      },
      tags: [],
      published_at: null,
      reading_minutes: null,
      created_at: '2026-11-05T08:00:00Z',
      updated_at: '2026-11-22T15:10:00Z',
    },
    {
      id: 5,
      slug: 'unocss-tokens',
      title: '用 UnoCSS 重写一份设计令牌',
      status: 'published',
      category: {
        id: 2,
        slug: 'tooling',
        name: '工具',
        sort_order: 2,
      },
      tags: [
        {
          id: 7,
          slug: 'typescript',
          name: 'TypeScript',
          color: '#2563eb',
        },
      ],
      published_at: '2025-06-30T06:00:00Z',
      reading_minutes: 7,
      created_at: '2025-06-20T10:00:00Z',
      updated_at: '2025-06-30T06:00:00Z',
    },
  ],
} satisfies PostList
