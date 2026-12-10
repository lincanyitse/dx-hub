import { marked } from 'marked'

export interface TocEntry {
  id: string
  text: string
}

/** Markdown → HTML with slugged h2 ids and a table of contents. */
export function renderMarkdown(md: string | null | undefined): { html: string; toc: TocEntry[] } {
  if (!md) return { html: '', toc: [] }

  const toc: TocEntry[] = []
  const used = new Map<string, number>()

  const renderer = new marked.Renderer()
  renderer.heading = ({ tokens, depth }) => {
    const text = tokens.map((t) => ('text' in t ? t.text : '')).join('')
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

  const html = marked.parse(md, { async: false, renderer }) as string
  return { html, toc }
}
