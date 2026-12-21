import type { PostSeriesOut } from '../../types'

export const seriesList = {
  items: [
    {
      id: 1,
      slug: 'frontend-notes',
      title: '前端手记',
      summary: '从设计令牌到接口契约，记录前端工程里的取舍与实践。',
      cover_url: null,
      status: 'ongoing',
      sort_order: 1,
      post_count: 2,
      created_at: '2025-06-01T08:00:00Z',
      updated_at: '2026-10-18T01:30:00Z',
    },
  ],
} satisfies { items: PostSeriesOut[] }
