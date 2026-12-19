import { marked } from 'marked'
import sanitizeHtml from 'sanitize-html'

export interface TocEntry {
  id: string
  text: string
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'p',
    'br',
    'hr',
    'blockquote',
    'pre',
    'code',
    'ul',
    'ol',
    'li',
    'strong',
    'em',
    'del',
    's',
    'a',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
  ],
  allowedAttributes: {
    h1: ['id'],
    h2: ['id'],
    h3: ['id'],
    h4: ['id'],
    h5: ['id'],
    h6: ['id'],
    a: ['href', 'title'],
    img: ['src', 'alt', 'title'],
    code: ['class'],
    th: ['align'],
    td: ['align'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
}

/** Markdown → sanitized HTML with slugged h2 ids and a table of contents. */
export function renderMarkdown(md: string | null | undefined): { html: string; toc: TocEntry[] } {
  if (!md) return { html: '', toc: [] }

  const toc: TocEntry[] = []
  const used = new Map<string, number>()

  const renderer = new marked.Renderer()
  renderer.heading = ({ text, depth }) => {
    const base = text
      .toLowerCase()
      .replace(/[^\w一-龥]+/g, '-')
      .replace(/^-|-$/g, '')
    const n = used.get(base) ?? 0
    used.set(base, n + 1)
    const id = n === 0 ? base : `${base}-${n + 1}`
    if (depth === 2) toc.push({ id, text })
    return `<h${depth} id="${id}">${text}</h${depth}>`
  }

  const raw = marked.parse(md, { async: false, renderer })
  const html = sanitizeHtml(raw, SANITIZE_OPTIONS)
  return { html, toc }
}
