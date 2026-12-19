import { fileURLToPath, URL } from 'node:url'

import react from '@vitejs/plugin-react'
import UnoCSS from 'unocss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command }) => {
  const defaultLayout = process.env.VITE_ADMIN_DEFAULT_LAYOUT === 'topnav' ? 'topnav' : 'sidebar'
  return {
    // 开发态固定 /admin/；构建默认相对路径，运行时的入口路径由前端容器改写 <base href> 决定。
    base: process.env.VITE_BASE ?? (command === 'serve' ? '/admin/' : './'),
    plugins: [
      react(),
      UnoCSS(),
      {
        // Vite 不会替换标签属性里的 %VITE_*% 占位符，这里显式注入默认布局。
        name: 'dxhub-admin-default-layout',
        transformIndexHtml: (html) => html.replaceAll('%VITE_ADMIN_DEFAULT_LAYOUT%', defaultLayout),
      },
    ],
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
  }
})
