import { useState } from 'react'
import { collection, addDoc, serverTimestamp } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { geocodeCity } from '../lib/weather'
import { Plus } from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import TzSelect from '../ui/TzSelect'
import { TextField } from '../ui/Fields'
import EmojiPicker from '../ui/EmojiPicker'
import { nearestTimezone, localTimezone } from '../lib/timezones'


export default function NewTripModal({ onClose, onCreated }) {
  const { user } = useAuth()
  const [form, setForm] = useState({
    name: '', destination: '', start_date: '', end_date: '',
    cover_emoji: '✈️',
    timezone: nearestTimezone(localTimezone()),
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = patch => setForm(f => ({ ...f, ...patch }))

  const dest = form.destination.trim()
  const why = !dest ? 'Add a destination to start the trip.' : ''

  // The end date follows the start date: picking a start after the end moves the end up.
  function setStart(v) { set({ start_date: v, end_date: form.end_date && v && form.end_date < v ? v : form.end_date }) }
  function setEnd(v) { set({ end_date: v }) }
  const endBad = form.start_date && form.end_date && form.end_date < form.start_date ? 'The trip cannot end before it starts.' : ''

  async function handleCreate(e) {
    e.preventDefault()
    if (why || endBad || saving) return
    const name = form.name.trim() || `Trip to ${dest}`
    setSaving(true); setError('')
    try {
      const geo = await geocodeCity(form.destination)
      const tripRef = await addDoc(collection(db, 'trips'), {
        name,
        destination: form.destination.trim(),
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        cover_emoji: form.cover_emoji,
        timezone: form.timezone || null,
        lat: geo?.lat || null,
        lon: geo?.lon || null,
        created_by: user.id,
        created_at: serverTimestamp(),
      })
      await addDoc(collection(db, 'trip_members'), {
        trip_id: tripRef.id, user_id: user.id, role: 'owner', created_at: serverTimestamp(),
      })
      onCreated(); onClose()
    } catch (err) {
      console.error(err)
      setError('The trip did not save. Check your connection and try again.')
      setSaving(false)
    }
  }

  return (
    <Sheet title="New trip" onClose={onClose}>
      <form onSubmit={handleCreate} noValidate>
        <TextField label="Where to?" value={form.destination} onChange={e => set({ destination: e.target.value })}
          placeholder="City or country" data-focus autoComplete="off" />
        <TextField label="Trip name (optional)" value={form.name} onChange={e => set({ name: e.target.value })}
          placeholder={dest ? `Trip to ${dest}` : 'Left blank, we use Trip to your destination'} autoComplete="off" />
        <div className="hx-two">
          <TextField label="Starts" type="date" value={form.start_date} onChange={e => setStart(e.target.value)} />
          <TextField label="Ends" type="date" value={form.end_date} min={form.start_date || undefined} onChange={e => setEnd(e.target.value)} error={endBad} />
        </div>
        <p className="hx-why">Dates are optional. You can pick them together later.</p>
        <details className="hx-help">
          <summary>Customize: timezone and cover</summary>
          <TzSelect value={form.timezone} onChange={v => set({ timezone: v })} hint="Times you add are read in this zone unless an event says otherwise." />
          <EmojiPicker value={form.cover_emoji} onChange={v => set({ cover_emoji: v })} />
        </details>
        {error && <p className="hx-err" role="alert">{error}</p>}
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={!!why || !!endBad || saving}>
            <Plus className="hx-ic" weight="bold" />{saving ? 'Creating…' : 'Create trip'}
          </button>
          <button type="button" className="hx-btn hx-sec" onClick={onClose}>Cancel</button>
        </div>
        {why && <p className="hx-why" role="status">{why}</p>}
      </form>
    </Sheet>
  )
}
