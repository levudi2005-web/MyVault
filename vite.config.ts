import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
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
