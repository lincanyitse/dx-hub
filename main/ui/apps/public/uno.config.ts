import { defineConfig, presetWind3 } from 'unocss'

// Public-site config. Kept separate from the workspace root config so admin
// styles are untouched; UnoCSS resolves the nearest config from the app root.
export default defineConfig({
  presets: [
    presetWind3({
      preflight: false,
      dark: {
        dark: 'html[data-theme="dark"]',
        light: 'html[data-theme="light"]',
      },
    }),
  ],
  theme: {
    colors: {
      paper: 'var(--c-paper)',
      ink: 'var(--c-ink)',
      'ink-muted': 'var(--c-ink-muted)',
      line: 'var(--c-line)',
      accent: 'var(--c-accent)',
      'accent-soft': 'var(--c-accent-soft)',
      code: 'var(--c-code-bg)',
      'code-ink': 'var(--c-code-text)',
    },
    fontFamily: {
      display: 'var(--f-display)',
      sans: 'var(--f-body)',
      mono: 'var(--f-mono)',
    },
    // Keys must be kebab-case: UnoCSS emits extra tuple entries verbatim, so
    // camelCase would produce invalid CSS and silently drop the line height.
    fontSize: {
      display: ['clamp(2.5rem, 6vw, 4rem)', { 'line-height': '1.05', 'letter-spacing': '-0.02em', 'font-weight': '500' }],
      title: ['clamp(2.25rem, 5vw, 3.25rem)', { 'line-height': '1.05', 'letter-spacing': '-0.02em', 'font-weight': '500' }],
      section: ['2rem', { 'line-height': '1.2', 'letter-spacing': '-0.01em', 'font-weight': '500' }],
      body: ['1.0625rem', { 'line-height': '1.75' }],
    },
    maxWidth: {
      measure: '68ch',
    },
  },
  shortcuts: {
    'dx-wrap': 'mx-auto w-[min(1080px,calc(100%-2.5rem))] md:w-[min(1080px,calc(100%-3rem))]',
    'dx-eyebrow': 'text-[0.75rem] leading-[1.75] tracking-[0.16em] uppercase text-ink-muted mt-3 mb-0',
    'dx-btn': 'inline-flex items-center gap-2 px-[18px] py-[10px] border border-ink rounded-sm text-[0.9375rem] no-underline text-ink hover:(border-accent text-accent)',
    'dx-btn-primary':
      'inline-flex items-center gap-2 px-[18px] py-[10px] rounded-sm text-[0.9375rem] no-underline bg-ink text-paper border border-ink hover:(bg-accent border-accent text-paper)',
    'dx-chip': 'px-[14px] py-[5px] border border-line rounded-full text-[0.875rem] text-ink-muted bg-transparent hover:(text-ink border-ink)',
    'dx-chip-on': 'px-[14px] py-[5px] border border-ink rounded-full text-[0.875rem] text-ink bg-transparent',
    'dx-tag': 'px-[10px] py-[3px] border border-line rounded-sm text-[0.8125rem] text-ink-muted',
    'dx-label': 'text-[0.8125rem] tracking-[0.06em] uppercase text-ink-muted',
    'dx-input': 'w-full border border-line rounded-sm bg-transparent px-3 py-[10px] text-[1rem] text-ink placeholder:text-ink-muted focus:(outline-none border-ink)',
  },
})
