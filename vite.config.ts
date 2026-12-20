import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// base './' so the built page works from any folder (e.g. GitHub Pages).
// VitePWA adds a service worker that caches the page, the solver and its
// WebAssembly file, so after one visit the planner works with no internet.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  worker: { format: 'es' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icon.svg', 'icon-192.png'],
      manifest: {
        name: 'Outpost Planner',
        short_name: 'Outpost',
        description: 'A moon-base week timetable built by a constraint solver, in your browser.',
        theme_color: '#1A2130',
        background_color: '#1A2130',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,woff2,svg,png}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, // the solver's .wasm is about 4 MB
      },
    }),
  ],
});
