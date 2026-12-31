// Runs a command with a JDK on PATH. Terminals opened before the JDK was
// installed do not see it yet, and the Firebase emulators need Java 21+.
import { execSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

const env = { ...process.env }
const root = 'C:\\Program Files\\Eclipse Adoptium'
if (process.platform === 'win32' && existsSync(root)) {
  const jdk = readdirSync(root).filter((d) => d.startsWith('jdk-21')).sort().pop()
  if (jdk) {
    const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
    env.JAVA_HOME = path.join(root, jdk)
    env[key] = path.join(root, jdk, 'bin') + path.delimiter + env[key]
  }
}
const command = process.argv
  .slice(2)
  .map((a) => (a.includes(' ') ? `"${a}"` : a))
  .join(' ')
try {
  execSync(command, { stdio: 'inherit', env })
} catch (error) {
  process.exit(error.status ?? 1)
}
