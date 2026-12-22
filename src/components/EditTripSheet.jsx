import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  doc, updateDoc, deleteDoc, collection, query, where, getDocs,
  serverTimestamp,
} from '../lib/store'
import { db } from '../lib/firebase'
import { logActivity, fieldDiff } from '../lib/activity'
import { geocodeCity } from '../lib/weather'
import { Check, Trash, Warning } from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import TzSelect from '../ui/TzSelect'
import EmojiPicker from '../ui/EmojiPicker'
import { TextField } from '../ui/Fields'
import { useToast } from '../ui/useToast'
import { nearestTimezone } from '../lib/timezones'

const TRIP_FIELDS = [
  { key: 'name',        label: 'Name' },
  { key: 'destination', label: 'Destination' },
  { key: 'start_date',  label: 'Start date' },
  { key: 'end_date',    label: 'End date' },
  { key: 'cover_emoji', label: 'Emoji' },
  { key: 'timezone',    label: 'Timezone' },
]

export default function EditTripSheet({ trip, currentUser, onClose, onSaved }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [form, setForm] = useState({
    name:         trip.name        || '',
    destination:  trip.destination || '',
    start_date:   trip.start_date  || '',
    end_date:     trip.end_date    || '',
    cover_emoji:  trip.cover_emoji || '✈️',
    timezone:     trip.timezone    || nearestTimezone(null),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [touched, setTouched] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const set = patch => setForm(f => ({ ...f, ...patch }))

  const nameErr = !form.name.trim() ? 'Give the trip a name.' : ''
  const destErr = !form.destination.trim() ? 'Add a destination.' : ''
  const endErr = form.start_date && form.end_date && form.end_date < form.start_date
    ? 'The trip cannot end before it starts. Move the end date later.' : ''
  const why = nameErr || destErr || endErr

  async function handleSave(e) {
    e.preventDefault()
    setTouched(true)
    if (why || saving) return
    setSaving(true); setError('')
    try {
      let lat = trip.lat, lon = trip.lon
      if (form.destination.trim() !== (trip.destination || '').trim()) {
        const geo = await geocodeCity(form.destination)
        if (geo) { lat = geo.lat; lon = geo.lon }
      }
      const after = {
        name:        form.name,
        destination: form.destination,
        start_date:  form.start_date  || null,
        end_date:    form.end_date    || null,
        cover_emoji: form.cover_emoji,
        timezone:    form.timezone    || null,
      }
      await updateDoc(doc(db, 'trips', trip.id), { ...after, lat, lon, updated_at: serverTimestamp() })
      const { lines, prev } = fieldDiff(trip, after, TRIP_FIELDS)
      if (lines.length) {
        await logActivity(trip.id, currentUser, {
          action: 'update', entity: 'trip',
          summary: 'Updated trip details',
          details: lines,
          undo: { ops: [{ op: 'update', collection: 'trips', docId: trip.id, data: prev }] },
        })
      }
      toast('Trip saved')
      onSaved()
      onClose()
    } catch (err) {
      console.error(err)
      setError('The changes did not save. Check your connection and try again.')
      setSaving(false)
    }
  }

  // Cascade-delete the trip plus the bits whose rules let us reach across users:
  // trip_members, date_polls (and their availability docs). Per-user content
  // (events, polls, photos, legs, accoms) becomes invisible orphans because
  // every list query in the app filters by trip_id.
  async function handleDelete() {
    setDeleting(true)
    try {
      const [memSnap, datePollSnap, dateAvailSnap] = await Promise.all([
        getDocs(query(collection(db, 'trip_members'),      where('trip_id', '==', trip.id))),
        getDocs(query(collection(db, 'date_polls'),        where('trip_id', '==', trip.id))),
        getDocs(query(collection(db, 'date_availability'), where('trip_id', '==', trip.id))),
      ])
      await Promise.all([
        ...memSnap.docs.map(d       => deleteDoc(d.ref)),
        ...dateAvailSnap.docs.map(d => deleteDoc(d.ref)),
        ...datePollSnap.docs.map(d  => deleteDoc(d.ref)),
      ])
      await deleteDoc(doc(db, 'trips', trip.id))
      navigate('/')
    } catch (e) {
      setError(e.message?.replace('Firebase: ', '') || 'Could not delete trip.')
      setDeleting(false)
      setShowDelete(false)
    }
  }

  if (showDelete) {
    return <DeleteTripSheet tripName={trip.name} deleting={deleting} onCancel={() => setShowDelete(false)} onConfirm={handleDelete} />
  }

  return (
    <Sheet title="Edit trip" onClose={onClose}>
      <form onSubmit={handleSave} noValidate>
        <TextField label="Trip name" value={form.name} onChange={e => set({ name: e.target.value })}
          placeholder="e.g. Summer in Japan" data-focus autoComplete="off" error={touched ? nameErr : ''} />
        <TextField label="Destination" value={form.destination} onChange={e => set({ destination: e.target.value })}
          placeholder="City or country" autoComplete="off" error={touched ? destErr : ''}
          hint="Changing it updates the weather and the map link." />
        <div className="hx-two">
          <TextField label="Starts" type="date" value={form.start_date} onChange={e => set({ start_date: e.target.value })} />
          <TextField label="Ends" type="date" value={form.end_date} min={form.start_date || undefined} onChange={e => set({ end_date: e.target.value })} error={endErr} />
        </div>
        <TzSelect label="Destination timezone" value={form.timezone} onChange={v => set({ timezone: v })}
          hint="Times you add are read in this zone unless an event says otherwise." />
        <EmojiPicker value={form.cover_emoji} onChange={v => set({ cover_emoji: v })} />
        {error && <p className="hx-err" role="alert">{error}</p>}
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={saving || (touched && !!why)}>
            <Check className="hx-ic" weight="bold" />{saving ? 'Saving…' : 'Save changes'}
          </button>
          <button type="button" className="hx-btn hx-sec" onClick={onClose}>Cancel</button>
        </div>
        {touched && why && <p className="hx-why" role="status">{why}</p>}

        {/* Any traveler on the trip can delete it. */}
        <div className="hx-hr" />
        <h3 className="hx-sh hx-sm" style={{ color: 'var(--ember)' }}>Danger zone</h3>
        <p className="hx-muted" style={{ marginTop: 4 }}>Deleting removes the trip for everyone.</p>
        <button type="button" className="hx-danger" style={{ marginTop: 6 }} onClick={() => setShowDelete(true)}>
          <Trash className="hx-ic hx-s" weight="bold" style={{ display: 'inline', verticalAlign: '-4px', marginRight: 6 }} />Delete this trip
        </button>
      </form>
    </Sheet>
  )
}

function DeleteTripSheet({ tripName, deleting, onCancel, onConfirm }) {
  const [confirmText, setConfirmText] = useState('')
  const armed = confirmText.trim().toLowerCase() === (tripName || '').trim().toLowerCase()
  return (
    <Sheet title="Delete trip" subtitle="This cannot be undone." onClose={onCancel}>
      <p className="hx-warnTxt" style={{ marginTop: 14 }}><Warning className="hx-ic hx-s" weight="bold" /> The trip, all members, and date polls will be deleted permanently. Everyone in this trip will lose access immediately.</p>
      <TextField label={`Type “${tripName}” to confirm`} value={confirmText} onChange={e => setConfirmText(e.target.value)}
        placeholder={tripName} data-focus autoComplete="off"
        hint={armed ? '' : 'The delete button stays off until the name matches.'} />
      <div className="hx-acts">
        <button type="button" className="hx-btn hx-pri" style={{ background: armed && !deleting ? 'var(--ember)' : undefined }} disabled={!armed || deleting} onClick={onConfirm}>
          <Trash className="hx-ic" weight="bold" />{deleting ? 'Deleting…' : 'Delete trip'}
        </button>
        <button type="button" className="hx-btn hx-sec" onClick={onCancel}>Keep it</button>
      </div>
    </Sheet>
  )
}
