import type { APIRoute } from 'astro'

import { publicClient } from '@/lib/client'

interface SearchIndexItem {
  type: 'post' | 'work'
  slug: string
  title: string
  summary: string
  url: string
  tags: string[]
  category: string | null
}

function plainSummary(value: string | null | undefined): string {
  if (!value) return ''
  const text = value
    .replace(/```[\s\S]*?```|`[^`]*`|<[^>]+>|[#>*_\-[\]()!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 160 ? `${text.slice(0, 160)}…` : text
}

export const GET: APIRoute = async () => {
  const client = await publicClient()
  const [posts, works] = await Promise.all([client.listPosts({ size: 100 }), client.listWorks({ size: 100 })])
  const postDetails = await Promise.all(posts.items.map((p) => client.getPost(p.slug)))

  const items: SearchIndexItem[] = [
    ...postDetails.map((p) => ({
      type: 'post' as const,
      slug: p.slug,
      title: p.title,
      summary: plainSummary(p.seo_description ?? p.body_md),
      url: `/blog/${p.slug}/`,
      tags: p.tags.map((t) => t.name),
      category: p.category?.name ?? null,
    })),
    ...works.items.map((w) => ({
      type: 'work' as const,
      slug: w.slug,
      title: w.title,
      summary: plainSummary(w.summary),
      url: `/works/${w.slug}/`,
      tags: w.tags.map((t) => t.name),
      category: null,
    })),
  ]

  const body = JSON.stringify({ generated_at: new Date().toISOString(), items })
  return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } })
}
