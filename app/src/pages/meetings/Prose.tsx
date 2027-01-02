/**
 * Text as a game is usually explained: paragraphs, and lists whose lines start with a dash,
 * a dot or a number. A line ending in a colon reads as a heading.
 */
export function Prose({ text }: { text: string }) {
  const bullet = /^\s*[-•*]\s+/
  const numbered = /^\s*\d+[.)]\s+/
  const blocks: { kind: 'p' | 'ul' | 'ol' | 'h'; lines: string[] }[] = []
  let gap = true
  for (const line of text.split('\n')) {
    if (!line.trim()) {
      gap = true
      continue
    }
    const kind = bullet.test(line) ? 'ul' : numbered.test(line) ? 'ol' : line.trim().endsWith(':') ? 'h' : 'p'
    const words = line.replace(kind === 'ul' ? bullet : kind === 'ol' ? numbered : /^\s+/, '')
    const last = blocks.at(-1)
    if (!gap && last && last.kind === kind && kind !== 'h') last.lines.push(words)
    else blocks.push({ kind, lines: [words] })
    gap = false
  }
  return (
    <div className="max-w-prose space-y-2 leading-relaxed break-words">
      {blocks.map((b, i) => {
        if (b.kind === 'h') return <h4 key={i} className="pt-1 font-bold">{b.lines[0]}</h4>
        if (b.kind === 'p') return <p key={i} className="whitespace-pre-line">{b.lines.join('\n')}</p>
        const List = b.kind
        return (
          <List key={i} className={`space-y-1 pl-5 ${b.kind === 'ul' ? 'list-disc' : 'list-decimal'} marker:text-primary`}>
            {b.lines.map((l, n) => (
              <li key={n}>{l}</li>
            ))}
          </List>
        )
      })}
    </div>
  )
}
