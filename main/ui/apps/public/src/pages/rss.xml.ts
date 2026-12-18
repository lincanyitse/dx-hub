import type { APIRoute } from 'astro'

import { getVars, publicClient } from '@/lib/client'
import { SITE_URL } from '@/lib/env'

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[ch] ?? ch)
}

export const GET: APIRoute = async () => {
  const client = await publicClient()
  const [{ items }, { t }] = await Promise.all([client.listPosts({ size: 100 }), getVars()])
  const SITE_NAME = t('site.rss_title')
  const DESCRIPTION = t('site.rss_description')
  const sorted = [...items].sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''))

  const entries = sorted
    .map((post) => {
      const url = new URL(`/blog/${post.slug}/`, SITE_URL).href
      const date = post.published_at ? new Date(post.published_at).toUTCString() : ''
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      ${date ? `<pubDate>${date}</pubDate>` : ''}
      ${post.category ? `<category>${escapeXml(post.category.name)}</category>` : ''}
    </item>`
    })
    .join('\n')

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${SITE_NAME}</title>
    <link>${new URL('/', SITE_URL).href}</link>
    <description>${escapeXml(DESCRIPTION)}</description>
    <language>zh-CN</language>
${entries}
  </channel>
</rss>
`

  return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } })
}
