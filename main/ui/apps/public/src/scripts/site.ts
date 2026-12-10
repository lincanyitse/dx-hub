// Public site interactions: theme toggle, mobile nav, list filtering.

const THEME_KEY = 'dxh.ui.theme'

type Theme = 'light' | 'dark'

function currentTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

function toggleTheme() {
  const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme', next)
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    /* storage unavailable */
  }
  document.querySelectorAll<HTMLElement>('[data-theme-toggle]').forEach((btn) => {
    btn.textContent = next === 'dark' ? '☀' : '◐'
  })
}

document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement

  if (target.closest('[data-theme-toggle]')) {
    toggleTheme()
    return
  }

  if (target.closest('[data-nav-toggle]')) {
    const nav = document.querySelector<HTMLElement>('[data-mobile-nav]')
    const btn = target.closest<HTMLElement>('[data-nav-toggle]')!
    const open = nav?.hasAttribute('data-open') ?? false
    if (nav) {
      if (open) nav.removeAttribute('data-open')
      else nav.setAttribute('data-open', '')
    }
    btn.setAttribute('aria-expanded', String(!open))
    document.body.style.overflow = open ? '' : 'hidden'
    if (!open) nav?.querySelector('a')?.focus()
    return
  }

  const chip = target.closest<HTMLElement>('[data-filter]')
  if (chip) applyFilter(chip)
})

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  const nav = document.querySelector<HTMLElement>('[data-mobile-nav][data-open]')
  if (!nav) return
  nav.removeAttribute('data-open')
  document.querySelector('[data-nav-toggle]')?.setAttribute('aria-expanded', 'false')
  document.body.style.overflow = ''
})

function applyFilter(chip: HTMLElement) {
  const group = chip.closest('[data-filter-group]')
  const key = chip.dataset.filter ?? ''
  const list = document.querySelector<HTMLElement>('[data-filter-list]')
  if (!group || !list) return

  group.querySelectorAll<HTMLElement>('[data-filter]').forEach((c) => {
    c.setAttribute('aria-pressed', String(c === chip))
    c.className = c === chip ? 'dx-chip-on cursor-pointer bg-transparent' : 'dx-chip cursor-pointer bg-transparent'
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
