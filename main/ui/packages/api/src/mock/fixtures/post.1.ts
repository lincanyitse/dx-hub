// source: docs/design/mockups/data/admin/post.1.json
import type { PostDetail } from '../../types'

export const post1 = {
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
  body_md:
    '## 从 SPA 开始的成本\n\n这个站最初是一个纯前端的 SPA。好处是开发顺手，坏处也很直接：一篇文章要先加载 200KB 的 JS 才能看见第一行字。对内容站来说，这不划算。\n\n## Astro 带来的变化\n\nAstro 默认输出静态 HTML，只在需要交互的地方加载脚本。\n\n> 内容站的第一性能指标不是 TTI，而是「多久能看到第一行字」。\n\n## 代价与取舍\n\n- 后台与前台从同一个应用拆成了两个：多一个部署单元，但边界更清晰。\n- 动态交互需要单独挂载岛屿组件，对非常复杂的页面要多考虑一层。',
  cover_url: null,
  seo_title: '为什么我把静态站换成了 Astro',
  seo_description: '从 SPA 到 SSG 的迁移记录与取舍。',
} satisfies PostDetail
