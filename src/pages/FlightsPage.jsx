import { useState, useEffect, useMemo } from 'react'
import { collection, query, where, getDocs, doc, getDoc } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { normalizeLegs } from '../lib/travel'
import { toTrackableFlights, isFlightActiveNow } from '../lib/flightTracking'
import { formatWithTZ, wallClockToInstant } from '../lib/timezones'
import { AirplaneTakeoff, Suitcase, Broadcast, UsersThree } from '@phosphor-icons/react'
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


  let body
  if (loading) {
    body = (
      <div className="hx-fmState" role="status" aria-live="polite">
        <Broadcast className="hx-fmBig" weight="duotone" />
        <h2>Looking for your flights…</h2>
        <div className="hx-skel" style={{ height: 120, width: '100%', maxWidth: 440, marginTop: 18 }} />
      </div>
    )
  } else if (activeTrips.length === 0) {
    body = (
      <div className="hx-empty">
        <Suitcase className="hx-fmBig" weight="duotone" />
        <h2>No trips in progress</h2>
        <p>Live flight tracking shows up here while one of your trips is underway.</p>
      </div>
    )
  } else if (activeFlights.length === 0) {
    body = <NoActiveFlights flights={flights} now={now} />
  } else {
    body = <FlightMap flights={activeFlights} embedded />
  }

  return (
    <div className="hx-pageW">
      <h1 className="hx-pageTitle">Flights</h1>
      <p className="hx-sub">Flights on your trips show here while they are in the air.</p>
      {body}
    </div>
  )
}

// Shown when trips are in progress but nothing is in its flight window right now.
// Lists what's coming up so the tab still tells you something useful.
function NoActiveFlights({ flights, now }) {
  const upcoming = flights
    .map(f => {
      const dep = f.depart_at ? wallClockToInstant(f.depart_at, f.depart_tz) : null
      return { ...f, _dep: dep ? dep.getTime() : null }
    })
    .filter(f => f._dep && f._dep > now)
    .sort((a, b) => a._dep - b._dep)
    .slice(0, 6)

  return (
    <div className="hx-fmState">
      <AirplaneTakeoff className="hx-fmBig" weight="duotone" />
      <h2>No flights in the air right now</h2>
      <p>
        {upcoming.length
          ? 'Live tracking starts automatically around each departure.'
          : 'Nothing scheduled from here. Live tracking appears while a flight is on its way.'}
      </p>

      {upcoming.length > 0 && (
        <>
          <span className="hx-fmSoon">Coming up</span>
          <ul className="hx-fmList" style={{ marginTop: 12 }}>
            {upcoming.map((f, i) => (
              <li key={`${f.number}-${i}`} className="hx-card">
                <span className="hx-fmEm" aria-hidden="true">{f.tripEmoji || '✈️'}</span>
                <div>
                  <b className="hx-fmNum">{f.number}</b>
                  <span>{f.tripName}</span>
                  <span>
                    {formatWithTZ(f.depart_at, f.depart_tz, { year: false })}
                    {[f.from, f.to].filter(Boolean).length ? ` · ${[f.from, f.to].filter(Boolean).join(' → ')}` : ''}
                  </span>
                  {f.travelers.length > 0 && (
                    <span className="hx-fmWho"><UsersThree className="hx-ic hx-s" weight="bold" />{f.travelers.join(', ')}</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
