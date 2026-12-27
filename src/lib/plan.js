// Pure planning logic for a trip: turns events, travel legs and stays into one
// list of "items", works out what is mine, what is next, and what needs sorting.
// No React and no network in here.
import { wallClockToInstant } from './timezones.js'

export const DEFAULT_CHECKIN_TIME = '16:00'
export const DEFAULT_CHECKOUT_TIME = '11:00'

// ── Assignment ──────────────────────────────────────────────────────────────
// assigned_to is an array of member ids, [] for "no one", ['__all__'] for everyone,
// or (legacy) a single id string.
export function parseAssigned(raw, allMemberIds = []) {
  if (!raw || (Array.isArray(raw) && raw.length === 0)) return { assignees: [], assignAll: false }
  if (typeof raw === 'string') return { assignees: [raw], assignAll: false }
  if (Array.isArray(raw)) {
    if (raw[0] === '__all__') return { assignees: allMemberIds, assignAll: true }
    return { assignees: raw, assignAll: false }
  }
  return { assignees: [], assignAll: false }
}

export function serializeAssigned(assignAll, assignees) {
  if (assignAll) return ['__all__']
  return assignees.length ? assignees : []
}

// ── Time helpers ────────────────────────────────────────────────────────────
export const hmToH = hm => {
  if (!hm || !/^\d{1,2}:\d{2}/.test(hm)) return null
  const [h, m] = hm.split(':').map(Number)
  return h + m / 60
}
export const hToHm = h => {
  if (h == null) return ''
  const t = Math.round(h * 60)
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
export const toDate = s => new Date(`${s}T12:00:00`)
export const isoDay = d => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return isoDay(d) }
export const tripDays = trip => {
  if (!trip?.start_date) return []
  const end = trip.end_date || trip.start_date
  const out = []
  for (let d = trip.start_date; d <= end && out.length < 400; d = addDays(d, 1)) out.push(d)
  return out
}
export const dayDiff = (s, today) => Math.round((toDate(s) - toDate(today)) / 864e5)

// Absolute time of a wall-clock moment in a zone.
export function absMs(date, h, tz) {
  if (!date || h == null) return null
  const inst = wallClockToInstant(`${date}T${hToHm(h)}`, tz || undefined)
  return inst ? inst.getTime() : null
}

// ── Items ───────────────────────────────────────────────────────────────────
export const TRANSPORT_LABEL = {
  flight: 'Flight', train: 'Train', bus: 'Bus', car: 'Drive', ferry: 'Ferry',
  subway: 'Subway', taxi: 'Taxi', walk: 'Walk', other: 'Trip',
}

export function bookedState(ev) {
  if (ev.booked === true) return 'booked'
  if (ev.booked === false) return 'needs'
  return 'none'
}

// who: member ids the item is for. [] means nobody is on it yet, so it is open.
function whoOf(raw, allIds) {
  const { assignees, assignAll } = parseAssigned(raw, allIds)
  return assignAll ? allIds : assignees
}

function legItems(leg, tripTz) {
  const out = []
  const depDate = leg.depart_at?.slice(0, 10)
  const arrDate = leg.arrive_at?.slice(0, 10)
  if (!depDate) return out
  const who = leg.traveler_ids || []
  const dTz = leg.depart_tz || tripTz
  const aTz = leg.arrive_tz || leg.depart_tz || tripTz
  const s = hmToH(leg.depart_at.slice(11, 16))
  const same = arrDate && arrDate === depDate
  const arrH = leg.arrive_at ? hmToH(leg.arrive_at.slice(11, 16)) : null
  const label = TRANSPORT_LABEL[leg.transport] || 'Trip'
  const base = {
    k: 'leg', id: `leg:${leg._docId || leg.id || `${leg._legacyDocId}:${leg._legacyIdx}`}`,
    date: depDate, s, e: same && arrH != null ? arrH : null,
    tz: dTz, endTz: aTz,
    title: leg.to ? `${label} to ${leg.to}` : label,
    place: [leg.from && leg.to ? `${leg.from} to ${leg.to}` : '', leg.number].filter(Boolean).join(' · '),
    who, type: 'transport', mode: leg.transport || 'other', ref: leg, booked: null,
  }
  base.startMs = absMs(depDate, s, dTz)
  base.endMs = same && arrH != null ? absMs(arrDate, arrH, aTz) : base.startMs
  out.push(base)
  if (arrDate && !same) {
    out.push({
      ...base, k: 'arr', id: `${base.id}:arr`, date: arrDate, s: arrH, e: arrH,
      tz: aTz, title: leg.to ? `Arrive in ${leg.to}` : 'Arrive', place: leg.number || '',
      startMs: absMs(arrDate, arrH, aTz), endMs: absMs(arrDate, arrH, aTz),
    })
  }
  return out
}

