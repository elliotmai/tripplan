import { collection, doc, getDoc, getDocs, query, where } from './store'
import { normalizeLegs, normalizeAccommodations } from './travel'
import { db } from './firebase'
import { supabase, HIVE_ORIGIN } from './supabase'

// Writes a trip into the person's own Google Calendar through Hive, which
// already holds their linked Google accounts. Re-running keeps it in step:
// Hive updates what changed and removes what the trip no longer has.

const HIVE_DEV = 'https://dev--fridge-board-7u23.netlify.app'
const onBranchDeploy = typeof window !== 'undefined' && /^(dev|sandbox)--/.test(window.location.hostname)
const HIVE = onBranchDeploy ? HIVE_DEV : HIVE_ORIGIN

const linkKey = tripId => `wander.googleSync.${tripId}`

export function getSyncLink(tripId) {
  try {
    const link = JSON.parse(localStorage.getItem(linkKey(tripId)) || 'null')
    return link && !link.off ? link : null
  } catch { return null }
}
/** True when you removed this trip from your calendar on purpose, so auto-sync leaves it alone. */
export function isSyncOff(tripId) {
  try { return !!JSON.parse(localStorage.getItem(linkKey(tripId)) || 'null')?.off } catch { return false }
}
export function setSyncLink(tripId, link) {
  if (link) localStorage.setItem(linkKey(tripId), JSON.stringify(link))
  else localStorage.removeItem(linkKey(tripId))
}

// ─── Automatic mode: every trip, no tapping per trip ────────────────────────

const AUTO_KEY = 'wander.googleAutoSync'
const AUTO_RAN = 'wander.googleAutoSync.ranAt'
const AUTO_ERR = 'wander.googleAutoSync.error'
const AUTO_OK = 'wander.googleAutoSync.okAt'
/** What the last automatic sync did: { problem, okAt }. */
export function autoSyncStatus() {
  return { problem: localStorage.getItem(AUTO_ERR) || '', okAt: Number(localStorage.getItem(AUTO_OK) || 0) }
}
const AUTO_EVERY_MS = 10 * 60 * 1000
const KEEP_PAST_DAYS = 30

/** { accountId, calendarId, includeTripName } when automatic mode is on, else null. */
export function getAutoSync() {
  try { return JSON.parse(localStorage.getItem(AUTO_KEY) || 'null') } catch { return null }
}
export function setAutoSync(cfg) {
  if (cfg) localStorage.setItem(AUTO_KEY, JSON.stringify(cfg))
  else localStorage.removeItem(AUTO_KEY)
  localStorage.removeItem(AUTO_RAN)
}
const autoLink = (cfg, userId) => ({
  accountId: cfg.accountId, calendarId: cfg.calendarId,
  includeTripName: cfg.includeTripName !== false, includeTransport: true,
  travelerIds: [userId], auto: true,
})

