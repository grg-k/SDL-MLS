// Runs inside the emulators: seed fictional data, then serve the app.
import { execSync } from 'node:child_process'

execSync('node scripts/seed.mjs', { stdio: 'inherit' })
console.log('\n  App: http://localhost:5173   Emulator console: http://localhost:4000\n  Ctrl+C stops everything; data is reset on the next start.\n')
execSync('npx vite --port 5173 --strictPort', { stdio: 'inherit' })
