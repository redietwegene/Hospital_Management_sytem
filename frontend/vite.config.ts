import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Same-origin API in development, like Nginx in production, so the refresh cookie just works.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})