function stayItems(a, tripTz) {
  const out = []
  if (!a.check_in || !a.check_out) return out
  const who = a.traveler_ids || []
  const key = a.id || a._docId || `${a._legacyDocId}`
  const inH = hmToH(a.check_in_time || DEFAULT_CHECKIN_TIME)
  const outH = hmToH(a.check_out_time || DEFAULT_CHECKOUT_TIME)
  const common = { who, type: 'accommodation', place: a.address || '', ref: a, tz: tripTz, booked: null }
  out.push({ ...common, k: 'in', id: `stay:${key}:in`, date: a.check_in.slice(0, 10), s: inH, e: inH, title: `Check in at ${a.name || 'your stay'}`, startMs: absMs(a.check_in.slice(0, 10), inH, tripTz), endMs: absMs(a.check_in.slice(0, 10), inH, tripTz) })
  out.push({ ...common, k: 'out', id: `stay:${key}:out`, date: a.check_out.slice(0, 10), s: outH, e: outH, title: `Check out of ${a.name || 'your stay'}`, startMs: absMs(a.check_out.slice(0, 10), outH, tripTz), endMs: absMs(a.check_out.slice(0, 10), outH, tripTz) })
  return out
}

export function eventItem(ev, trip, allIds) {
  const s = hmToH(ev.time)
  let e = hmToH(ev.end_time)
  if (e != null && s != null && e <= s) e = null
  const tz = ev.timezone || trip.timezone
  const date = ev.date
  const endH = e != null ? e : s != null ? Math.min(s + 1, 24) : null
  return {
    k: 'ev', id: `ev:${ev.id}`, evId: ev.id, date, s, e, eArc: endH, tz, endTz: tz,
    title: ev.title || 'Untitled', place: ev.location || '', who: whoOf(ev.assigned_to, allIds),
    type: ev.type || 'activity', booked: bookedState(ev), ref: ev,
    startMs: s == null ? null : absMs(date, s, tz),
    endMs: s == null ? null : absMs(date, endH, tz),
    // No time set means an all-day event: it is "on" for its whole day.
    allDay: s == null,
    dayStartMs: s == null ? absMs(date, 0, tz) : null,
    dayEndMs: s == null ? absMs(date, 23.98, tz) : null,
  }
}

// Everything on the trip as one chronological list.
export function buildItems({ trip, events, legs, accoms, members }) {
  const allIds = members.map(m => m.id)
  const tripTz = trip.timezone || undefined
  const out = []
  events.forEach(ev => out.push(eventItem(ev, trip, allIds)))
  legs.forEach(l => out.push(...legItems(l, tripTz)))
  accoms.forEach(a => out.push(...stayItems(a, tripTz)))
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.s == null ? -1 : b.s == null ? 1 : a.s - b.s))
}

// Mine means: assigned to me, or assigned to nobody. Observers see everything as theirs.
export const isMine = (it, meId, observer) => observer || it.who.length === 0 || it.who.includes(meId)

// The soonest thing still ahead of me, of any kind. An all-day event (no time set) counts
// from the start of its day, and while its day is still going it comes after today's timed events.
export function nextUp(items, meId, observer, now) {
  let best = null, bestKey = Infinity
  for (const it of items) {
    if (it.k === 'arr' || it.k === 'out') continue
    let key
    if (it.startMs != null) {
      if (it.startMs <= now) continue
      key = it.startMs
    } else if (it.allDay && it.dayEndMs != null && it.dayEndMs > now) {
      key = it.dayStartMs > now ? it.dayStartMs : it.dayEndMs - 1
    } else continue
    if (!isMine(it, meId, observer)) continue
    if (key < bestKey) { best = it; bestKey = key }
  }
  return best
}

// Nights with nobody's stay covering them (only once the trip has at least one stay).
export function nightsWithoutStay(trip, accoms) {
  const days = tripDays(trip)
  if (days.length < 2 || !accoms.some(a => a.check_in && a.check_out)) return []
  return days.slice(0, -1).filter(d => !accoms.some(a => a.check_in && a.check_out && a.check_in.slice(0, 10) <= d && d < a.check_out.slice(0, 10)))
}

