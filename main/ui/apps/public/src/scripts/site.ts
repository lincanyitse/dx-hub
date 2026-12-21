// Public site interactions: theme toggle, mobile nav, list filtering, page view tracking.

import { nextTheme, THEME_KEY, type Theme } from '@dx-hub/shared'

function trackPageView() {
  const el = document.querySelector<HTMLElement>('[data-track-view]')
  if (!el) return
  const type = el.dataset.trackType
  const slug = el.dataset.trackSlug
  if (!type || !slug || (type !== 'post' && type !== 'work')) return
  try {
    const key = `dxh.viewed.${type}.${slug}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
  } catch {
    /* storage unavailable */
  }
  const payload = JSON.stringify({ target_type: type, slug })
  void fetch('/api/public/pageviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => {
    /* 统计失败不影响浏览 */
  })
}

function setTheme(next: Theme) {
  document.documentElement.setAttribute('data-theme', next)
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    /* storage unavailable */
  }
  const btn = document.querySelector<HTMLElement>('[data-theme-toggle]')
  if (btn) btn.textContent = next === 'dark' ? '☀' : '◐'
}

function toggleTheme() {
  setTheme(nextTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'))
}

function setNavOpen(open: boolean) {
  const nav = document.querySelector<HTMLElement>('[data-mobile-nav]')
  if (!nav) return
  nav.toggleAttribute('data-open', open)
  document.querySelector('[data-nav-toggle]')?.setAttribute('aria-expanded', String(open))
  document.body.style.overflow = open ? 'hidden' : ''
  if (open) nav.querySelector('a')?.focus()
}

document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement

  if (target.closest('[data-theme-toggle]')) {
    toggleTheme()
    return
  }

  if (target.closest('[data-nav-toggle]')) {
    setNavOpen(!document.querySelector('[data-mobile-nav]')?.hasAttribute('data-open'))
    return
  }

  const chip = target.closest<HTMLElement>('[data-filter]')
  if (chip) applyFilter(chip)
})

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.querySelector('[data-mobile-nav][data-open]')) setNavOpen(false)
})

function applyFilter(chip: HTMLElement) {
  const group = chip.closest('[data-filter-group]')
  const list = document.querySelector<HTMLElement>('[data-filter-list]')
  if (!group || !list) return

  group.querySelectorAll<HTMLElement>('[data-filter]').forEach((c) => {
    const on = c === chip
    c.setAttribute('aria-pressed', String(on))
    c.classList.toggle('dx-chip-on', on)
    c.classList.toggle('dx-chip', !on)
  })

  const activeKeys = Array.from(document.querySelectorAll<HTMLElement>('[data-filter-group]'))
    .map((g) => g.querySelector<HTMLElement>('[data-filter][aria-pressed="true"]')?.dataset.filter ?? '')
    .filter(Boolean)

  let visible = 0
  list.querySelectorAll<HTMLElement>('[data-tags]').forEach((item) => {
    const tags = (item.dataset.tags ?? '').split(' ').filter(Boolean)
    const show = activeKeys.every((key) => tags.includes(key))
    item.hidden = !show
    if (show) visible += 1
  })

  // 按年份分组的分组标题在全组无可见文章时一并隐藏。
  list.querySelectorAll<HTMLElement>(':scope > li').forEach((li) => {
    if (li.querySelector('[data-tags]')) li.hidden = !li.querySelector('[data-tags]:not([hidden])')
  })

  const empty = document.querySelector<HTMLElement>('[data-filter-empty]')
  if (empty) empty.hidden = visible > 0
}

function initFiltersFromUrl() {
  const params = new URLSearchParams(window.location.search)
  document.querySelectorAll<HTMLElement>('[data-filter-group][data-filter-group]').forEach((group) => {
    const key = group.dataset.filterGroup
    if (!key) return
    const value = params.get(key)
    if (!value) return
    const chip = group.querySelector<HTMLElement>(`[data-filter="${CSS.escape(value)}"]`)
    if (chip) applyFilter(chip)
  })
}

function initTracking() {
  if (document.visibilityState === 'visible') trackPageView()
  else
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'visible') trackPageView()
      },
      { once: true },
    )
}

if (typeof document !== 'undefined') {
  initTracking()
  initFiltersFromUrl()
}
