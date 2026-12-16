import { fileURLToPath, URL } from 'node:url'

import react from '@vitejs/plugin-react'
import UnoCSS from 'unocss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // 开发态固定 /admin/；构建默认相对路径，运行时的入口路径由前端容器改写 <base href> 决定。
  base: process.env.VITE_BASE ?? (command === 'serve' ? '/admin/' : './'),
  plugins: [react(), UnoCSS()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: process.env.VITE_API_BASE_URL || 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
}))
