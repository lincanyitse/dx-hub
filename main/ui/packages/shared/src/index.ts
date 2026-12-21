export { renderMarkdown, type TocEntry } from './markdown'
export { toWechatHtml } from './wechat'
const pad = (n: number) => (n < 10 ? `0${n}` : String(n))

function toDate(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

export function fmtDate(iso: string | null | undefined): string {
  const d = toDate(iso)
  return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '—'
}

export function fmtDateTime(iso: string | null | undefined): string {
  const d = toDate(iso)
  return d ? `${fmtDate(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}` : '—'
}

export function fmtMonthDay(iso: string | null | undefined): string {
  const d = toDate(iso)
  return d ? `${d.getMonth() + 1} 月 ${d.getDate()} 日` : '—'
}

export function yearOf(iso: string | null | undefined): number | null {
  return toDate(iso)?.getFullYear() ?? null
}

export function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** datetime-local input value -> RFC3339, empty -> null */
export function localInputToIso(value: string): string | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** RFC3339 -> datetime-local input value */
export function isoToLocalInput(iso: string | null | undefined): string {
  const d = toDate(iso)
  if (!d) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Browser-side UI preferences shared by both apps. */
export const THEME_KEY = 'dxh.ui.theme'

export type Theme = 'light' | 'dark'

export function nextTheme(current: Theme): Theme {
  return current === 'dark' ? 'light' : 'dark'
}
