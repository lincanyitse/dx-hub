import { defineConfig, presetWind3 } from 'unocss'

export default defineConfig({
  presets: [presetWind3()],
  preflights: [
    {
      getCSS: () => `
html, body, #root { height: 100%; margin: 0; }
body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
`,
    },
  ],
})
