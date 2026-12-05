import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base: './' pozwala hostować aplikację w dowolnym podkatalogu (np. GitHub Pages)
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,webp}'] },
      manifest: {
        name: 'Dziennik siłowni',
        short_name: 'Siłownia',
        description: 'Treningi, progresja, postępy i pomiary ciała',
        lang: 'pl',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0F1012',
        theme_color: '#0F1012',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }
        ]
      }
    })
  ]
});
