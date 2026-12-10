// @ts-check
import { fileURLToPath } from 'node:url'

import { defineConfig } from 'astro/config'
import UnoCSS from 'unocss/astro'

// Shell env only — astro.config.mjs cannot read .env files. Override per run:
// PUBLIC_API_PROXY_TARGET=http://localhost:8787 pnpm dev
const API_PROXY_TARGET = process.env.PUBLIC_API_PROXY_TARGET ?? 'http://localhost:8000'

// https://astro.build/config
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL ?? 'http://localhost:4321',
  trailingSlash: 'always',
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
        '/api': {
          target: API_PROXY_TARGET,
          changeOrigin: true,
        },
      },
    },
  },
})
