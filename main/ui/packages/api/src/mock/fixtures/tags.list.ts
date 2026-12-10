// source: docs/design/mockups/data/shared/tags.list.json
import type { TagList } from '../../types'

export const tagsList = {
  items: [
    {
      id: 1,
      slug: 'web-app',
      name: 'Web 应用',
      color: '#2563eb',
    },
    {
      id: 2,
      slug: 'devtool',
      name: '开发者工具',
      color: '#7c3aed',
    },
    {
      id: 3,
      slug: 'opensource',
      name: '开源',
      color: '#059669',
    },
    {
      id: 4,
      slug: 'react',
      name: 'React',
      color: '#0ea5e9',
    },
    {
      id: 5,
      slug: 'astro',
      name: 'Astro',
      color: '#9c3a26',
    },
    {
      id: 6,
      slug: 'fastapi',
      name: 'FastAPI',
      color: '#059669',
    },
    {
      id: 7,
      slug: 'typescript',
      name: 'TypeScript',
      color: '#2563eb',
    },
    {
      id: 8,
      slug: 'freelance',
      name: '自由职业',
      color: '#c2410c',
    },
  ],
} satisfies TagList
