import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// One origin for the app and the API, as in production, so the session cookie just works.
const proxy = {
  '/api': { target: process.env['API_ADDRESS'] ?? 'http://127.0.0.1:3000', ws: true },
};

export default defineConfig({
  plugins: [react()],
  server: { port: 8080, strictPort: true, proxy },
  preview: { port: 8080, strictPort: true, proxy },
});
