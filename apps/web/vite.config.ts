import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// One origin for the app and the API, as in production, so the session cookie just works.
const target = process.env['API_ADDRESS'] ?? 'http://127.0.0.1:3000';
const proxy = {
  '/api': { target, ws: true },
  // Published posts. They are pages of the server, not of the app.
  '/p/': { target },
  // Notes that anyone with the link can read. Also pages of the server.
  '/s/': { target },
};

/** Vite answers only for hosts it knows. This adds the public address of a phone test. */
const allowedHosts = [new URL(process.env['APP_ORIGIN'] ?? 'http://localhost').hostname];

const offlineApp = VitePWA({
  strategies: 'injectManifest',
  srcDir: 'src/service-worker',
  filename: 'sw.ts',
  injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
  // The app registers it, because it also decides when a new version may start.
  injectRegister: false,
  manifest: {
    name: 'Folio',
    short_name: 'Folio',
    description: 'Notes, tasks and drawings that work offline.',
    id: '/',
    start_url: '/',
    display: 'standalone',
    background_color: '#eceeec',
    theme_color: '#eceeec',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
});

export default defineConfig({
  plugins: [react(), offlineApp],
  server: { port: Number(process.env['WEB_PORT'] ?? 8080), strictPort: true, proxy },
  preview: { port: 8080, strictPort: true, proxy, allowedHosts },
});
