import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { documentBackendPlugin } from './src/backend/vitePluginDocumentBackend.js'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), documentBackendPlugin()],
  server: {
    proxy: {
      '/ollama': {
        target: 'http://127.0.0.1:11434',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ollama/, ''),
      },
    },
  },
})
