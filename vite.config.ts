import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  server: {
    // The SPA calls relative `/api/...` URLs, so the dev server proxies them to
    // the API (`npm run dev:api` -> wrangler on :8787, or the Node server).
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API_TARGET ?? 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'MyVault',
        short_name: 'MyVault',
        description: 'A private workspace for your digital life.',
        theme_color: '#5267E8',
        background_color: '#F8FAFC',
        display: 'standalone',
      },
    }),
  ],
})
