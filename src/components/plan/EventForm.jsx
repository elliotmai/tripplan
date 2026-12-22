import { useState } from 'react'
import { Plus, Check, Trash } from '@phosphor-icons/react'
import Sheet from '../../ui/Sheet'
import TzSelect from '../../ui/TzSelect'
import { TextField, Chips } from '../../ui/Fields'
import { EVENT_TYPES } from './eventTypes'
import { parseAssigned, serializeAssigned } from '../../lib/plan'
import { localTimezone } from '../../lib/timezones'

const BOOKING = [
  { value: 'none', label: 'Not needed' },
  { value: 'needs', label: 'Needs booking' },
  { value: 'booked', label: 'Booked' },
]

// Add or edit one event: every field the app stores for it.
export default function EventForm({ trip, members, initial, pre = {}, saving, onSave, onCancel }) {
  const isNew = !initial
  const allIds = members.map(m => m.id)
  const asg = parseAssigned(initial?.assigned_to, allIds)
  const [title, setTitle] = useState(initial?.title || pre.title || '')
  const [type, setType] = useState(initial?.type || 'activity')
  const [date, setDate] = useState(initial?.date || pre.date || trip.start_date || '')
  const [time, setTime] = useState(initial?.time || pre.time || '')
  const [endTime, setEndTime] = useState(initial?.end_time || pre.end_time || '')
  const [location, setLocation] = useState(initial?.location || '')
  const [wm, setWm] = useState(isNew ? 'none' : asg.assignAll ? 'all' : asg.assignees.length ? 'pick' : 'none')
  const [pick, setPick] = useState(asg.assignees)
  const [booking, setBooking] = useState(initial?.booked === true ? 'booked' : initial?.booked === false ? 'needs' : 'none')
  const [bnote, setBnote] = useState(initial?.bookedNote || '')
  const [tz, setTz] = useState(initial?.timezone || trip.timezone || localTimezone() || '')
  const [notes, setNotes] = useState(initial?.notes || '')
  const [touched, setTouched] = useState(false)

  let timeErr = ''
  if (endTime && !time) timeErr = 'Add a start time too, or clear the end.'
  else if (endTime && time && endTime <= time) timeErr = 'The end must be after the start. Move the end later or clear it.'
  const pickErr = wm === 'pick' && !pick.length ? 'Pick at least one person, or choose No one yet.' : ''
  const why = !title.trim() ? 'Give it a name to add it.' : !date ? 'Choose a date.' : timeErr || pickErr
  const ok = !why

  function submit(e) {
    e.preventDefault()
    setTouched(true)
    if (!ok || saving) return
    const everyone = wm === 'all' || (wm === 'pick' && pick.length === allIds.length && allIds.length > 0)
    onSave({
      title: title.trim(), type, date,
      time: time || null, end_time: time ? endTime || null : null,
      location: location.trim() || null, notes: notes.trim() || null,
      assigned_to: serializeAssigned(everyone, wm === 'pick' ? pick : []),
      timezone: tz || trip.timezone || localTimezone() || null,
      booked: booking === 'booked' ? true : booking === 'needs' ? false : null,
      bookedNote: booking === 'booked' ? bnote.trim() || null : null,
    })
  }

  return (
    <Sheet title={isNew ? 'Add an event' : 'Edit event'} onClose={onCancel}>
      <form onSubmit={submit} noValidate>
        <TextField label="What is it?" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Dinner at Ramiro" data-focus autoComplete="off" />
        <Chips label="Type" value={type} onChange={setType}
          options={EVENT_TYPES.map(t => ({ value: t.value, label: t.label, icon: <t.Icon className="hx-ic" weight="bold" /> }))} />
        <TextField label="Date" type="date" value={date} onChange={e => setDate(e.target.value)} />
        <div className="hx-two">
          <TextField label="Starts" type="time" value={time} onChange={e => setTime(e.target.value)} hint="Leave empty for an all-day note." />
          <TextField label="Ends" type="time" value={endTime} onChange={e => setEndTime(e.target.value)} error={touched || endTime ? timeErr : ''} />
        </div>
        <TextField label="Where" value={location} onChange={e => setLocation(e.target.value)} placeholder="Place or address" autoComplete="off" />
        <Chips label="Who is it for" value={wm} onChange={setWm}
          options={[{ value: 'all', label: 'Everyone' }, { value: 'none', label: 'No one yet' }, { value: 'pick', label: 'Pick people' }]}
          hint="Everyone can see it. Events for no one yet are open for anyone to take." />
        {wm === 'pick' && (
          <Chips value={pick} onChange={setPick} multi error={touched ? pickErr : ''}
            options={members.map(m => ({ value: m.id, label: m.full_name?.split(' ')[0] || 'Traveler' }))} />
        )}
        <Chips label="Booking" value={booking} onChange={setBooking} options={BOOKING} />
        {booking === 'booked' && (
          <TextField label="Booking note" value={bnote} onChange={e => setBnote(e.target.value)} placeholder="Confirmation number or who booked" hint="Optional." />
        )}
        <details className="hx-help" open={!!notes || (tz && tz !== trip.timezone)}>
          <summary>More: timezone and notes</summary>
          <TzSelect value={tz} onChange={setTz} />
          <TextField label="Notes" area value={notes} onChange={e => setNotes(e.target.value)} hint="Anything the group should know." />
        </details>
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={!ok || saving}>
            {isNew ? <Plus className="hx-ic" weight="bold" /> : <Check className="hx-ic" weight="bold" />}
            {saving ? 'Saving…' : isNew ? 'Add event' : 'Save changes'}
          </button>
          <button type="button" className="hx-btn hx-sec" onClick={onCancel}>Cancel</button>
        </div>
        {!ok && <p className="hx-why" role="status">{why}</p>}
      </form>
    </Sheet>
  )
}

export function ConfirmDelete({ title, body, busy, onConfirm, onCancel }) {
  return (
    <Sheet title={title} onClose={onCancel}>
      <p className="hx-muted" style={{ marginTop: 12 }}>{body}</p>
      <div className="hx-acts">
        <button type="button" className="hx-btn hx-pri" style={{ background: 'var(--ember)' }} disabled={busy} onClick={onConfirm} data-focus>
          <Trash className="hx-ic" weight="bold" />{busy ? 'Deleting…' : 'Delete'}
        </button>
        <button type="button" className="hx-btn hx-sec" onClick={onCancel}>Keep it</button>
      </div>
    </Sheet>
  )
}
