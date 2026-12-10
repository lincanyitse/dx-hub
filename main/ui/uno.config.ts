import { defineConfig, presetWind3 } from 'unocss'

export default defineConfig({
  // preflight: false keeps project CSS in control of button/input resets;
  // base.css already provides the reset this app needs.
  presets: [presetWind3({ preflight: false })],
  preflights: [
    {
      getCSS: () => `
html, body, #root { height: 100%; margin: 0; }
body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
`,
    },
  ],
})
