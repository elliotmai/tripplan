import { useState, useEffect, useMemo, useReducer, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { doc, getDoc, collection, query, where, getDocs } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { ensureTripFriendships } from '../lib/friends'
import { filterTravel, canSeeEvent } from '../lib/observerScope'
import { pruneTravel } from '../lib/pruneTravel'
import { parseISO, eachDayOfInterval } from 'date-fns'
import { DotsThreeCircle, Eye, Plus, CaretRight, CalendarCheck, ClockCounterClockwise, CalendarPlus, Sparkle, PencilSimple } from '@phosphor-icons/react'
import PlanTab from '../components/plan/PlanTab'
import Sheet from '../ui/Sheet'
import { PersonDots } from '../ui/Fields'
import { dateRange } from '../lib/plan'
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
  { id: 'plan', label: 'Plan' },
  { id: 'ideas', label: 'Ideas' },
  { id: 'people', label: 'People' },
  { id: 'photos', label: 'Photos' },
]

// Observers only get the trip's plan and its people, never the group's polls,
// ideas, photos or change log.
const OBSERVER_TABS = new Set(['plan', 'people'])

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
  const [activeTab, setActiveTab] = useState('plan')
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(null)   // null | 'menu' | 'dates' | 'history' | 'subscribe' | 'ask' | 'edit'
  const [addSignal, setAddSignal] = useState(0)
  const [loadError, setLoadError] = useState(false)
  const [pollUnreadCount, setPollUnreadCount] = useState(0)

  const [reloadTripVersion, reloadTrip] = useReducer(v => v + 1, 0)
  const loadedFor = useRef(null)

  useEffect(() => {
    ;(async () => {
      // Only the first load (or a different trip) blanks the page; a reload after an edit swaps data in place.
      if (loadedFor.current !== id) setLoading(true)
      setLoadError(false)
      try {
      const [tripSnap, memSnap, detailSnap, legsSnap, accomsSnap] = await Promise.all([
        getDoc(doc(db, 'trips', id)),
        getDocs(query(collection(db, 'trip_members'), where('trip_id', '==', id))),
        getDocs(query(collection(db, 'travel_details'), where('trip_id', '==', id))),
        getDocs(query(collection(db, 'trip_legs'), where('trip_id', '==', id))),
        getDocs(query(collection(db, 'trip_accommodations'), where('trip_id', '==', id))),
      ])
      if (!tripSnap.exists()) { setTrip(null); setLoading(false); return }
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

      loadedFor.current = id
      setLoading(false)

      // Auto-friend every trip mate (idempotent — only writes friendship docs that
      // include the current user, so it stays inside the rules).
      if (user?.id && memberData.length > 1) {
        ensureTripFriendships(user.id, memberData.map(m => m.id), id).catch(() => { })
      }
      } catch (e) {
        console.error('Loading trip failed', e)
        setLoadError(true)
        setLoading(false)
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
  const legs = useMemo(() => normalizeLegs({ legacyDetails: travelDetails, sharedLegs, members }), [travelDetails, sharedLegs, members])
  const accoms = useMemo(() => normalizeAccommodations({ legacyDetails: travelDetails, sharedAccoms, members }), [travelDetails, sharedAccoms, members])

  // Legacy (not yet redesigned) screens use the phone page's own gutters.
  const days = trip?.start_date && trip?.end_date
    ? eachDayOfInterval({ start: parseISO(trip.start_date), end: parseISO(trip.end_date) })
    : []

  if (loading) return (
    <>
      <div className="hx-skel" style={{ height: 56, width: '70%', marginTop: 20 }} />
      <div className="hx-skel" style={{ height: 170, marginTop: 20 }} />
      <div className="hx-skel" style={{ height: 300, marginTop: 16 }} />
    </>
  )

  if (loadError || !trip) return (
    <div className="hx-empty">
      <h2>{loadError ? "We couldn't load this trip" : 'Trip not found'}</h2>
      <p>{loadError ? 'Check your connection and try again.' : 'It may have been deleted, or you may not have access.'}</p>
      {loadError
        ? <button type="button" className="hx-btn hx-pri" onClick={reloadTrip}>Try again</button>
        : <button type="button" className="hx-btn hx-pri" onClick={() => navigate('/')}>Back to all trips</button>}
    </div>
  )

  const unread = isObserver ? 0 : pollUnreadCount
  const closeMore = () => setMore(null)
  const menuItem = (key, Icon, label, desc) => (
    <button type="button" className="hx-menuItem" onClick={() => setMore(key)}>
      <Icon className="hx-ic" weight="bold" /><span><b>{label}</b><span>{desc}</span></span><CaretRight className="hx-ic hx-s hx-go" weight="bold" />
    </button>
  )

  return (
    <div className="hx-trip">
      <div className="hx-tripHead">
        <span className="hx-cover" aria-hidden="true">{trip.cover_emoji || '✈️'}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 className="hx-pageTitle">{trip.name}</h1>
          <div className="hx-tripMeta">
            <span>{trip.destination}</span>
            <span>{trip.start_date ? dateRange(trip) + (trip.start_date ? `, ${trip.start_date.slice(0, 4)}` : '') : 'No dates yet'}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <PersonDots people={members} />{members.length} {members.length === 1 ? 'traveler' : 'travelers'}
            </span>
            {isObserver && <span className="hx-chip hx-line"><Eye className="hx-ic hx-s" weight="bold" />Observing</span>}
          </div>
        </div>
        <div className="hx-hdActs">
          <button type="button" className="hx-btn hx-sec hx-sm" onClick={() => setMore('menu')} aria-label="Trip menu">
            <DotsThreeCircle className="hx-ic hx-s" weight="bold" /><span>More</span>
          </button>
          {isMember && !isObserver && activeTab === 'plan' && trip.start_date && (
            <button type="button" className="hx-btn hx-pri hx-sm hx-deskAct" onClick={() => setAddSignal(n => n + 1)}>
              <Plus className="hx-ic hx-s" weight="bold" />Add something
            </button>
          )}
        </div>
      </div>

      <div className="hx-tabs" role="tablist" aria-label="Trip sections">
        {visibleTabs.map(tab => (
          <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>
            {tab.label}
            {tab.id === 'ideas' && unread > 0 && <span className="hx-cnt" aria-label={`${unread} polls to vote on`}>{unread}</span>}
          </button>
        ))}
      </div>

      {activeTab === 'plan' && (
        <PlanTab
          tripId={id} trip={trip} members={members} user={user} observer={isObserver}
          legs={legs} accoms={accoms} eventFilter={eventFilter} refreshKey={reloadTripVersion} addSignal={addSignal}
          onGoTab={setActiveTab} onOpenMore={setMore}
        />
      )}
      {activeTab === 'people' && (
        <div className="hx-legacyTab">
          <TravelersTab
            tripId={id} trip={trip} members={members}
            travelDetails={travelDetails} sharedLegs={sharedLegs} sharedAccoms={sharedAccoms}
            currentUser={user} onUpdate={reloadTrip} readOnly={isObserver}
          />
        </div>
      )}
      {activeTab === 'ideas' && !isObserver && (
        <div className="hx-legacyTab">
          <IdeasTab tripId={id} trip={trip} days={days} members={members} currentUser={user} readOnly={isObserver} onPollsChanged={refreshPollUnread} />
        </div>
      )}
      {activeTab === 'photos' && !isObserver && (
        <div className="hx-legacyTab"><PhotosTab tripId={id} readOnly={isObserver} /></div>
      )}

      {/* ── More ── */}
      {more === 'menu' && (
        <Sheet title={trip.name} subtitle="More for this trip" onClose={closeMore}>
          <div className="hx-menuList" style={{ marginTop: 12 }}>
            {isMember && !isObserver && menuItem('dates', CalendarCheck, 'Dates', trip.start_date ? 'Pick or change the dates together' : 'Pick the dates together')}
            {!isObserver && menuItem('history', ClockCounterClockwise, 'Changes', 'See who changed what, and undo')}
            {menuItem('subscribe', CalendarPlus, 'Calendar', 'Add to your calendar or copy a feed link')}
            {menuItem('ask', Sparkle, 'Ask', 'Tell Wander about a booking in plain words')}
            {isMember && !isObserver && menuItem('edit', PencilSimple, 'Edit trip', 'Name, place, dates, emoji, delete')}
          </div>
        </Sheet>
      )}
      {more === 'dates' && !isObserver && (
        <Sheet title="Pick the dates" onClose={closeMore} wide>
          <div className="hx-legacyTab hx-inSheet">
            <DatesTab tripId={id} trip={trip} members={members} currentUser={user} onTripUpdated={reloadTrip} readOnly={isObserver} />
          </div>
        </Sheet>
      )}
      {more === 'history' && !isObserver && (
        <Sheet title="Changes" onClose={closeMore} wide>
          <div className="hx-legacyTab hx-inSheet">
            <HistoryTab tripId={id} currentUser={user} readOnly={isObserver} onChanged={reloadTrip} />
          </div>
        </Sheet>
      )}
      {more === 'edit' && (
        <EditTripSheet trip={trip} currentUser={user} onClose={closeMore} onSaved={reloadTrip} />
      )}
      {more === 'ask' && (
        <ChatSheet context={`the trip “${trip.name}” (${trip.destination})`} onClose={closeMore} onChanged={reloadTrip} />
      )}
      {more === 'subscribe' && (
        <CalendarSubscribeSheet
          trip={trip} members={members}
          travelDetails={travelDetails} sharedLegs={sharedLegs} sharedAccoms={sharedAccoms}
          isObserver={isObserver} onClose={closeMore}
        />
      )}
    </div>
  )
}
