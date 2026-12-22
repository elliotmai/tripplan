import { collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from './store'
import { db } from './firebase'
import { SOURCES } from './travel'

// Writes for flights/transport legs and stays. Shared docs live in trip_legs and
// trip_accommodations; legacy per-user travel_details are migrated on first edit.

export const TRANSPORT = [
  { value: 'flight', label: 'Flight' }, { value: 'train', label: 'Train' }, { value: 'bus', label: 'Bus' },
  { value: 'car', label: 'Car' }, { value: 'ferry', label: 'Ferry' }, { value: 'subway', label: 'Subway' },
  { value: 'taxi', label: 'Taxi' }, { value: 'walk', label: 'Walking' }, { value: 'other', label: 'Other' },
]

export const BLANK_LEG = {
  transport: 'flight', number: '', from: '', to: '', depart_at: '', arrive_at: '',
  depart_tz: '', arrive_tz: '', notes: '', traveler_ids: [],
}
export const BLANK_STAY = {
  name: '', address: '', check_in: '', check_in_time: '', check_out: '', check_out_time: '', notes: '', traveler_ids: [],
}

export function legToForm(leg) {
  return {
    transport: leg.transport || 'flight', number: leg.number || '', from: leg.from || '', to: leg.to || '',
    depart_at: leg.depart_at || '', arrive_at: leg.arrive_at || '', depart_tz: leg.depart_tz || '',
    arrive_tz: leg.arrive_tz || '', notes: leg.notes || '', traveler_ids: leg.traveler_ids || [],
  }
}
export function stayToForm(a) {
  return {
    name: a.name || '', address: a.address || '', check_in: a.check_in || '', check_in_time: a.check_in_time || '',
    check_out: a.check_out || '', check_out_time: a.check_out_time || '', notes: a.notes || '', traveler_ids: a.traveler_ids || [],
  }
}

async function stripLegacyLeg(travelDetails, docId, idx) {
  const detail = travelDetails.find(d => d._docId === docId)
  if (!detail) return
  const remaining = (detail.legs || []).filter((_, i) => i !== idx)
  await updateDoc(doc(db, 'travel_details', docId), { legs: remaining, updated_at: serverTimestamp() })
}
async function clearLegacyAccom(docId) {
  await updateDoc(doc(db, 'travel_details', docId), { accommodation: '', accommodation_address: '', updated_at: serverTimestamp() })
}

export async function saveLeg({ tripId, user, target, form, travelDetails = [] }) {
  const payload = {
    trip_id: tripId, traveler_ids: form.traveler_ids, transport: form.transport, number: form.number || '',
    from: form.from || '', to: form.to || '', depart_at: form.depart_at || '', arrive_at: form.arrive_at || '',
    depart_tz: form.depart_tz || '', arrive_tz: form.arrive_tz || '', notes: form.notes || '', updated_at: serverTimestamp(),
  }
  const fresh = () => addDoc(collection(db, 'trip_legs'), { ...payload, created_by: user.id, created_at: serverTimestamp() })
  if (!target) await fresh()
  else if (target._source === SOURCES.SHARED) await updateDoc(doc(db, 'trip_legs', target._docId), payload)
  else if (target._source === SOURCES.LEGACY) { await fresh(); await stripLegacyLeg(travelDetails, target._legacyDocId, target._legacyIdx) }
}

export async function saveStay({ tripId, user, target, form }) {
  const payload = {
    trip_id: tripId, traveler_ids: form.traveler_ids, name: form.name || '', address: form.address || '',
    check_in: form.check_in || '', check_in_time: form.check_in_time || '',
    check_out: form.check_out || '', check_out_time: form.check_out_time || '', notes: form.notes || '', updated_at: serverTimestamp(),
  }
  const fresh = () => addDoc(collection(db, 'trip_accommodations'), { ...payload, created_by: user.id, created_at: serverTimestamp() })
  if (!target) await fresh()
  else if (target._source === SOURCES.SHARED) await updateDoc(doc(db, 'trip_accommodations', target._docId), payload)
  else if (target._source === SOURCES.LEGACY) { await fresh(); await clearLegacyAccom(target._legacyDocId) }
}

export async function deleteLeg({ leg, travelDetails = [] }) {
  if (leg._source === SOURCES.SHARED) await deleteDoc(doc(db, 'trip_legs', leg._docId))
  else if (leg._source === SOURCES.LEGACY) await stripLegacyLeg(travelDetails, leg._legacyDocId, leg._legacyIdx)
}
export async function deleteStay({ accom }) {
  if (accom._source === SOURCES.SHARED) await deleteDoc(doc(db, 'trip_accommodations', accom._docId))
  else if (accom._source === SOURCES.LEGACY) await clearLegacyAccom(accom._legacyDocId)
}

// Anyone on the trip may change shared travel; legacy entries only by their owner.
export function canEditTravel(item, user, readOnly) {
  if (readOnly || !item) return false
  if (item._source === SOURCES.SHARED) return !!user?.id
  if (item._source === SOURCES.LEGACY) return item._legacyOwnerId === user?.id
  return false
}
