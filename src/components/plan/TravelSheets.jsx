import { useState } from 'react'
import {
  AirplaneTilt, Train, Bus, Car, Boat, Subway, Taxi, PersonSimpleWalk, DotsThreeCircle, Check, Trash, Bed,
} from '@phosphor-icons/react'
import Sheet from '../../ui/Sheet'
import { TextField, Chips } from '../../ui/Fields'
import TzSelect from '../../ui/TzSelect'
import { useToast } from '../../ui/useToast'
import { wallClockToInstant } from '../../lib/timezones'
import {
  TRANSPORT, BLANK_LEG, BLANK_STAY, legToForm, stayToForm, saveLeg, saveStay, deleteLeg, deleteStay,
} from '../../lib/travelWrite'

const T_ICON = {
  flight: AirplaneTilt, train: Train, bus: Bus, car: Car, ferry: Boat, subway: Subway,
  taxi: Taxi, walk: PersonSimpleWalk, other: DotsThreeCircle,
}

// "Who is on this" picker: Everyone shortcut plus one chip per traveler.
function WhoPicker({ members, value, onChange, error }) {
  const all = members.map(m => m.id)
  const isAll = value.length === all.length && all.length > 0
  return (
    <div className="hx-fld">
      <Chips label="Who is on this?" multi value={value} onChange={onChange} error={error}
        options={[{ value: '__all', label: 'Everyone', icon: isAll ? <Check className="hx-ic hx-s" weight="bold" /> : null },
          ...members.map(m => ({ value: m.id, label: m.full_name?.split(' ')[0] || 'Traveler' }))]}
      />
    </div>
  )
}
function pickWho(members, prev, next) {
  if (next.includes('__all') && !prev.includes('__all')) {
    const all = members.map(m => m.id)
    return prev.length === all.length ? [] : all
  }
  return next.filter(x => x !== '__all')
}

