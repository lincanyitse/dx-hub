// @ts-check
import { fileURLToPath } from 'node:url'

import { defineConfig } from 'astro/config'
import UnoCSS from 'unocss/astro'

// https://astro.build/config
export default defineConfig({
  integrations: [UnoCSS({ injectReset: true })],
  vite: {
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      proxy: {
        '/admin': {
          target: 'http://localhost:5173',
          changeOrigin: true,
        },
      },
    },
  },
})