// Pairs of my own timed events that overlap on the same day.
export function overlaps(items, meId, observer) {
  const evs = items.filter(i => i.k === 'ev' && i.s != null && i.type !== 'note' && isMine(i, meId, observer))
  const out = []
  for (let i = 0; i < evs.length; i++) for (let j = i + 1; j < evs.length; j++) {
    const a = evs[i], b = evs[j]
    if (a.date === b.date && a.s < b.eArc && b.s < a.eArc) out.push([a, b])
  }
  return out
}

// Things only I can act on: needs booking, no place to sleep, my own overlaps.
export function sortOut({ trip, items, accoms, meId, observer, now, today }) {
  if (observer) return []
  const out = []
  items.filter(i => i.k === 'ev' && i.booked === 'needs' && isMine(i, meId, observer) && (i.startMs == null ? i.date >= today : i.startMs > now))
    .forEach(e => out.push({ kind: 'book', item: e }))
  nightsWithoutStay(trip, accoms).filter(d => d >= today).forEach(d => out.push({ kind: 'stay', date: d }))
  overlaps(items, meId, observer).filter(([a]) => (a.startMs ?? 0) > now).forEach(([a, b]) => out.push({ kind: 'clash', a, b }))
  return out
}

// Gaps of two hours or more between 8 am and 10 pm in my day. Not on the first or last day (travel days).
export function freeWindows(trip, items, date, meId, observer, nowH) {
  if (!trip.start_date || date === trip.start_date || date === trip.end_date) return []
  const evs = items.filter(i => i.date === date && i.k === 'ev' && i.s != null && i.type !== 'note' && isMine(i, meId, observer))
  let cur = date === isoDay(new Date()) && nowH != null ? Math.max(8, Math.ceil(nowH * 2) / 2) : 8
  const win = []
  for (const e of evs) { if (e.s - cur >= 2) win.push({ s: cur, e: e.s }); cur = Math.max(cur, e.eArc) }
  if (22 - cur >= 2) win.push({ s: cur, e: 22 })
  return win
}

// ── Wording ─────────────────────────────────────────────────────────────────
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const wdL = s => WD[toDate(s).getDay()]
export const wdS = s => wdL(s).slice(0, 3)
export const monL = s => MO[toDate(s).getMonth()]
export const monS = s => monL(s).slice(0, 3)
export const dnum = s => toDate(s).getDate()
export const niceDay = s => `${wdS(s)}, ${monS(s)} ${dnum(s)}`

export function fmtH(h, hour12 = true) {
  if (h == null) return ''
  const t = Math.round(h * 60)
  if (t >= 1440) return hour12 ? 'midnight' : '24:00'
  const H = Math.floor(t / 60), M = t % 60
  if (!hour12) return `${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}`
  const ap = H >= 12 ? 'pm' : 'am'
  const h12 = H % 12 === 0 ? 12 : H % 12
  return M ? `${h12}:${String(M).padStart(2, '0')} ${ap}` : `${h12} ${ap}`
}

export function durWords(mins) {
  if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'}`
  const h = Math.floor(mins / 60), r = mins % 60
  return r ? `${h} h ${r} min` : `${h} ${h === 1 ? 'hour' : 'hours'}`
}

// "Today, 4 pm · in 50 minutes"
export function whenWords(it, { today, now, hour12 = true }) {
  const dd = dayDiff(it.date, today)
  const day = dd === 0 ? 'Today' : dd === 1 ? 'Tomorrow' : dd > 1 && dd < 7 ? wdL(it.date) : niceDay(it.date)
  if (it.s == null) return `${day}, all day`
  let t = `${day}, ${fmtH(it.s, hour12)}`
  if (it.startMs != null && it.startMs > now) {
    const m = Math.round((it.startMs - now) / 60000)
    if (dd <= 0 && m < 24 * 60) t += ` · in ${durWords(m)}`
    else if (dd >= 7) t += ` · in ${dd} days`
  }
  return t
}

export function rangeWords(it, hour12 = true) {
  if (it.s == null) return 'All day'
  return it.e != null ? `${fmtH(it.s, hour12)} to ${fmtH(it.e, hour12)}` : fmtH(it.s, hour12)
}

export function dateRange(trip) {
  const a = trip.start_date, b = trip.end_date
  if (!a) return 'No dates yet'
  if (!b || b === a) return `${monS(a)} ${dnum(a)}`
  return `${monS(a)} ${dnum(a)} to ${monS(b) === monS(a) ? '' : monS(b) + ' '}${dnum(b)}`
}