// ── Flight or transport ───────────────────────────────────────────────────────
export function LegSheet({ tripId, trip, user, members, leg = null, preTravelers, travelDetails = [], onClose, onSaved }) {
  const toast = useToast()
  const editing = !!leg
  const [form, setForm] = useState(() => leg ? legToForm(leg) : {
    ...BLANK_LEG, depart_tz: trip?.timezone || '', arrive_tz: trip?.timezone || '',
    traveler_ids: preTravelers || (user?.id ? [user.id] : []),
  })
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [confirm, setConfirm] = useState(false)
  const set = p => setForm(f => ({ ...f, ...p }))

  const whoErr = !form.traveler_ids.length ? 'Choose at least one traveler.' : ''
  let timeErr = ''
  if (form.depart_at && form.arrive_at) {
    const a = wallClockToInstant(form.depart_at, form.depart_tz)
    const b = wallClockToInstant(form.arrive_at, form.arrive_tz || form.depart_tz)
    if (a && b && b < a) timeErr = 'This arrives before it departs. Move the arrival later.'
  }
  const bad = whoErr || timeErr
  const numberLabel = form.transport === 'flight' ? 'Flight number' : form.transport === 'train' ? 'Train number' : 'Route or line'
  const hasNumber = ['flight', 'train', 'bus', 'ferry', 'subway'].includes(form.transport)

  async function save(e) {
    e.preventDefault(); setTouched(true)
    if (bad || saving) return
    setSaving(true); setErr('')
    try {
      await saveLeg({ tripId, user, target: leg, form, travelDetails })
      toast(editing ? 'Saved' : 'Added to the plan'); onSaved?.(); onClose()
    } catch { setErr('Could not save. Check your connection and try again.'); setSaving(false) }
  }
  async function remove() {
    setSaving(true)
    try { await deleteLeg({ leg, travelDetails }); toast('Deleted'); onSaved?.(); onClose() }
    catch { setErr('Could not delete. Try again.'); setSaving(false); setConfirm(false) }
  }

  if (confirm) return (
    <Sheet title="Delete this trip leg?" onClose={() => setConfirm(false)}>
      <p className="hx-muted" style={{ marginTop: 12 }}>{form.from || 'This leg'} to {form.to || 'its destination'} will be removed for everyone on it.</p>
      <div className="hx-acts">
        <button type="button" className="hx-btn hx-pri" style={{ background: 'var(--ember)' }} data-focus disabled={saving} onClick={remove}>
          <Trash className="hx-ic" weight="bold" />{saving ? 'Deleting…' : 'Delete leg'}
        </button>
        <button type="button" className="hx-btn hx-sec" onClick={() => setConfirm(false)}>Keep it</button>
      </div>
    </Sheet>
  )

  return (
    <Sheet title={editing ? 'Edit flight or transport' : 'Add flight or transport'} subtitle="Attach it to one or more travelers." onClose={onClose}>
      <form onSubmit={save} noValidate>
        <Chips label="How are they getting there?" value={form.transport} onChange={v => set({ transport: v })}
          options={TRANSPORT.map(t => { const I = T_ICON[t.value]; return { value: t.value, label: t.label, icon: <I className="hx-ic" weight="bold" /> } })} />
        <div className="hx-two">
          <TextField label="From" value={form.from} data-focus placeholder="City, airport or station" onChange={e => set({ from: e.target.value })} />
          <TextField label="To" value={form.to} placeholder="City, airport or station" onChange={e => set({ to: e.target.value })} />
        </div>
        {hasNumber && <TextField label={numberLabel} value={form.number} placeholder={form.transport === 'flight' ? 'BA123' : form.transport === 'train' ? 'ICE 607' : 'Line 4'}
          onChange={e => set({ number: e.target.value })} />}
        <div className="hx-two">
          <TextField label="Departs" type="datetime-local" value={form.depart_at}
            onChange={e => { const v = e.target.value; setForm(f => ({ ...f, depart_at: v, arrive_at: f.arrive_at || v })) }} />
          <TextField label="Arrives" type="datetime-local" value={form.arrive_at} onChange={e => set({ arrive_at: e.target.value })}
            error={touched || (form.depart_at && form.arrive_at) ? timeErr : ''} />
        </div>
        <div className="hx-two">
          <TzSelect label="Departure timezone" value={form.depart_tz} onChange={v => set({ depart_tz: v })} />
          <TzSelect label="Arrival timezone" value={form.arrive_tz || form.depart_tz} onChange={v => set({ arrive_tz: v })} />
        </div>
        <WhoPicker members={members} value={form.traveler_ids} onChange={v => set({ traveler_ids: pickWho(members, form.traveler_ids, v) })} error={touched ? whoErr : ''} />
        <TextField label="Notes (optional)" value={form.notes} placeholder="Seat, booking ref, terminal" onChange={e => set({ notes: e.target.value })} />
        {err && <p className="hx-err" role="alert">{err}</p>}
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add to plan'}</button>
          <button type="button" className="hx-btn hx-sec" onClick={onClose}>Cancel</button>
        </div>
        {editing && <button type="button" className="hx-link hx-danger" onClick={() => setConfirm(true)}><Trash className="hx-ic hx-s" weight="bold" />Delete this leg</button>}
      </form>
    </Sheet>
  )
}

