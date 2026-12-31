// What the top bar and the homepage both need, read once for the whole visit.
import { doc, getDoc } from 'firebase/firestore'
import { useLocation } from 'react-router-dom'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { today } from '../attendance/model'
import { isManager } from '../auth/model'
import { inOrder, isCurrent, watchAnnouncements, type Announcement } from '../data/announcements'
import { loadOrg } from '../data/org'
import { db } from '../firebase/app'
import type { Org } from '../members/model'
import { useCalendarData, type CalendarData } from '../pages/calendar/useCalendar'
import type { Active } from '../pages/events/shared'
import { useTodo, type Todo } from '../pages/home/useTodo'

export interface Overview {
  session: Active
  data: CalendarData
  announcements: Announcement[]
  todo: Todo[]
  org: Org
  /** The units this person works with: all of them for the Chef de Groupe. */
  myUnits: Org['units']
  name: string
}

const Context = createContext<Overview | null>(null)
export const useOverview = () => useContext(Context)

export function OverviewProvider({ session, children }: { session: Active; children: ReactNode }) {
  const now = today()
  // Coming back to the homepage reads again what is not followed live.
  const home = useLocation().pathname === '/dashboard'
  const [stamp, setStamp] = useState(0)
  const [wasHome, setWasHome] = useState(home)
  if (home !== wasHome) {
    setWasHome(home)
    if (home) setStamp(stamp + 1)
  }
  const data = useCalendarData(session, stamp)
  const [all, setAll] = useState<Announcement[]>([])
  const [org, setOrg] = useState<Org>({ units: [], subUnits: [] })
  const [name, setName] = useState('')

  useEffect(() => watchAnnouncements(session, setAll, () => {}), [session])
  useEffect(() => {
    void loadOrg(session).then(setOrg, () => {})
    void getDoc(doc(db, 'users', session.identity.uid)).then((d) => setName((d.data()?.displayName as string) ?? ''), () => {})
  }, [session, stamp])

  // Nobody needs their own news told back to them.
  const announcements = inOrder(all.filter((a) => isCurrent(a, now) && a.authorUid !== session.identity.uid))
  const todo = useTodo(session, { activities: data.activities, events: data.events, loans: data.loans, announcements }, stamp)
  const units = org.units.filter((u) => u.active)
  const myUnits = isManager(session) ? units : units.filter((u) => session.access!.unitIds.includes(u.id))

  return <Context value={{ session, data, announcements, todo, org, myUnits, name }}>{children}</Context>
}
