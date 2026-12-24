import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// envDir '..' makes Vite read the shared .env at the repository root (VITE_* variables).
export default defineConfig({
  plugins: [react()],
  envDir: '..',
  server: { port: 5173, host: true }, // host: true lets a phone on the same Wi-Fi open the dev server
  test: { environment: 'jsdom', globals: true },
})
