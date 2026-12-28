import { useEffect } from 'react'
import { useAuth } from '../contexts/useAuth'
import { onSnapshot, collection } from '../lib/store'
import { db } from '../lib/firebase'
import { loadSettings, hasAnySync, syncNow } from '../lib/googleSync'

// Hive's server keeps your calendar in step every ten minutes even with Wander
// closed. While it is open, any change to a trip, plan, flight or stay (yours
// or a trip-mate's, arriving by realtime) asks it to run a few seconds later.
const WATCHED = ['trips', 'itinerary_events', 'trip_legs', 'travel_details', 'trip_accommodations', 'trip_members']
const PAUSE_MS = 3000

export default function AutoSyncWatcher() {
  const { user } = useAuth()
  const userId = user?.id

  useEffect(() => {
    if (!userId) return
    let timer = null, alive = true, stops = []
    const run = () => { if (alive && hasAnySync()) syncNow().catch(() => { /* shown in Account > Calendar */ }) }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(run, PAUSE_MS) }
    loadSettings()
      .then(() => {
        if (!alive) return
        stops = WATCHED.map(name => onSnapshot(collection(db, name), schedule))
      })
      .catch(() => { /* no Hive sign-in yet: nothing to watch */ })
    return () => { alive = false; clearTimeout(timer); stops.forEach(f => f()) }
  }, [userId])

  return null
}
