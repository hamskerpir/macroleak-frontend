import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    vue(),
    vueJsx(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('/echarts/') || id.includes('/zrender/')) {
              return 'vendor-echarts'
            }
            if (id.includes('/three/')) {
              return 'vendor-three'
            }
            if (id.includes('/@observablehq/plot/') || id.includes('/d3-') || id.includes('/isoformat/') || id.includes('/interval-tree-1d/')) {
              return 'vendor-plot'
            }
            if (id.includes('/vue/') || id.includes('/@vue/') || id.includes('/vue-router/')) {
              return 'vendor-vue'
            }
          }
          return undefined
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        timeout: 300_000,
        proxyTimeout: 300_000,
      },
    },
  },
})
