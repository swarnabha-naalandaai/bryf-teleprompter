import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: true },
  // Emit a real beta entry so static hosts can serve /beta/ without SPA rewrites.
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        beta: 'beta/index.html',
      },
    },
  },
})
