import { Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { assignableRoles, isManager } from '../../auth/model'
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
  // A unit's chiefs find their patrouilles on the members screen.
  if (session.status === 'active' && !isManager(session)) return <Navigate to="/members" replace />
  return (
    <>
      <PageTitle title={title} />
      <Units />
    </>
  )
}
