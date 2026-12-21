import type { PublicPostDetail, PublicSeriesDetail, PublicWorkDetail } from '@dx-hub/api/public'

type JsonLd = Record<string, unknown>

export function absoluteUrl(value: string | null | undefined, siteUrl: string): string | undefined {
  if (!value) return undefined
  if (/^https?:\/\//i.test(value)) return value
  return new URL(value, siteUrl).href
}

export function personJsonLd(name: string, siteUrl: string, extra: { jobTitle?: string; email?: string; sameAs?: string[] } = {}): JsonLd {
  return {
    '@type': 'Person',
    name,
    url: siteUrl,
    ...(extra.jobTitle ? { jobTitle: extra.jobTitle } : {}),
    ...(extra.email ? { email: `mailto:${extra.email}` } : {}),
    ...(extra.sameAs?.length ? { sameAs: extra.sameAs } : {}),
  }
}

export function websiteJsonLd(siteName: string, siteUrl: string, description: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteName,
    url: siteUrl,
    description,
    inLanguage: 'zh-CN',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteUrl.replace(/\/$/, '')}/search/?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  }
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }
}

export function postJsonLd(post: PublicPostDetail, opts: { siteUrl: string; siteName: string; authorName: string; description: string; image?: string }): JsonLd {
  const url = new URL(`/blog/${post.slug}/`, opts.siteUrl).href
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: opts.description,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(post.published_at ? { datePublished: post.published_at } : {}),
    dateModified: post.updated_at,
    inLanguage: 'zh-CN',
    keywords: post.tags.map((t) => t.name),
    ...(opts.image ? { image: [opts.image] } : {}),
    author: { '@type': 'Person', name: opts.authorName, url: opts.siteUrl },
    publisher: { '@type': 'Person', name: opts.authorName, url: opts.siteUrl },
    ...(post.series ? { isPartOf: { '@type': 'CreativeWorkSeries', name: post.series.title, url: new URL(`/blog/series/${post.series.slug}/`, opts.siteUrl).href } } : {}),
  }
}

export function workJsonLd(work: PublicWorkDetail, opts: { siteUrl: string; authorName: string; description: string; images?: string[] }): JsonLd {
  const url = new URL(`/works/${work.slug}/`, opts.siteUrl).href
  return {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    name: work.title,
    description: opts.description,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(work.published_at ? { datePublished: work.published_at } : {}),
    dateModified: work.updated_at,
    inLanguage: 'zh-CN',
    keywords: [...work.tags.map((t) => t.name), ...work.tech_stack],
    ...(opts.images?.length ? { image: opts.images } : {}),
    ...(work.external_url ? { sameAs: work.external_url } : {}),
    author: { '@type': 'Person', name: opts.authorName, url: opts.siteUrl },
  }
}

export function seriesJsonLd(series: PublicSeriesDetail, opts: { siteUrl: string; authorName: string; image?: string }): JsonLd {
  const url = new URL(`/blog/series/${series.slug}/`, opts.siteUrl).href
  return {
    '@context': 'https://schema.org',
    '@type': 'CreativeWorkSeries',
    name: series.title,
    ...(series.summary ? { description: series.summary } : {}),
    url,
    numberOfItems: series.post_count,
    inLanguage: 'zh-CN',
    ...(opts.image ? { image: [opts.image] } : {}),
    author: { '@type': 'Person', name: opts.authorName, url: opts.siteUrl },
  }
}
