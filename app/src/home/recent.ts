// What this person opened last, kept on this device only.
export interface Recent {
  id: string
  title: string
  tab: string
}

const key = (uid: string) => `mls.recent.${uid}`

export function recent(uid: string): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(key(uid)) ?? '[]')
    return Array.isArray(list) ? list.filter((x) => typeof x?.id === 'string' && typeof x.title === 'string') : []
  } catch {
    return []
  }
}

export function remember(uid: string, entry: Recent) {
  try {
    localStorage.setItem(key(uid), JSON.stringify([entry, ...recent(uid).filter((x) => x.id !== entry.id)].slice(0, 3)))
  } catch {
    // Storage is full or blocked: nothing depends on this.
  }
}
