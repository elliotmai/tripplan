import { useState, useEffect, useReducer, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, query, where, getDocs, doc, getDoc } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { Plus, Sparkle, Eye, CaretRight, WarningCircle, ArrowsClockwise } from '@phosphor-icons/react'
import NewTripModal from '../components/NewTripModal'
import ChatSheet from '../components/ChatSheet'
import ItemIcon from '../components/plan/ItemIcon'
import { autoSyncAllTrips } from '../lib/googleSync'
import { loadTripSummary } from '../lib/tripSummary'
import { isoDay, dayDiff, dateRange, whenWords, tripDays } from '../lib/plan'
import { isHour12 } from '../lib/format'

export default function TripsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [trips, setTrips] = useState(null)       // null = loading
  const [error, setError] = useState(false)
  const [summaries, setSummaries] = useState({})
  const [showNew, setShowNew] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const [showPast, setShowPast] = useState(false)
  const scopesRef = useRef({})

  const [reloadTripsVersion, reloadTrips] = useReducer(v => v + 1, 0)

  useEffect(() => {
    if (!user?.id) return undefined
    let cancelled = false
    ;(async () => {
      setError(false)
      try {
        const memSnap = await getDocs(query(collection(db, 'trip_members'), where('user_id', '==', user.id)))
        const tripIds = memSnap.docs.map(d => d.data().trip_id)

        // Fetch each trip doc. No early return when the list is empty: someone who only
        // observes trips has no memberships but still needs the observed query below.
        const tripDocs = []
        for (let i = 0; i < tripIds.length; i += 30) {
          const snaps = await Promise.all(tripIds.slice(i, i + 30).map(id => getDoc(doc(db, 'trips', id))))
          snaps.forEach(s => s.exists() && tripDocs.push({ id: s.id, ...s.data() }))
        }

        // Trips this user observes, flagged so the card can show an "Observer" pill.
        const obsSnap = await getDocs(query(collection(db, 'trip_observers'), where('user_id', '==', user.id)))
        const scopes = {}
        obsSnap.docs.forEach(d => { const t = d.data().trip_id; (scopes[t] ||= []).push(d.data().scope) })
        scopesRef.current = scopes
        const obsIds = Object.keys(scopes).filter(id => !tripIds.includes(id))
        for (let i = 0; i < obsIds.length; i += 30) {
          const snaps = await Promise.all(obsIds.slice(i, i + 30).map(id => getDoc(doc(db, 'trips', id))))
          snaps.forEach(s => s.exists() && tripDocs.push({ id: s.id, ...s.data(), observing: true }))
        }
        if (cancelled) return
        setTrips(tripDocs)
        autoSyncAllTrips({ trips: tripDocs, userId: user.id }).catch(() => { })

        // Next-up and "to sort out" fill in after the list shows.
        const today = isoDay(new Date())
        tripDocs.filter(t => !t.end_date || t.end_date >= today).forEach(t => {
          loadTripSummary(t, user.id, t.observing ? scopesRef.current[t.id] : null)
            .then(s => !cancelled && setSummaries(prev => ({ ...prev, [t.id]: s })))
            .catch(() => !cancelled && setSummaries(prev => ({ ...prev, [t.id]: { failed: true } })))
        })
      } catch (e) {
        console.error('Loading trips failed', e)
        if (!cancelled) setError(true)
      }
    })()
    return () => { cancelled = true }
  }, [user?.id, reloadTripsVersion])

  const [now] = useState(() => Date.now())
  const today = isoDay(new Date(now))
  const list = trips || []
  const upcoming = list
    .filter(t => !t.end_date || t.end_date >= today)
    .sort((a, b) => (a.start_date ? (b.start_date ? a.start_date.localeCompare(b.start_date) : -1) : b.start_date ? 1 : 0))
  const past = list.filter(t => t.end_date && t.end_date < today).sort((a, b) => (b.end_date || '').localeCompare(a.end_date || ''))
  const first = (user?.full_name || user?.user_metadata?.full_name || '').split(' ')[0]

  const head = (
    <div className="hx-pageHead">
      <div className="hx-hero">
        <p className="hx-hello">Hello, {first || 'traveler'}</p>
        <h1 className="hx-pageTitle">Your trips</h1>
      </div>
      <div className="hx-hdActs">
        <button type="button" className="hx-btn hx-sec hx-sm" onClick={() => setShowChat(true)}><Sparkle className="hx-ic hx-s" weight="bold" />Ask</button>
        <button type="button" className="hx-btn hx-pri hx-sm hx-icon" onClick={() => setShowNew(true)} aria-label="New trip">
          <Plus className="hx-ic" weight="bold" /><span className="hx-deskOnly">New trip</span>
        </button>
      </div>
    </div>
  )

  let body
  if (error) {
    body = (
      <div className="hx-empty">
        <h2>We couldn't load your trips</h2>
        <p>Your trips are safe. Check your connection and try again.</p>
        <button type="button" className="hx-btn hx-pri" onClick={() => { setTrips(null); reloadTrips() }}><ArrowsClockwise className="hx-ic" weight="bold" />Try again</button>
      </div>
    )
  } else if (trips === null) {
    body = [1, 2, 3].map(i => <div key={i} className="hx-skel" style={{ height: 190, marginTop: 16 }} />)
  } else if (!list.length) {
    body = (
      <div className="hx-empty">
        <h2>No trips yet</h2>
        <p>Plan your first adventure together.</p>
        <button type="button" className="hx-btn hx-pri" onClick={() => setShowNew(true)}><Plus className="hx-ic" weight="bold" />Create a trip</button>
      </div>
    )
  } else {
    body = (
      <>
        {upcoming.length > 0 && (
          <>
            <div className="hx-sectionH"><h2>Upcoming</h2></div>
            {upcoming.map(t => <TripCard key={t.id} trip={t} summary={summaries[t.id]} today={today} now={now} user={user} onOpen={() => navigate(`/trips/${t.id}`)} />)}
          </>
        )}
        {past.length > 0 && (
          <>
            <button type="button" className="hx-pastToggle" aria-expanded={showPast} onClick={() => setShowPast(s => !s)}>
              <CaretRight className="hx-ic" weight="bold" />Past trips · {past.length}
            </button>
            {showPast && past.map(t => (
              <button type="button" key={t.id} className="hx-pastRow" onClick={() => navigate(`/trips/${t.id}`)}>
                <span><b>{t.cover_emoji || '✈️'} {t.name}</b><br /><span className="hx-tiny">{t.destination} · {dateRange(t)}</span></span>
                <CaretRight className="hx-ic hx-s" weight="bold" />
              </button>
            ))}
          </>
        )}
      </>
    )
  }

  return (
    <div className="hx-homeWrap">
      {head}
      {body}
      {showNew && <NewTripModal onClose={() => setShowNew(false)} onCreated={reloadTrips} />}
      {showChat && <ChatSheet onClose={() => setShowChat(false)} onChanged={reloadTrips} />}
    </div>
  )
}

