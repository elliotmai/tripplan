import { useState, useEffect, useReducer } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, query, where, getDocs, doc, getDoc } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { format, parseISO, differenceInDays } from 'date-fns'
import { Plus, Sparkles, MapPin, Calendar, ChevronRight, ChevronDown, Eye } from 'lucide-react'
import NewTripModal from '../components/NewTripModal'
import ChatSheet from '../components/ChatSheet'
import BottomNav from '../components/BottomNav'
import { autoSyncAllTrips } from '../lib/googleSync'

export default function TripsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const [showPast, setShowPast] = useState(false)

  const [reloadTripsVersion, reloadTrips] = useReducer(v => v + 1, 0)

  useEffect(() => {
    if (!user?.id) return
    ;(async () => {
      setLoading(true)
      const memSnap = await getDocs(
        query(collection(db, 'trip_members'), where('user_id', '==', user.id))
      )
      const tripIds = memSnap.docs.map(d => d.data().trip_id)

      // Fetch each trip doc (Firestore 'in' supports up to 30 items). No early
      // return when the list is empty: someone who only observes trips has no
      // memberships but still needs the observed query below to run.
      const chunks = []
      for (let i = 0; i < tripIds.length; i += 30) chunks.push(tripIds.slice(i, i + 30))
      const tripDocs = []
      for (const chunk of chunks) {
        const snaps = await Promise.all(chunk.map(id => getDoc(doc(db, 'trips', id))))
        snaps.forEach(s => s.exists() && tripDocs.push({ id: s.id, ...s.data() }))
      }

      // Trips this user observes (BCC viewer) — listed alongside their own trips,
      // flagged so the card can show an "Observer" pill.
      const obsSnap = await getDocs(
        query(collection(db, 'trip_observers'), where('user_id', '==', user.id))
      )
      const obsIds = [...new Set(obsSnap.docs.map(d => d.data().trip_id))]
        .filter(id => !tripIds.includes(id)) // don't double-list trips you're also on
      for (let i = 0; i < obsIds.length; i += 30) {
        const snaps = await Promise.all(obsIds.slice(i, i + 30).map(id => getDoc(doc(db, 'trips', id))))
        snaps.forEach(s => s.exists() && tripDocs.push({ id: s.id, ...s.data(), observing: true }))
      }

      setTrips(tripDocs)
      setLoading(false)
      // With automatic calendar sync on, every trip lands on the calendar without tapping each one.
      autoSyncAllTrips({ trips: tripDocs, userId: user.id }).catch(() => { })
    })()
  }, [user?.id, reloadTripsVersion])


  const today = new Date().toISOString().slice(0, 10)
  const upcoming = trips
    .filter(t => !t.end_date || t.end_date >= today)
    .sort((a, b) => {
      if (!a.start_date && !b.start_date) return 0
      if (!a.start_date) return 1
      if (!b.start_date) return -1
      return a.start_date.localeCompare(b.start_date)
    })
  const past = trips
    .filter(t => t.end_date && t.end_date < today)
    .sort((a, b) => (b.end_date || '').localeCompare(a.end_date || ''))

  return (
    <div className="min-h-screen pb-safe" style={{ background: '#0a0908' }}>
      <div className="px-6 pt-header pb-6" style={{ background: 'linear-gradient(180deg, #12100e 0%, transparent 100%)' }}>
        <div className="flex items-end justify-between mb-1">
          <div>
            <p className="text-xs tracking-[0.2em] uppercase mb-1" style={{ color: '#5a5248' }}>
              Hello, {user.user_metadata?.full_name?.split(' ')[0] || 'traveler'}
            </p>
            <h1 className="font-display text-4xl font-light" style={{ color: '#f2ede6', fontStyle: 'italic' }}>Your Trips</h1>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowChat(true)}
              className="h-11 px-4 rounded-2xl flex items-center gap-1.5 text-sm transition-all active:scale-95"
              style={{ background: 'rgba(108,195,201,0.12)', border: '1px solid rgba(108,195,201,0.3)', color: '#6cc3c9' }}>
              <Sparkles size={15} />Ask
            </button>
            <button onClick={() => setShowNew(true)} aria-label="New trip"
              className="w-11 h-11 rounded-2xl flex items-center justify-center transition-all active:scale-95"
              style={{ background: 'linear-gradient(135deg, #6cc3c9 0%, #3fa3ad 100%)' }}>
              <Plus size={20} color="#0a0908" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>

      <div className="px-6 space-y-8">
        {loading ? (
          <div className="space-y-4 pt-2">
            {[1, 2, 3].map(i => <div key={i} className="h-32 rounded-2xl shimmer" style={{ background: '#1c1916' }} />)}
          </div>
        ) : trips.length === 0 ? (
          <div className="text-center py-20 fade-in">
            <div className="text-6xl mb-4">✈️</div>
            <p className="font-display text-2xl font-light mb-2" style={{ color: '#f2ede6' }}>No trips yet</p>
            <p className="text-sm mb-6" style={{ color: '#5a5248' }}>Plan your first adventure together</p>
            <button onClick={() => setShowNew(true)}
              className="px-6 py-3 rounded-xl text-sm font-medium"
              style={{ background: 'linear-gradient(135deg, #6cc3c9 0%, #3fa3ad 100%)', color: '#0a0908' }}>
              Create a Trip
            </button>
          </div>
        ) : (
          <>
            {upcoming.length > 0 && (
              <section className="fade-in">
                <h2 className="text-xs tracking-[0.2em] uppercase mb-4" style={{ color: '#5a5248' }}>Upcoming</h2>
                <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
                  {upcoming.map(trip => <TripCard key={trip.id} trip={trip} onClick={() => navigate(`/trips/${trip.id}`)} />)}
                </div>
              </section>
            )}
            {past.length > 0 && (
              <section className="fade-in">
                <button onClick={() => setShowPast(s => !s)}
                  className="w-full flex items-center justify-between mb-4" aria-expanded={showPast}>
                  <h2 className="text-xs tracking-[0.2em] uppercase" style={{ color: '#5a5248' }}>
                    Past <span style={{ color: '#3d3830' }}>· {past.length}</span>
                  </h2>
                  <ChevronDown size={14} style={{
                    color: '#5a5248',
                    transform: showPast ? 'rotate(180deg)' : 'none',
                    transition: 'transform 0.2s',
                  }} />
                </button>
                {showPast && (
                  <div className="space-y-3 slide-up lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
                    {past.map(trip => <TripCard key={trip.id} trip={trip} onClick={() => navigate(`/trips/${trip.id}`)} past />)}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>

      <BottomNav active="trips" />
      {showNew && <NewTripModal onClose={() => setShowNew(false)} onCreated={reloadTrips} />}
      {showChat && <ChatSheet onClose={() => setShowChat(false)} onChanged={reloadTrips} />}
    </div>
  )
}

function TripCard({ trip, onClick, past }) {
  const days = trip.start_date && trip.end_date
    ? differenceInDays(parseISO(trip.end_date), parseISO(trip.start_date)) + 1 : null
  return (
    <button onClick={onClick}
      className="w-full text-left rounded-2xl p-5 glass transition-all active:scale-98 flex items-center gap-4"
      style={{ opacity: past ? 0.65 : 1 }}>
      <div className="w-14 h-14 rounded-xl flex items-center justify-center flex-shrink-0 text-3xl"
        style={{ background: 'rgba(108,195,201,0.1)' }}>
        {trip.cover_emoji || '✈️'}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <p className="font-display text-xl font-light truncate" style={{ color: '#f2ede6' }}>{trip.name}</p>
          {trip.observing && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] flex-shrink-0"
              style={{ background: 'rgba(122,154,181,0.12)', color: '#7a9ab5', border: '1px solid rgba(122,154,181,0.25)' }}>
              <Eye size={9} />Observer
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 mt-0.5" style={{ color: '#5a5248' }}>
          <MapPin size={11} /><span className="text-xs truncate">{trip.destination}</span>
        </div>
        <div className="flex items-center gap-3 mt-2">
          {trip.start_date && (
            <span className="text-xs flex items-center gap-1" style={{ color: '#5a5248' }}>
              <Calendar size={10} />
              {format(parseISO(trip.start_date), 'MMM d')}
              {trip.end_date && ` – ${format(parseISO(trip.end_date), 'MMM d')}`}
            </span>
          )}
          {days && <span className="text-xs" style={{ color: '#5a5248' }}>{days}d</span>}
        </div>
      </div>
      <ChevronRight size={16} style={{ color: '#3d3830', flexShrink: 0 }} />
    </button>
  )
}