async function hive(path, init = {}) {
  const { data } = await supabase.auth.getSession()
  const res = await fetch(`${HIVE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'Hive couldn’t reach Google just now.')
  return body
}

/** Linked Google accounts and the calendars you can add events to. */
export async function googleCalendars() {
  const { accounts } = await hive('/api/calendar/calendars')
  return accounts.filter(a => a.calendars?.length)
}

const pad = n => String(n).padStart(2, '0')
const plusHours = (iso, h) => {
  const d = new Date(`${iso.slice(0, 16)}:00Z`)
  d.setUTCHours(d.getUTCHours() + h)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}
const firstNames = names => (names || []).map(n => n.split(' ')[0]).join(' & ')
const ICONS = { flight: '✈️', train: '🚂', bus: '🚌', car: '🚗', ferry: '⛴️', subway: '🚇', taxi: '🚕', walk: '🚶', other: '🛸' }
const LABELS = { flight: 'Flight', train: 'Train', bus: 'Bus', car: 'Car', ferry: 'Ferry', subway: 'Subway', taxi: 'Taxi', walk: 'Walk', other: 'Journey' }

/** Hive-shaped events for a trip. `legs`/`accoms` are already normalized and filtered. */
export function buildGoogleEvents({ trip, events, legs, accoms, includeTripName }) {
  const out = []
  const tripTz = trip.timezone || 'UTC'

  if (includeTripName && trip.start_date && trip.end_date) {
    out.push({
      key: 'trip', title: `${trip.cover_emoji ? trip.cover_emoji + ' ' : '✈️ '}${trip.name}`,
      allDay: true, start: trip.start_date, end: trip.end_date,
      location: trip.destination || '',
    })
  }

  for (const e of events) {
    if (!e.date || !e.title) continue
    if (e.time) {
      const start = `${e.date}T${e.time.slice(0, 5)}`
      const end = e.end_time && `${e.date}T${e.end_time.slice(0, 5)}` > start ? `${e.date}T${e.end_time.slice(0, 5)}` : plusHours(start, 1)
      out.push({ key: `event-${e.id}`, title: e.title, start, end, timeZone: e.timezone || tripTz, location: e.location || '', description: e.notes || '' })
    } else {
      out.push({ key: `event-${e.id}`, title: e.title, allDay: true, start: e.date, location: e.location || '', description: e.notes || '' })
    }
  }

  for (const l of legs) {
    if (!l.depart_at) continue
    const label = LABELS[l.transport] || 'Journey'
    const route = [l.from, l.to].filter(Boolean).join(' → ')
    const who = firstNames(l.traveler_names) || 'Traveler'
    const start = l.depart_at.slice(0, 16)
    const depTz = l.depart_tz || tripTz
    const arrTz = l.arrive_tz || depTz
    const end = l.arrive_at ? l.arrive_at.slice(0, 16) : plusHours(start, 1)
    out.push({
      key: `leg-${l._source === 'legacy' ? `${l._legacyDocId}-${l._legacyIdx}` : l._docId}`,
      title: `${ICONS[l.transport] || '🛸'} ${l.number || label} · ${who}${route ? ': ' + route : ''}`,
      start, end, timeZone: depTz, endTimeZone: arrTz, location: l.from || '',
      description: [route && `Route: ${route}`, l.number && `${label} number: ${l.number}`, l.notes].filter(Boolean).join('\n'),
    })
  }

  for (const a of accoms) {
    if (!a.name && !a.address) continue
    const checkIn = a.check_in
    if (!checkIn) continue
    // Google's all-day end here is the last night's day, so the check-out day itself stays free.
    let checkOut = checkIn
    if (a.check_out && a.check_out > checkIn) {
      const d = new Date(`${a.check_out}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() - 1)
      checkOut = d.toISOString().slice(0, 10)
    }
    out.push({
      key: `stay-${a._source === 'legacy' ? a._legacyDocId : a._docId}`,
      title: `🏨 ${a.name || 'Accommodation'}${a.traveler_names?.length ? ' · ' + firstNames(a.traveler_names) : ''}`,
      allDay: true, start: checkIn, end: checkOut, location: a.address || '',
      description: [a.address && `Address: ${a.address}`, a.notes].filter(Boolean).join('\n'),
    })
  }
  return out
}

/** Pushes the trip to the chosen calendar. Returns { added, updated, removed }. */
async function loadEvents(tripId) {
  const snap = await getDocs(query(collection(db, 'itinerary_events'), where('trip_id', '==', tripId)))
  // A calendar can be shared or shown on a screen at home, so private events stay out of it.
  return snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => !e.visibility)
}

export async function syncTripToGoogle({ trip, legs, accoms, link, allEvents }) {
  const events = (allEvents || await loadEvents(trip.id))
    .filter(e => link.includeTransport !== false || e.type !== 'transport')
  const body = buildGoogleEvents({ trip, events, legs, accoms, includeTripName: link.includeTripName !== false })
  return hive('/api/calendar/sync', {
    method: 'POST',
    body: JSON.stringify({
      accountId: link.accountId, calendarId: link.calendarId, source: `wander:${trip.id}`.toLowerCase(),
      events: body,
    }),
  })
}

/** Quietly re-syncs a trip you've already put on your calendar (called when the trip opens). */
export async function resyncIfLinked({ trip, legs, accoms, userId }) {
  const auto = getAutoSync()
  let link = getSyncLink(trip.id)
  if (link?.auto && !auto) return null   // automatic mode was turned off: stop touching this trip
  if (!link && auto && userId && !isSyncOff(trip.id)) link = autoLink(auto, userId)
  if (!link) return null
  // Automatic mode moved to another calendar: take the trip off the old one first, so it is never in two places.
  if (link.auto && auto && (link.accountId !== auto.accountId || link.calendarId !== auto.calendarId)) {
    await clearTripFromGoogle({ trip, link }).catch(() => { })
    link = autoLink(auto, userId)
  }
  const ids = link.travelerIds
  const mine = (x) => ids == null || (x.traveler_ids || []).some(i => ids.includes(i))
  const myLegs = legs.filter(mine), myAccoms = accoms.filter(mine)
  // Same trip, same calendar, nothing changed in the last hour: nothing to send.
  // Plans are part of the fingerprint, so adding, editing or deleting one always reaches the calendar.
  const allEvents = await loadEvents(trip.id)
  const stamp = JSON.stringify([link.accountId, link.calendarId, link.includeTripName, trip, myLegs, myAccoms, allEvents])
  const fp = hashOf(stamp)
  if (link.fp === fp && Date.now() - (link.at || 0) < FRESH_MS) return null
  // One run per trip at a time (opening a trip while the list syncs must not double up).
  if (running.has(trip.id)) return running.get(trip.id)
  const job = (async () => {
    try {
      const res = await syncTripToGoogle({ trip, legs: myLegs, accoms: myAccoms, link, allEvents })
      setSyncLink(trip.id, { ...link, fp, at: Date.now() })
      try { localStorage.removeItem(AUTO_ERR); localStorage.setItem(AUTO_OK, String(Date.now())) } catch { /* ignore */ }
      return res
    } catch (e) {
      console.warn('[wander google sync]', e.message)
      try { localStorage.setItem(AUTO_ERR, e.message) } catch { /* ignore */ }
      return null
    } finally { running.delete(trip.id) }
  })()
  running.set(trip.id, job)
  return job
}

