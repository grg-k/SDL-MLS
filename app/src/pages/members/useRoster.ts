import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../auth/context'
import { loadMembers } from '../../data/members'
import { loadOrg } from '../../data/org'
import type { Member, Org } from '../../members/model'

/** The members, units and sub-units within the signed-in person's scope. */
export function useRoster() {
  const { session } = useAuth()
  const [data, setData] = useState<{ org: Org; members: Member[] } | null>(null)
  const [failed, setFailed] = useState(false)

  const reload = useCallback(async () => {
    if (session.status !== 'active') return
    try {
      const [org, members] = await Promise.all([loadOrg(session), loadMembers(session)])
      setData({ org, members })
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [session])
  useEffect(() => void reload(), [reload])

  return { session, data, failed, reload }
}
