import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { assignableRoles } from '../../auth/model'
import { AccessManager } from '../AccessManager'
import { PageTitle } from '../Page'
import { Units } from './Units'

export function Group({ title }: { title: string }) {
  // In the address, so the menu can open either one.
  const [params] = useSearchParams()
  const { session } = useAuth()
  // An assistant does not hand out accounts.
  const accounts = session.status === 'active' && assignableRoles(session).length > 0
  if (accounts && params.get('tab') === 'accounts') return <AccessManager />
  return (
    <>
      <PageTitle title={title} />
      <Units />
    </>
  )
}