const FRESH_MS = 60 * 60 * 1000
const running = new Map()
function hashOf(str) {
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return String(h)
}

/** Takes everything this trip put on the calendar back off. */
export async function clearTripFromGoogle({ trip, link }) {
  return hive('/api/calendar/sync', {
    method: 'POST',
    body: JSON.stringify({ accountId: link.accountId, calendarId: link.calendarId, source: `wander:${trip.id}`.toLowerCase(), events: [] }),
  })
}

/**
 * Automatic mode: puts every trip you travel on (upcoming, under way, or ended
 * in the last month) on your calendar, and keeps them in step. Trips you
 * removed by hand stay off. Runs at most every ten minutes per device.
 */
export async function autoSyncAllTrips({ trips, userId, force = false }) {
  const cfg = getAutoSync()
  if (!userId || (!cfg && !hasAnyLink())) return null
  const last = Number(localStorage.getItem(AUTO_RAN) || 0)
  if (!force && Date.now() - last < AUTO_EVERY_MS) return null
  localStorage.setItem(AUTO_RAN, String(Date.now()))

  const cutoff = new Date(Date.now() - KEEP_PAST_DAYS * 864e5).toISOString().slice(0, 10)
  const mine = trips.filter(t => !t.observing && !isSyncOff(t.id)
    && (getSyncLink(t.id) || (cfg && t.start_date && t.end_date && t.end_date >= cutoff)))
  const total = { trips: 0, added: 0, updated: 0, removed: 0, failed: 0 }
  await removeGoneTrips(trips)
  for (const trip of mine) {
    try {
      const [memSnap, detailSnap, legsSnap, accomsSnap] = await Promise.all([
        getDocs(query(collection(db, 'trip_members'), where('trip_id', '==', trip.id))),
        getDocs(query(collection(db, 'travel_details'), where('trip_id', '==', trip.id))),
        getDocs(query(collection(db, 'trip_legs'), where('trip_id', '==', trip.id))),
        getDocs(query(collection(db, 'trip_accommodations'), where('trip_id', '==', trip.id))),
      ])
      const members = await Promise.all(memSnap.docs.map(async d => {
        const m = d.data()
        const p = await getDoc(doc(db, 'profiles', m.user_id))
        return p.exists() ? { ...p.data(), id: m.user_id } : { id: m.user_id, full_name: 'Unknown' }
      }))
      const legs = normalizeLegs({
        legacyDetails: detailSnap.docs.map(d => ({ _docId: d.id, id: d.id, ...d.data() })),
        sharedLegs: legsSnap.docs.map(d => ({ id: d.id, ...d.data() })), members,
      })
      const accoms = normalizeAccommodations({
        legacyDetails: detailSnap.docs.map(d => ({ _docId: d.id, id: d.id, ...d.data() })),
        sharedAccoms: accomsSnap.docs.map(d => ({ id: d.id, ...d.data() })), members,
      })
      const res = await resyncIfLinked({ trip, legs, accoms, userId })
      if (res) { total.trips++; total.added += res.added || 0; total.updated += res.updated || 0; total.removed += res.removed || 0 }
      else total.failed++
    } catch { total.failed++ }
  }
  return total
}

/** Every trip you travel on (the plain trip docs), for automatic sync. */
export async function loadMyTrips(userId) {
  const mem = await getDocs(query(collection(db, 'trip_members'), where('user_id', '==', userId)))
  const snaps = await Promise.all(mem.docs.map(d => getDoc(doc(db, 'trips', d.data().trip_id))))
  return snaps.filter(s => s.exists()).map(s => ({ id: s.id, ...s.data() }))
}

const LINK_PREFIX = 'wander.googleSync.'
const linkedIds = () => Object.keys(localStorage).filter(k => k.startsWith(LINK_PREFIX)).map(k => k.slice(LINK_PREFIX.length))
/** True when this device has any trip on a calendar (so changes need watching even with automatic mode off). */
export function hasAnyLink() { return linkedIds().some(id => getSyncLink(id)) }

/** A trip that was deleted (or that you left) comes off the calendar too. */
async function removeGoneTrips(trips) {
  const here = new Set(trips.map(t => t.id))
  for (const id of linkedIds()) {
    if (here.has(id)) continue
    const link = getSyncLink(id)
    try {
      if (link) await clearTripFromGoogle({ trip: { id }, link })
      setSyncLink(id, null)
    } catch (e) { console.warn('[wander google sync]', e.message) }
  }
}