// ── Stay ──────────────────────────────────────────────────────────────────────
export function StaySheet({ tripId, trip, user, members, accom = null, preTravelers, preDate, onClose, onSaved }) {
  const toast = useToast()
  const editing = !!accom
  const [form, setForm] = useState(() => accom ? stayToForm(accom) : {
    ...BLANK_STAY, traveler_ids: preTravelers || (user?.id ? [user.id] : []),
    check_in: preDate || trip?.start_date || '', check_out: trip?.end_date || '',
  })
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [confirm, setConfirm] = useState(false)
  const set = p => setForm(f => ({ ...f, ...p }))

  const whoErr = !form.traveler_ids.length ? 'Choose at least one traveler.' : ''
  const nameErr = !form.name.trim() && !form.address.trim() ? 'Add a name or an address.' : ''
  let dateErr = ''
  if (form.check_in && form.check_out) {
    const a = `${form.check_in}T${form.check_in_time || '16:00'}`
    const b = `${form.check_out}T${form.check_out_time || '11:00'}`
    if (b <= a) dateErr = 'Check-out must be after check-in. Move the check-out later.'
  }

  async function save(e) {
    e.preventDefault(); setTouched(true)
    if (whoErr || nameErr || dateErr || saving) return
    setSaving(true); setErr('')
    try {
      await saveStay({ tripId, user, target: accom, form })
      toast(editing ? 'Saved' : 'Added to the plan'); onSaved?.(); onClose()
    } catch { setErr('Could not save. Check your connection and try again.'); setSaving(false) }
  }
  async function remove() {
    setSaving(true)
    try { await deleteStay({ accom }); toast('Deleted'); onSaved?.(); onClose() }
    catch { setErr('Could not delete. Try again.'); setSaving(false); setConfirm(false) }
  }

  if (confirm) return (
    <Sheet title="Delete this stay?" onClose={() => setConfirm(false)}>
      <p className="hx-muted" style={{ marginTop: 12 }}>{form.name || 'This stay'} will be removed for everyone on it.</p>
      <div className="hx-acts">
        <button type="button" className="hx-btn hx-pri" style={{ background: 'var(--ember)' }} data-focus disabled={saving} onClick={remove}>
          <Trash className="hx-ic" weight="bold" />{saving ? 'Deleting…' : 'Delete stay'}
        </button>
        <button type="button" className="hx-btn hx-sec" onClick={() => setConfirm(false)}>Keep it</button>
      </div>
    </Sheet>
  )

  return (
    <Sheet title={editing ? 'Edit stay' : 'Add a stay'} subtitle="One stay can be shared. A traveler can have many." onClose={onClose}>
      <form onSubmit={save} noValidate>
        <TextField label="Name" value={form.name} data-focus placeholder="Hotel or rental name" onChange={e => set({ name: e.target.value })} error={touched ? nameErr : ''} />
        <TextField label="Address" value={form.address} placeholder="Full address" onChange={e => set({ address: e.target.value })} />
        <div className="hx-two">
          <TextField label="Check-in date" type="date" value={form.check_in} onChange={e => set({ check_in: e.target.value })} />
          <TextField label="Check-in time" type="time" value={form.check_in_time} onChange={e => set({ check_in_time: e.target.value })} />
        </div>
        <div className="hx-two">
          <TextField label="Check-out date" type="date" value={form.check_out} min={form.check_in || undefined} onChange={e => set({ check_out: e.target.value })} error={dateErr} />
          <TextField label="Check-out time" type="time" value={form.check_out_time} onChange={e => set({ check_out_time: e.target.value })} />
        </div>
        <p className="hx-why">Left blank, check-in is 4 PM and check-out is 11 AM.</p>
        <WhoPicker members={members} value={form.traveler_ids} onChange={v => set({ traveler_ids: pickWho(members, form.traveler_ids, v) })} error={touched ? whoErr : ''} />
        <TextField label="Notes (optional)" value={form.notes} placeholder="Booking ref, host contact" onChange={e => set({ notes: e.target.value })} />
        {err && <p className="hx-err" role="alert">{err}</p>}
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={saving}><Bed className="hx-ic" weight="bold" />{saving ? 'Saving…' : editing ? 'Save changes' : 'Add stay'}</button>
          <button type="button" className="hx-btn hx-sec" onClick={onClose}>Cancel</button>
        </div>
        {editing && <button type="button" className="hx-link hx-danger" onClick={() => setConfirm(true)}><Trash className="hx-ic hx-s" weight="bold" />Delete this stay</button>}
      </form>
    </Sheet>
  )
}
