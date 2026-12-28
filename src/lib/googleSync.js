import { supabase, HIVE_ORIGIN } from './supabase'

// Wander's Google Calendar sync. Hive's server does the work (it reads the
// trips, builds the events and writes them to the calendar), so it keeps going
// with Wander closed, including a trip-mate's changes. This file saves the
// person's choices there and asks it to run.
//
// Choices, kept per person on the server (mirrored here so screens can read
// them at once):
//   auto  { accountId, calendarId, includeTripName } | null   "add all my trips"
//   trips { [tripId]: { accountId, calendarId, includeTripName, includeTransport, travelerIds } | { off: true } }

const HIVE_DEV = 'https://dev--fridge-board-7u23.netlify.app'
const onBranchDeploy = typeof window !== 'undefined' && /^(dev|sandbox)--/.test(window.location.hostname)
const HIVE = onBranchDeploy ? HIVE_DEV : HIVE_ORIGIN

const MIRROR = 'wander.calSync.v2'
const STATUS = 'wander.calSync.status'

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

let state = (() => { try { return JSON.parse(localStorage.getItem(MIRROR) || 'null') } catch { return null } })() || { auto: null, trips: {} }
const remember = (next) => {
  state = { auto: next.auto || null, trips: next.trips || {} }
  try { localStorage.setItem(MIRROR, JSON.stringify(state)) } catch { /* ignore */ }
}

export const getAutoSync = () => state.auto
export const getSyncLink = tripId => { const l = state.trips[tripId]; return l && !l.off ? l : null }
/** True when you took this trip off your calendar on purpose, so automatic sync leaves it alone. */
export const isSyncOff = tripId => !!state.trips[tripId]?.off
/** True when anything is set up (so changes are worth watching). */
export const hasAnySync = () => !!state.auto || Object.values(state.trips).some(l => l && !l.off)

// Choices made before the server kept them lived in this device's storage; the
// first load carries them over (same event ids, so nothing is added twice).
function legacyChoices() {
  const out = { auto: null, trips: {} }
  try { out.auto = JSON.parse(localStorage.getItem('wander.googleAutoSync') || 'null') } catch { /* ignore */ }
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('wander.googleSync.')) continue
    try {
      const l = JSON.parse(localStorage.getItem(k))
      if (l) out.trips[k.slice('wander.googleSync.'.length)] = l
    } catch { /* ignore */ }
  }
  return out
}

let loading = null
/** Reads your choices from Hive (once per page load unless forced), carrying over any saved on this device. */
export function loadSettings({ force = false } = {}) {
  if (loading && !force) return loading
  loading = (async () => {
    const saved = await hive('/api/wander/calendar/settings')
    if (saved.auto === undefined && saved.trips === undefined) {
      const old = legacyChoices()
      if (old.auto || Object.keys(old.trips).length) {
        await hive('/api/wander/calendar/settings', { method: 'POST', body: JSON.stringify(old) })
        remember(old)
        return state
      }
    }
    remember(saved)
    if (saved.status) { try { localStorage.setItem(STATUS, JSON.stringify(saved.status)) } catch { /* ignore */ } }
    return state
  })().catch(e => { loading = null; throw e })
  return loading
}

async function save(next) {
  remember(next)
  await hive('/api/wander/calendar/settings', { method: 'POST', body: JSON.stringify(state) })
}

/** Turns "add all my trips" on (cfg) or off (null). Call syncNow() afterwards. */
export const setAutoSync = cfg => save({ ...state, auto: cfg })
/** Your choice for one trip: a calendar, { off: true } to take it off, or null to forget the choice. */
export function setTripLink(tripId, link) {
  const trips = { ...state.trips }
  if (link) trips[tripId] = link; else delete trips[tripId]
  return save({ ...state, trips })
}

/** Last automatic run: { problem, okAt }. */
export function autoSyncStatus() {
  try { return JSON.parse(localStorage.getItem(STATUS) || 'null') || { problem: '', okAt: 0 } } catch { return { problem: '', okAt: 0 } }
}

let running = null
let again = false
/** Asks Hive to bring your calendars in line now. Calls close together share one run. */
export function syncNow() {
  if (running) { again = true; return running }
  running = hive('/api/wander/calendar/sync', { method: 'POST', body: '{}' })
    .then(summary => {
      try { localStorage.setItem(STATUS, JSON.stringify({ problem: summary.failed ? summary.problem : '', okAt: Date.now() })) } catch { /* ignore */ }
      return summary
    })
    .catch(e => {
      try { localStorage.setItem(STATUS, JSON.stringify({ problem: e.message, okAt: autoSyncStatus().okAt })) } catch { /* ignore */ }
      throw e
    })
    .finally(() => {
      running = null
      if (again) { again = false; syncNow().catch(() => { }) }
    })
  return running
}

/** Linked Google accounts and the calendars you can add events to. */
export async function googleCalendars() {
  const { accounts } = await hive('/api/calendar/calendars')
  return accounts.filter(a => a.calendars?.length)
}
