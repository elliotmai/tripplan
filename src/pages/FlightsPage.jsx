import { useState, useEffect, useMemo } from 'react'
import { collection, query, where, getDocs, doc, getDoc } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { normalizeLegs } from '../lib/travel'
import { toTrackableFlights, isFlightActiveNow } from '../lib/flightTracking'
import { formatWithTZ, wallClockToInstant } from '../lib/timezones'
import FlightMap from '../components/FlightMap'

function chunk(arr, n) {
  const out = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

// A trip is "currently happening" when today falls within its date window.
// Both bounds are required — without dates we can't place it on the calendar.
function isHappening(trip, today) {
  if (!trip.start_date || !trip.end_date) return false
  return trip.start_date <= today && today <= trip.end_date
}

// Query a collection for many trip_ids using batched `in` filters (max 30 each).
async function byTripIds(coll, tripIds) {
  const results = []
  for (const c of chunk(tripIds, 30)) {
    const snap = await getDocs(query(collection(db, coll), where('trip_id', 'in', c)))
    snap.docs.forEach(d => results.push({ id: d.id, ...d.data() }))
  }
  return results
}

export default function FlightsPage() {
  const { user } = useAuth()
  const [flights, setFlights] = useState([])       // all trackable flights in in-progress trips
  const [activeTrips, setActiveTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!user?.id) return
    ;(async () => {
      setLoading(true)

      // 1. Trips the user belongs to.
      const memSnap = await getDocs(query(collection(db, 'trip_members'), where('user_id', '==', user.id)))
      const allTripIds = [...new Set(memSnap.docs.map(d => d.data().trip_id))]
      if (!allTripIds.length) { setActiveTrips([]); setFlights([]); setLoading(false); return }

      // 2. Trip docs → keep only the ones happening right now.
      const today = new Date().toISOString().slice(0, 10)
      const tripDocs = (await Promise.all(allTripIds.map(id => getDoc(doc(db, 'trips', id)))))
        .filter(s => s.exists()).map(s => ({ id: s.id, ...s.data() }))
        .filter(t => isHappening(t, today))
      setActiveTrips(tripDocs)
      const tripIds = tripDocs.map(t => t.id)
      if (!tripIds.length) { setFlights([]); setLoading(false); return }

      // 3. Legs / legacy details / members for just those trips.
      const [sharedLegs, legacyDetails, allMembers] = await Promise.all([
        byTripIds('trip_legs', tripIds),
        byTripIds('travel_details', tripIds),
        byTripIds('trip_members', tripIds),
      ])

      // 4. Resolve member profiles (names) once, for the whole set.
      const memberIds = [...new Set(allMembers.map(m => m.user_id))]
      const profileSnaps = await Promise.all(memberIds.map(id => getDoc(doc(db, 'profiles', id))))
      const nameById = {}
      profileSnaps.forEach(s => { nameById[s.id] = s.exists() ? (s.data().full_name || 'Unknown') : 'Unknown' })

      // 5. Per trip: normalize legs (attaches traveler names) → enriched flights.
      const tripById = Object.fromEntries(tripDocs.map(t => [t.id, t]))
      const out = []
      for (const tid of tripIds) {
        const trip = tripById[tid]
        if (!trip) continue
        const members = allMembers
          .filter(m => m.trip_id === tid)
          .map(m => ({ id: m.user_id, full_name: nameById[m.user_id] || 'Unknown' }))
        const legs = normalizeLegs({
          legacyDetails: legacyDetails.filter(d => d.trip_id === tid),
          sharedLegs: sharedLegs.filter(l => l.trip_id === tid),
          members,
        })
        out.push(...toTrackableFlights(legs, {
          tripId: tid, tripName: trip.name, tripEmoji: trip.cover_emoji,
        }))
      }

      setFlights(out)
      setLoading(false)
    })()
  }, [user?.id])

  // Re-evaluate the "active right now" window every minute so flights appear as
  // they take off and drop off after landing — without re-querying Firestore.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])

  // Only these get polled — flights whose scheduled window includes now.
  const activeFlights = useMemo(
    () => flights.filter(f => isFlightActiveNow(f, now)),
    [flights, now]
  )


  // Flights on trips that are underway but not in the air yet, soonest first.
  const upcoming = useMemo(() => {
    const air = new Set(activeFlights.map(f => f.number))
    return flights
      .map(f => {
        const dep = f.depart_at ? wallClockToInstant(f.depart_at, f.depart_tz) : null
        return { ...f, _dep: dep ? dep.getTime() : null }
      })
      .filter(f => f._dep && f._dep > now && !air.has(f.number))
      .sort((a, b) => a._dep - b._dep)
      .slice(0, 8)
      .map(f => ({ ...f, when: formatWithTZ(f.depart_at, f.depart_tz, { year: false }) }))
  }, [flights, activeFlights, now])

  // The map fills the whole space between Wander's top bar and its tab bar.
  const [box, setBox] = useState({ top: 0, bottom: 0 })
  useEffect(() => {
    const measure = () => {
      const top = document.querySelector('.hx-top')?.getBoundingClientRect().bottom || 0
      const tab = document.querySelector('.hx-tabbar')
      const tabTop = tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect().top : window.innerHeight
      setBox({ top: Math.round(top), bottom: Math.max(0, Math.round(window.innerHeight - tabTop)) })
    }
    measure()
    window.addEventListener('resize', measure)
    document.documentElement.classList.add('hx-noscroll')
    return () => { window.removeEventListener('resize', measure); document.documentElement.classList.remove('hx-noscroll') }
  }, [])

  let emptyCopy
  if (loading) emptyCopy = { title: 'Looking for your flights…', body: 'Checking your trips.' }
  else if (activeTrips.length === 0) emptyCopy = { title: 'No trips in progress', body: 'Live flight tracking shows up here while one of your trips is underway.' }
  else emptyCopy = { title: 'No flights in the air right now', body: 'Nothing scheduled from here. Live tracking appears while a flight is on its way.' }

  return (
    <div className="hx-fmPage" style={{ top: box.top, bottom: box.bottom }}>
      <FlightMap key={activeFlights.map(f => f.number).join(',')} flights={activeFlights} upcoming={upcoming} emptyCopy={emptyCopy} full />
    </div>
  )
}
