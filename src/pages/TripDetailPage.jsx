import { useState, useEffect, useMemo, useReducer, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { doc, getDoc, collection, query, where, getDocs } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { ensureTripFriendships } from '../lib/friends'
import { filterTravel, canSeeEvent } from '../lib/observerScope'
import { pruneTravel } from '../lib/pruneTravel'
import { format, parseISO, eachDayOfInterval } from 'date-fns'
import { ArrowLeft, Pencil, MapPin, Calendar, Users, CalendarDays, Eye, Sparkles } from 'lucide-react'
import ItineraryTab from '../components/ItineraryTab'
import TravelersTab from '../components/TravelersTab'
import IdeasTab from '../components/IdeasTab'
import HistoryTab from '../components/HistoryTab'
import PhotosTab from '../components/PhotosTab'
import DatesTab from '../components/DatesTab'
import EditTripSheet from '../components/EditTripSheet'
import CalendarSubscribeSheet from '../components/CalendarSubscribeSheet'
import ChatSheet from '../components/ChatSheet'
import { resyncIfLinked } from '../lib/googleSync'
import { normalizeLegs, normalizeAccommodations } from '../lib/travel'

const TABS = [
  { id: 'itinerary', label: 'Itinerary' },
  { id: 'dates', label: 'Dates' },
  { id: 'travelers', label: 'Travelers' },
  { id: 'ideas', label: 'Ideas' },
  { id: 'photos', label: 'Photos' },
  { id: 'history', label: 'History' },
]

// Observers only get the trip's plan, never the group's polls, ideas, photos
// or change log.
const OBSERVER_TABS = new Set(['itinerary', 'travelers'])

export default function TripDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [trip, setTrip] = useState(null)
  const [members, setMembers] = useState([])
  const [isObserver, setIsObserver] = useState(false)
  const [observerScopes, setObserverScopes] = useState([])   // one per traveler who added me
  const [travelDetails, setTravelDetails] = useState([])
  const [sharedLegs, setSharedLegs] = useState([])
  const [sharedAccoms, setSharedAccoms] = useState([])
  const [activeTab, setActiveTab] = useState('itinerary')
  const [loading, setLoading] = useState(true)
  const [showEdit, setShowEdit] = useState(false)
  const [showSubscribe, setShowSubscribe] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const [pollUnreadCount, setPollUnreadCount] = useState(0)

  const [reloadTripVersion, reloadTrip] = useReducer(v => v + 1, 0)

  useEffect(() => {
    ;(async () => {
      setLoading(true)
      const [tripSnap, memSnap, detailSnap, legsSnap, accomsSnap] = await Promise.all([
        getDoc(doc(db, 'trips', id)),
        getDocs(query(collection(db, 'trip_members'), where('trip_id', '==', id))),
        getDocs(query(collection(db, 'travel_details'), where('trip_id', '==', id))),
        getDocs(query(collection(db, 'trip_legs'), where('trip_id', '==', id))),
        getDocs(query(collection(db, 'trip_accommodations'), where('trip_id', '==', id))),
      ])
      if (!tripSnap.exists()) { setLoading(false); return }
      setTrip({ id: tripSnap.id, ...tripSnap.data() })
      let travel = {
        travelDetails: detailSnap.docs.map(d => ({ _docId: d.id, id: d.id, ...d.data() })),
        sharedLegs: legsSnap.docs.map(d => ({ id: d.id, ...d.data() })),
        sharedAccoms: accomsSnap.docs.map(d => ({ id: d.id, ...d.data() })),
      }

      const memberData = await Promise.all(
        memSnap.docs.map(async d => {
          const m = d.data()
          const profileSnap = await getDoc(doc(db, 'profiles', m.user_id))
          return profileSnap.exists()
            ? { ...profileSnap.data(), id: m.user_id, role: m.role }
            : { id: m.user_id, full_name: 'Unknown', role: m.role }
        })
      )
      setMembers(memberData)

      // Travelers clean up travel still pointing at people who have left the
      // trip (e.g. removed before removal also cleared their travel).
      if (user?.id && memberData.some(m => m.id === user.id)) {
        travel = await pruneTravel({
          keepIds: memberData.map(m => m.id),
          travel,
          deleteLegacy: tripSnap.data().created_by === user.id,
        })
      }

      // Am I an observer here (viewing without traveling)? Used to show an
      // "Observing" badge, keep the trip read-only for me, and narrow what I see
      // to the scopes the travelers who added me chose.
      let observing = false
      if (user?.id && !memberData.some(m => m.id === user.id)) {
        const obsSnap = await getDocs(query(
          collection(db, 'trip_observers'),
          where('trip_id', '==', id),
          where('user_id', '==', user.id),
        ))
        observing = !obsSnap.empty
        if (observing) {
          const scopes = obsSnap.docs.map(d => d.data().scope)
          setObserverScopes(scopes)
          travel = filterTravel(travel, scopes)
        }
      }
      setIsObserver(observing)
      setTravelDetails(travel.travelDetails)
      setSharedLegs(travel.sharedLegs)
      setSharedAccoms(travel.sharedAccoms)

      setLoading(false)

      // Auto-friend every trip mate (idempotent — only writes friendship docs that
      // include the current user, so it stays inside the rules).
      if (user?.id && memberData.length > 1) {
        ensureTripFriendships(user.id, memberData.map(m => m.id), id).catch(() => { })
      }
    })()
  }, [id, user?.id, reloadTripVersion])
  const syncedRef = useRef(null)
  // A trip you put on your Google Calendar stays in step whenever you open it.
  useEffect(() => {
    if (loading || !trip || isObserver || syncedRef.current === trip.id) return
    syncedRef.current = trip.id
    const legs = normalizeLegs({ legacyDetails: travelDetails, sharedLegs, members })
    const accoms = normalizeAccommodations({ legacyDetails: travelDetails, sharedAccoms, members })
    resyncIfLinked({ trip, legs, accoms, userId: user?.id })
  }, [loading, trip, isObserver, travelDetails, sharedLegs, sharedAccoms, members, user?.id])

  const [refreshPollUnreadVersion, refreshPollUnread] = useReducer(v => v + 1, 0)

  useEffect(() => {
    if (!user?.id || isObserver) return
    ;(async () => {
      if (!user?.id) return
      const [pollSnap, voteSnap] = await Promise.all([
        getDocs(query(collection(db, 'polls'), where('trip_id', '==', id))),
        getDocs(query(collection(db, 'poll_votes'), where('trip_id', '==', id))),
      ])
      const myPollIds = new Set(
        voteSnap.docs.filter(d => d.data().user_id === user.id).map(d => d.data().poll_id)
      )
      setPollUnreadCount(pollSnap.docs.filter(d => !myPollIds.has(d.id)).length)
    })()
  }, [id, user?.id, isObserver, refreshPollUnreadVersion])



  const isMember = members.some(m => m.id === user?.id)
  const visibleTabs = isObserver ? TABS.filter(t => OBSERVER_TABS.has(t.id)) : TABS
  const eventFilter = useMemo(
    () => isObserver ? e => canSeeEvent(observerScopes, e) : null,
    [isObserver, observerScopes],
  )

  const days = trip?.start_date && trip?.end_date
    ? eachDayOfInterval({ start: parseISO(trip.start_date), end: parseISO(trip.end_date) })
    : []

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0908' }}>
      <div className="text-4xl" style={{ animation: 'pulse 2s infinite' }}>✈️</div>
    </div>
  )

  if (!trip) return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6" style={{ background: '#0a0908' }}>
      <p style={{ color: '#5a5248' }}>Trip not found.</p>
      <button onClick={() => navigate('/')} className="mt-4 inline-flex items-center gap-1 text-sm" style={{ color: '#6cc3c9' }}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
    </div>
  )

  return (
    <div className="wander-trip min-h-screen" style={{ background: '#0a0908' }}>

      {/* ── Hero header (laptops: a sticky column beside the tabs) ── */}
      <div className="wander-trip-hero relative px-6 pt-header pb-6"
        style={{ background: 'linear-gradient(180deg, #1c1916 0%, #12100e 60%, transparent 100%)' }}>

        <div className="flex items-center gap-4 mb-6">
          {/* Inside Hive: Hive's button goes here and Hive drops its own bar (hive-chrome.js, loaded in index.html). */}
          <span data-hive-slot hidden style={{ color: '#a39a8c' }} />
          <button onClick={() => navigate('/')}
            className="flex items-center gap-2 transition-opacity active:opacity-60"
            style={{ color: '#5a5248' }}>
            <ArrowLeft size={16} />
            <span className="text-xs tracking-wider">All Trips</span>
          </button>
        </div>

        <div className="flex items-start justify-between gap-4 lg:flex-col">
          <div className="flex-1 min-w-0">
            <div className="text-5xl mb-3">{trip.cover_emoji || '✈️'}</div>
            <h1 className="font-display text-3xl font-light leading-tight"
              style={{ color: '#f2ede6', fontStyle: 'italic' }}>
              {trip.name}
            </h1>
            <div className="flex items-center gap-1 mt-2" style={{ color: '#5a5248' }}>
              <MapPin size={12} />
              <span className="text-sm">{trip.destination}</span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-shrink-0 mt-1">
            <button
              onClick={() => setShowChat(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs transition-all active:scale-95"
              style={{
                background: 'rgba(108,195,201,0.12)',
                border: '1px solid rgba(108,195,201,0.3)',
                color: '#6cc3c9',
              }}>
              <Sparkles size={12} />
              Ask
            </button>
            <button
              onClick={() => setShowSubscribe(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs transition-all active:scale-95"
              style={{
                background: 'rgba(122,154,181,0.1)',
                border: '1px solid rgba(122,154,181,0.2)',
                color: '#7a9ab5',
              }}>
              <CalendarDays size={12} />
              Subscribe
            </button>
            {isMember && (
              <button
                onClick={() => setShowEdit(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs transition-all active:scale-95"
                style={{
                  background: 'rgba(108,195,201,0.1)',
                  border: '1px solid rgba(108,195,201,0.2)',
                  color: '#6cc3c9',
                }}>
                <Pencil size={12} />
                Edit
              </button>
            )}
          </div>
        </div>

        {/* Date + member chips */}
        <div className="flex flex-wrap gap-2 mt-4">
          {trip.start_date && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs"
              style={{
                background: 'rgba(108,195,201,0.1)',
                color: '#6cc3c9',
                border: '1px solid rgba(108,195,201,0.2)',
              }}>
              <Calendar size={10} />
              {format(parseISO(trip.start_date), 'MMM d')}
              {trip.end_date && ` – ${format(parseISO(trip.end_date), 'MMM d, yyyy')}`}
            </div>
          )}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs"
            style={{
              background: 'rgba(108,195,201,0.1)',
              color: '#6cc3c9',
              border: '1px solid rgba(108,195,201,0.2)',
            }}>
            <Users size={10} />
            {members.length} traveler{members.length !== 1 ? 's' : ''}
          </div>
          {isObserver && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs"
              style={{ background: 'rgba(122,154,181,0.12)', color: '#7a9ab5', border: '1px solid rgba(122,154,181,0.25)' }}>
              <Eye size={10} />
              Observing
            </div>
          )}
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div className="wander-trip-tabs sticky top-0 z-20 px-6 py-3"
        style={{
          background: 'rgba(10,9,8,0.95)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid rgba(108,195,201,0.08)',
        }}>
        <div className="flex gap-1">
          {visibleTabs.map(tab => {
            const showPollBadge = tab.id === 'ideas' && pollUnreadCount > 0
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className="flex-1 py-2 rounded-xl text-xs font-medium tracking-wide transition-all relative"
                style={{
                  background: activeTab === tab.id ? 'rgba(108,195,201,0.15)' : 'transparent',
                  color: activeTab === tab.id ? '#6cc3c9' : '#5a5248',
                  border: activeTab === tab.id ? '1px solid rgba(108,195,201,0.2)' : '1px solid transparent',
                }}>
                <span className="inline-flex items-center justify-center gap-1.5">
                  {tab.label}
                  {showPollBadge && (
                    <span
                      className="inline-flex items-center justify-center rounded-full text-[10px] font-semibold leading-none"
                      style={{
                        minWidth: 16, height: 16, padding: '0 5px',
                        background: 'linear-gradient(135deg, #6cc3c9 0%, #3fa3ad 100%)',
                        color: '#0a0908',
                      }}>
                      {pollUnreadCount}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Tab content ── */}
      <div className="wander-trip-body pb-8">
        {activeTab === 'itinerary' && (
          <ItineraryTab
            tripId={id}
            trip={trip}
            days={days}
            members={members}
            travelDetails={travelDetails}
            sharedLegs={sharedLegs}
            sharedAccoms={sharedAccoms}
            currentUser={user}
            readOnly={isObserver}
            eventFilter={eventFilter}
          />
        )}
        {activeTab === 'dates' && !isObserver && (
          <DatesTab
            tripId={id}
            trip={trip}
            members={members}
            currentUser={user}
            onTripUpdated={reloadTrip}
            readOnly={isObserver}
          />
        )}
        {activeTab === 'travelers' && (
          <TravelersTab
            tripId={id}
            trip={trip}
            members={members}
            travelDetails={travelDetails}
            sharedLegs={sharedLegs}
            sharedAccoms={sharedAccoms}
            currentUser={user}
            onUpdate={reloadTrip}
            readOnly={isObserver}
          />
        )}
        {activeTab === 'ideas' && !isObserver && (
          <IdeasTab
            tripId={id}
            trip={trip}
            days={days}
            members={members}
            currentUser={user}
            readOnly={isObserver}
            onPollsChanged={refreshPollUnread}
          />
        )}
        {activeTab === 'photos' && !isObserver && (
          <PhotosTab tripId={id} readOnly={isObserver} />
        )}
        {activeTab === 'history' && !isObserver && (
          <HistoryTab tripId={id} currentUser={user} readOnly={isObserver} onChanged={reloadTrip} />
        )}
      </div>

      {/* ── Sheets ── */}
      {showEdit && (
        <EditTripSheet
          trip={trip}
          currentUser={user}
          onClose={() => setShowEdit(false)}
          onSaved={reloadTrip}
        />
      )}

      {showChat && (
        <ChatSheet
          context={`the trip “${trip.name}” (${trip.destination})`}
          onClose={() => setShowChat(false)}
          onChanged={reloadTrip}
        />
      )}

      {showSubscribe && (
        <CalendarSubscribeSheet
          trip={trip}
          members={members}
          travelDetails={travelDetails}
          sharedLegs={sharedLegs}
          sharedAccoms={sharedAccoms}
          isObserver={isObserver}
          onClose={() => setShowSubscribe(false)}
        />
      )}
    </div>
  )
}