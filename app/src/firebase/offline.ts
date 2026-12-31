// Off unless a leader turns it on for their own device: it leaves group data there.
const KEY = 'mls.offline'

export function offlineEnabled() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Keeps the pages themselves too, or nothing would open without signal. */
export async function registerShell() {
  if (!('serviceWorker' in navigator)) return
  if (offlineEnabled() && !import.meta.env.DEV) await navigator.serviceWorker.register('/sw.js').catch(() => {})
  else {
    const all = await navigator.serviceWorker.getRegistrations()
    await Promise.all(all.map((r) => r.unregister()))
    if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)))
  }
}

/** The page reloads, because the database is set up once when it starts. */
export function setOffline(on: boolean) {
  if (on) localStorage.setItem(KEY, '1')
  else localStorage.removeItem(KEY)
  window.location.reload()
}
