import { PageTitle } from './Page'

/** A section of the menu that is not built yet: its name and what will be there. */
export function Soon({ title, body }: { title: string; body: string }) {
  return (
    <>
      <PageTitle title={title} />
      <p className="max-w-prose text-muted">{body}</p>
    </>
  )
}
