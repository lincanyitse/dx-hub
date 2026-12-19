export interface SearchIndexItem {
  type: 'post' | 'work'
  slug: string
  title: string
  summary: string
  url: string
  tags: string[]
  category: string | null
}

export interface SearchIndex {
  generated_at: string
  items: SearchIndexItem[]
}

/** 纯函数：按空格分词（AND），标题 3 分、标签/分类 2 分、摘要 1 分，按得分降序。 */
export function searchItems(items: SearchIndexItem[], query: string): SearchIndexItem[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return []
  const scored: { item: SearchIndexItem; score: number }[] = []
  for (const item of items) {
    const title = item.title.toLowerCase()
    const summary = item.summary.toLowerCase()
    const meta = [...item.tags, item.category ?? ''].join(' ').toLowerCase()
    let score = 0
    let matchedAll = true
    for (const term of terms) {
      let hit = 0
      if (title.includes(term)) hit = 3
      else if (meta.includes(term)) hit = 2
      else if (summary.includes(term)) hit = 1
      if (hit === 0) {
        matchedAll = false
        break
      }
      score += hit
    }
    if (matchedAll) scored.push({ item, score })
  }
  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
  return scored.map((s) => s.item)
}

async function main() {
  const inputEl = document.querySelector<HTMLInputElement>('[data-search-input]')
  const listEl = document.querySelector<HTMLElement>('[data-search-results]')
  const statusEl = document.querySelector<HTMLElement>('[data-search-status]')
  if (!inputEl || !listEl || !statusEl) return
  const input: HTMLInputElement = inputEl
  const list: HTMLElement = listEl
  const status: HTMLElement = statusEl

  const t = (key: string, fallback: string) => document.querySelector(`[data-search-text="${key}"]`)?.textContent ?? fallback
  const emptyText = t('empty', '没有找到匹配的文章或作品。')
  const hintText = t('hint', '输入关键词，按标题、标签或摘要搜索。')
  const countTpl = t('count', '找到 {n} 条结果')
  const errorText = t('error', '搜索索引加载失败，请稍后再试。')
  const typePost = t('type_post', '文章')
  const typeWork = t('type_work', '作品')

  let index: SearchIndex | null = null
  let loading: Promise<SearchIndex | null> | null = null

  async function loadIndex(): Promise<SearchIndex | null> {
    if (index) return index
    if (!loading) {
      loading = fetch('/search-index.json')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: SearchIndex | null) => {
          index = data
          return data
        })
        .catch(() => null)
        .finally(() => {
          loading = null
        })
    }
    return loading
  }

  function render(query: string) {
    list.replaceChildren()
    const trimmed = query.trim()
    if (!trimmed) {
      status.textContent = hintText
      return
    }
    void loadIndex().then((data) => {
      if (!data) {
        status.textContent = errorText
        return
      }
      const results = searchItems(data.items, trimmed)
      if (results.length === 0) {
        status.textContent = emptyText
        return
      }
      status.textContent = countTpl.replace('{n}', String(results.length))
      for (const item of results) {
        const row = document.createElement('a')
        row.href = item.url
        row.className = 'block py-5 border-b border-line no-underline group'
        const meta = document.createElement('div')
        meta.className = 'flex items-center gap-2 text-[0.8125rem] text-ink-muted mb-1.5'
        const badge = document.createElement('span')
        badge.textContent = item.type === 'post' ? typePost : typeWork
        meta.appendChild(badge)
        const extra = [item.category, ...item.tags].filter(Boolean).join(' · ')
        if (extra) {
          const sep = document.createElement('span')
          sep.textContent = '·'
          meta.appendChild(sep)
          const rest = document.createElement('span')
          rest.textContent = extra
          meta.appendChild(rest)
        }
        const title = document.createElement('h2')
        title.className = 'font-display text-[1.25rem] leading-tight font-medium m-0 group-hover:text-accent'
        title.textContent = item.title
        row.appendChild(meta)
        row.appendChild(title)
        if (item.summary) {
          const summary = document.createElement('p')
          summary.className = 'text-[0.875rem] text-ink-muted mt-1.5 mb-0'
          summary.textContent = item.summary
          row.appendChild(summary)
        }
        list.appendChild(row)
      }
    })
  }

  let timer: number | undefined
  function syncQuery(query: string) {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      render(query)
      const url = new URL(location.href)
      if (query.trim()) url.searchParams.set('q', query.trim())
      else url.searchParams.delete('q')
      history.replaceState(null, '', url)
    }, 150)
  }

  input.addEventListener('input', () => syncQuery(input.value))
  const initial = new URLSearchParams(location.search).get('q') ?? ''
  if (initial) input.value = initial
  render(input.value)
  if (!input.value) input.focus()
}

if (typeof document !== 'undefined' && document.querySelector('[data-search-input]')) void main()
