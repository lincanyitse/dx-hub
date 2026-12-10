// source: docs/design/mockups/data/shared/categories.list.json
import type { CategoryList } from '../../types'

export const categoriesList = {
  items: [
    {
      id: 1,
      slug: 'engineering',
      name: '工程',
      sort_order: 1,
    },
    {
      id: 2,
      slug: 'tooling',
      name: '工具',
      sort_order: 2,
    },
    {
      id: 3,
      slug: 'essay',
      name: '随笔',
      sort_order: 3,
    },
  ],
} satisfies CategoryList
