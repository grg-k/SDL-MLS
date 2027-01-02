import type { Game } from '../../data/meetingFile'

/** One entry per line, comma or semicolon, as a game's material is written. */
export const entries = (text: string) => text.split(/[\n,;]+/).map((e) => e.replace(/^[\s\-•*]+/, '').trim()).filter(Boolean)

/** What the games need, one entry per line or comma: "2 cordes", "- ballon". */
export const gameMaterial = (games: Game[]) =>
  games.flatMap((g) =>
    entries(g.material).flatMap((text) => {
      const [, count, what = ''] = /^(\d+\s*[x×]?\s+)?(.*)$/.exec(text) ?? []
      return what ? [{ what, quantity: parseInt(count ?? '1', 10), game: g.title }] : []
    }),
  )
