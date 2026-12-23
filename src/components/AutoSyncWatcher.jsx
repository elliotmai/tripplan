import { useEffect } from 'react'
import { useAuth } from '../contexts/useAuth'
import { onSnapshot, collection } from '../lib/store'
import { db } from '../lib/firebase'
import { getAutoSync, hasAnyLink, autoSyncAllTrips, loadMyTrips } from '../lib/googleSync'

// Keeps the calendar live while Wander is open: any change to a trip, plan,
// flight or stay (yours or a trip-mate's, arriving by realtime) re-syncs after
// a short pause. Unchanged trips are skipped inside the sync, so this is cheap.
const WATCHED = ['trips', 'itinerary_events', 'trip_legs', 'travel_details', 'trip_accommodations', 'trip_members']
const PAUSE_MS = 3000

export default function AutoSyncWatcher() {
  const { user } = useAuth()
  const userId = user?.id

  useEffect(() => {
    if (!userId) return
    let timer = null, running = false, again = false, alive = true
    const run = async () => {
      if (!getAutoSync() && !hasAnyLink()) return
      if (running) { again = true; return }
      running = true
      try { await autoSyncAllTrips({ trips: await loadMyTrips(userId), userId, force: true }) } catch { /* retried on the next change */ }
      running = false
      if (again && alive) { again = false; schedule() }
    }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(run, PAUSE_MS) }
    const stops = WATCHED.map(name => onSnapshot(collection(db, name), schedule))
    const every = setInterval(schedule, 15 * 60 * 1000)
    return () => { alive = false; clearTimeout(timer); clearInterval(every); stops.forEach(f => f()) }
  }, [userId])

  return null
}
