import { initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { clearIndexedDbPersistence, connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, terminate } from 'firebase/firestore'
import { offlineEnabled, registerShell } from './offline'

const env = import.meta.env

/** Without a real project configured, the app talks to the local emulators only. */
export const usingEmulators = !env.VITE_FIREBASE_PROJECT_ID

/** A production build with no project has nothing to talk to. */
export const isConfigured = !usingEmulators || env.DEV

const app = initializeApp(
  usingEmulators
    ? { projectId: 'demo-mls', apiKey: 'demo-key', authDomain: 'demo-mls.firebaseapp.com' }
    : {
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
        appId: env.VITE_FIREBASE_APP_ID,
      },
)

// Refuses calls that do not come from this site, once a key is set (docs/RELEASE.md).
if (!usingEmulators && env.VITE_APPCHECK_SITE_KEY) {
  initializeAppCheck(app, { provider: new ReCaptchaV3Provider(env.VITE_APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true })
}

// Firestore keeps its cache in memory only (the default), so nothing private is left on a
// shared device, unless the leader turned offline use on for this one.
export const auth = getAuth(app)
export const db = initializeFirestore(app, offlineEnabled() ? { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) } : {})
void registerShell()

/** Removes what offline use stored. The page must be reloaded afterwards. */
export async function forgetDevice() {
  await terminate(db)
  await clearIndexedDbPersistence(db).catch(() => {})
}

if (usingEmulators && import.meta.env.DEV) {
  const { hostname, port, origin } = window.location
  // Opened from another device (a phone on the same Wi-Fi): the emulators only listen on this
  // computer, so the calls go through the dev server (vite.config.ts).
  const away = !['localhost', '127.0.0.1', ''].includes(hostname)
  connectAuthEmulator(auth, away ? origin : 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, away ? hostname : '127.0.0.1', away ? Number(port) : 8080)
}
