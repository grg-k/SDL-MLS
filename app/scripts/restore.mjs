// Puts a backup file back into the database. See docs/BACKUP.md.
//   npm run restore -- file.json                      into the local emulator
//   npm run restore -- file.json --project ID --yes   into a real project (FIRESTORE_TOKEN set)
import { readFileSync } from 'node:fs'
import { parseBackup, restore, summarize } from '../src/backup/format.ts'

const args = process.argv.slice(2)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--project')
const project = option('--project')

try {
  if (!file) throw new Error('usage: npm run restore -- <file.json> [--project <id> --yes] [--merge]')
  const backup = parseBackup(readFileSync(file, 'utf8'))
  console.log(`Backup of ${backup.exportedAt}:`)
  for (const [name, count] of summarize(backup.documents)) console.log(`  ${String(count).padStart(6)}  ${name}`)

  let target = { host: `http://${process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'}`, project: 'demo-mls', token: 'owner' }
  if (project) {
    const token = process.env.FIRESTORE_TOKEN
    if (!token) throw new Error('set FIRESTORE_TOKEN to an access token of a project administrator')
    if (!args.includes('--yes')) throw new Error(`this writes into the real project "${project}": add --yes to confirm`)
    target = { host: 'https://firestore.googleapis.com', project, token }
  }
  console.log(`\nWritten: ${await restore(backup.documents, target, args.includes('--merge'))} documents into ${target.project}.`)
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
