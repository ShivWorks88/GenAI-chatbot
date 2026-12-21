import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development, forward /api/* to the Python backend.
const api = { '/api': 'http://127.0.0.1:8000' }

export default defineConfig({
  plugins: [react()],
  server: { proxy: api },
  preview: { proxy: api },
})