function TripCard({ trip, summary, today, now, user, onOpen }) {
  const days = tripDays(trip)
  const cur = trip.start_date && today >= trip.start_date && today <= (trip.end_date || trip.start_date)
  const dayN = cur ? dayDiff(today, trip.start_date) + 1 : 0
  const hour12 = isHour12(user?.time_format)
  const n = summary?.next
  let nextLine
  if (!trip.start_date) nextLine = <div className="hx-nxt"><div><b>Add dates to start planning</b><span>Open the trip to pick them</span></div></div>
  else if (!summary) nextLine = <div className="hx-nxt"><div className="hx-skel" style={{ height: 44, width: '70%' }} /></div>
  else if (summary.failed) nextLine = null
  else if (n) {
    nextLine = (
      <div className="hx-nxt">
        <span className="hx-ico"><ItemIcon item={n} /></span>
        <div><b>Next: {n.title}</b><span>{whenWords(n, { today, now, hour12 })}</span></div>
      </div>
    )
  } else {
    nextLine = <div className="hx-nxt"><div><b>Nothing planned yet</b><span>{trip.observing ? 'Nothing visible to you yet' : 'Add the first thing'}</span></div></div>
  }
  return (
    <button type="button" className={`hx-tripCard ${cur ? 'hx-now' : ''}`} onClick={onOpen}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <span className="hx-cover" style={{ width: 42, height: 42, fontSize: 22 }}>{trip.cover_emoji || '✈️'}</span>
        <div style={{ minWidth: 0 }}>
          <h2>{trip.name}</h2>
          {trip.observing && <span className="hx-chip hx-line" style={{ minHeight: 24, fontSize: 'var(--t-xs)', marginTop: 4 }}><Eye className="hx-ic hx-s" weight="bold" />Observer</span>}
        </div>
      </div>
      <p className="hx-dates">{trip.destination} · {dateRange(trip)}{days.length > 1 ? ` · ${days.length}d` : ''}{cur ? ` · day ${dayN} of ${days.length}` : ''}</p>
      {nextLine}
      {summary?.sortCount > 0 && <p className="hx-sortNote"><WarningCircle className="hx-ic hx-s" weight="bold" />{summary.sortCount} {summary.sortCount === 1 ? 'thing' : 'things'} to sort out</p>}
    </button>
  )
}
