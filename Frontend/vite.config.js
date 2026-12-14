import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Proxy: saat dev, React (5173) teruskan /api & /events ke backend Go (8080).
// Jadi dari sisi browser semuanya same-origin -> tidak ada masalah CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8080',
      '/events': { target: 'http://localhost:8080', changeOrigin: true },
    },
  },
})
