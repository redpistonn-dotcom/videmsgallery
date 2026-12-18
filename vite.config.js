import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// `vite dev` proxies the API so the browser only ever talks to its own origin (no CORS, no API URL in the bundle).
// Production: serve the API under the same origin at /api (reverse proxy) or set VITE_API_URL at build time.
const API = process.env.VITE_DEV_API || 'http://localhost:4000'

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: API, changeOrigin: false }, '/uploads': { target: API, changeOrigin: false } } },
  preview: { proxy: { '/api': { target: API }, '/uploads': { target: API } } },
  test: { environment: 'jsdom', include: ['src/**/*.test.{js,jsx}'], restoreMocks: true },
})
