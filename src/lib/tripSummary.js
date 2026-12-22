// What a trip card on the Trips page needs: what is next for me, and how many
// things need sorting out. Loads a trip's plan data once and reuses the plan logic.
import { collection, query, where, getDocs } from './store'
import { db } from './firebase'
import { normalizeLegs, normalizeAccommodations } from './travel'
import { buildItems, nextUp, sortOut, isoDay } from './plan'
import { canSeeEvent, filterTravel } from './observerScope'

export async function loadTripSummary(trip, userId, scopes) {
  const q = name => getDocs(query(collection(db, name), where('trip_id', '==', trip.id)))
  const [evSnap, legSnap, accSnap, detSnap] = await Promise.all([q('itinerary_events'), q('trip_legs'), q('trip_accommodations'), q('travel_details')])
  let events = evSnap.docs.map(d => ({ id: d.id, ...d.data() }))
  let travel = {
    travelDetails: detSnap.docs.map(d => ({ _docId: d.id, id: d.id, ...d.data() })),
    sharedLegs: legSnap.docs.map(d => ({ id: d.id, ...d.data() })),
    sharedAccoms: accSnap.docs.map(d => ({ id: d.id, ...d.data() })),
  }
  const observer = !!scopes
  if (observer) {
    events = events.filter(e => canSeeEvent(scopes, e))
    travel = filterTravel(travel, scopes)
  }
  // Only my own id is known here, which is all "mine or open" needs.
  const members = [{ id: userId }]
  const legs = normalizeLegs({ legacyDetails: travel.travelDetails, sharedLegs: travel.sharedLegs, members })
  const accoms = normalizeAccommodations({ legacyDetails: travel.travelDetails, sharedAccoms: travel.sharedAccoms, members })
  const items = buildItems({ trip, events, legs, accoms, members })
  const now = Date.now()
  return {
    next: nextUp(items, userId, observer, now),
    sortCount: sortOut({ trip, items, accoms, meId: userId, observer, now, today: isoDay(new Date(now)) }).length,
    count: items.length,
  }
}
