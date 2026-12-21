import type { APIRoute } from 'astro'

import { getPublishedResumes, publicClient } from '@/lib/client'
import { SITE_URL } from '@/lib/env'

const STATIC_PATHS = ['/', '/works/', '/blog/', '/resume/', '/contact/', '/search/']

export const GET: APIRoute = async () => {
  const client = await publicClient()
  const [works, posts, series, resumes] = await Promise.all([client.listWorks({ size: 100 }), client.listPosts({ size: 100 }), client.listSeries(), getPublishedResumes(client)])

  const paths = [
    ...STATIC_PATHS,
    ...series.map((s) => `/blog/series/${s.slug}/`),
    ...works.items.map((w) => `/works/${w.slug}/`),
    ...posts.items.map((p) => `/blog/${p.slug}/`),
    ...resumes.map((r) => `/resumes/${r.slug}/`),
  ]

  const urls = paths.map((path) => `  <url><loc>${new URL(path, SITE_URL).href}</loc></url>`).join('\n')
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`

  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
}
