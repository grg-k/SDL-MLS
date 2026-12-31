import { Fragment, type ReactNode } from 'react'
import type { Section } from './sections'

/** A list under coloured headings. A section without a title is shown bare. A collapsible one starts open. */
export function Sections<T>({ list, collapsible, children }: { list: Section<T>[]; collapsible?: boolean; children: (items: T[]) => ReactNode }) {
  return list.map((s) =>
    s.title && collapsible ? (
      <details key={s.key} open className={`fold mt-4 tone-${s.tone}`}>
        <summary className="branch-head">
          <span>{s.title}</span>
          <span className="ml-auto tabular-nums">{s.items.length}</span>
        </summary>
        {children(s.items)}
      </details>
    ) : s.title ? (
      <section key={s.key} className={`mt-4 first:mt-2 tone-${s.tone}`}>
        <h3 className="branch-head">
          <span>{s.title}</span>
          <span className="tabular-nums">{s.items.length}</span>
        </h3>
        {children(s.items)}
      </section>
    ) : (
      <Fragment key={s.key}>{children(s.items)}</Fragment>
    ),
  )
}
