import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // For trying the local app from a phone: the emulators are reached through the dev server.
  server: {
    proxy: {
      '/identitytoolkit.googleapis.com': 'http://127.0.0.1:9099',
      '/securetoken.googleapis.com': 'http://127.0.0.1:9099',
      '/google.firestore.v1.Firestore': 'http://127.0.0.1:8080',
      '/v1/projects': 'http://127.0.0.1:8080',
    },
  },
  build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'firebase', test: /node_modules[\\/](@firebase|firebase)[\\/]/ }] } } } },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.{ts,tsx}'], environment: 'jsdom' } },
      { extends: true, test: { name: 'rules', include: ['tests/rules/**/*.test.ts'], environment: 'node', fileParallelism: false, hookTimeout: 60000, testTimeout: 30000 } },
    ],
  },
})
