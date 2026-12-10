import { STORAGE } from '@/lib/env'

type Theme = 'light' | 'dark'

export function currentTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

export function ThemeToggle() {
  const toggle = () => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark'
    document.documentElement.setAttribute('data-theme', next)
    try {
      localStorage.setItem(STORAGE.theme, next)
    } catch {
      /* storage unavailable */
    }
  }
  return (
    <button className="icon-btn" type="button" onClick={toggle} aria-label="切换主题">
      ◐
    </button>
  )
}
