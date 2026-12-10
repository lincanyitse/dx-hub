// Public site interactions: theme toggle, mobile nav, list filtering.

import { nextTheme, THEME_KEY, type Theme } from '@dx-hub/shared'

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
  const key = chip.dataset.filter ?? ''
  const list = document.querySelector<HTMLElement>('[data-filter-list]')
  if (!group || !list) return

  group.querySelectorAll<HTMLElement>('[data-filter]').forEach((c) => {
    const on = c === chip
    c.setAttribute('aria-pressed', String(on))
    c.classList.toggle('dx-chip-on', on)
    c.classList.toggle('dx-chip', !on)
  })

  let visible = 0
  list.querySelectorAll<HTMLElement>('[data-tags]').forEach((item) => {
    const tags = (item.dataset.tags ?? '').split(' ').filter(Boolean)
    const show = !key || tags.includes(key)
    item.hidden = !show
    if (show) visible += 1
  })

  const empty = document.querySelector<HTMLElement>('[data-filter-empty]')
  if (empty) empty.hidden = visible > 0
}
