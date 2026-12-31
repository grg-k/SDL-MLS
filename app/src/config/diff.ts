/** Lists the settings that differ between two configurations, as readable paths. */
export function diff(before: unknown, after: unknown, path = ''): { path: string; before: string; after: string }[] {
  const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  if (isMap(before) || isMap(after)) {
    const a = isMap(before) ? before : {}
    const b = isMap(after) ? after : {}
    return [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .sort()
      .flatMap((key) => diff(a[key], b[key], path ? `${path} › ${key}` : key))
  }
  const show = (v: unknown) => (v === undefined ? '—' : Array.isArray(v) ? v.join(', ') || '—' : String(v))
  return show(before) === show(after) ? [] : [{ path, before: show(before), after: show(after) }]
}
