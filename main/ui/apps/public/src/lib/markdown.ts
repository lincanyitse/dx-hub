export { renderMarkdown, type TocEntry } from '@dx-hub/shared'

export function plainSummary(value: string | null | undefined, maxLength = 160): string {
  if (!value) return ''
  const text = value
    .replace(/```[\s\S]*?```|`[^`]*`|<[^>]+>|[#>*_\-[\]()!]/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
}
