import type { APIRoute } from 'astro'

import { getVars, publicClient } from '@/lib/client'
import { SITE_URL } from '@/lib/env'
import { plainSummary, renderMarkdown } from '@/lib/markdown'

const RSS_ITEM_LIMIT = 20
const FETCH_BATCH_SIZE = 10
const SUMMARY_MAX_CHARS = 200

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[ch] ?? ch)
}

function cdata(value: string): string {
  return value.replaceAll(']]>', ']]]]><![CDATA[>')
}

function absolutizeHtml(html: string, origin: string): string {
  return html.replace(/(\s(?:src|href)=")\/(?!\/)/g, `$1${origin}/`)
}

export const GET: APIRoute = async () => {
  const client = await publicClient()
  // listPosts 接口与 mock 均按发布时间倒序返回，直接取最新 RSS_ITEM_LIMIT 篇。
  const [{ items }, { t }] = await Promise.all([client.listPosts({ size: RSS_ITEM_LIMIT }), getVars()])
  const siteTitle = t('site.rss_title')
  const siteDescription = t('site.rss_description')
  const origin = new URL(SITE_URL).origin

  const details: Awaited<ReturnType<typeof client.getPost>>[] = []
  for (let i = 0; i < items.length; i += FETCH_BATCH_SIZE) {
    const batch = items.slice(i, i + FETCH_BATCH_SIZE)
    details.push(...(await Promise.all(batch.map((post) => client.getPost(post.slug)))))
  }

  const entries = details
    .map((post) => {
      const url = new URL(`/blog/${post.slug}/`, SITE_URL).href
      const date = post.published_at ? new Date(post.published_at).toUTCString() : ''
      const { html } = renderMarkdown(post.body_md)
      const contentHtml = absolutizeHtml(html, origin)
      const summary = plainSummary(post.seo_description?.trim() || contentHtml, SUMMARY_MAX_CHARS)
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      ${date ? `<pubDate>${date}</pubDate>` : ''}
      <description>${escapeXml(summary)}</description>
      <content:encoded><![CDATA[${cdata(contentHtml)}]]></content:encoded>
      ${post.category ? `<category>${escapeXml(post.category.name)}</category>` : ''}
    </item>`
    })
    .join('\n')

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeXml(siteTitle)}</title>
    <link>${new URL('/', SITE_URL).href}</link>
    <description>${escapeXml(siteDescription)}</description>
    <language>zh-CN</language>
${entries}
  </channel>
</rss>
`

  return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } })
}
