import { useState, useEffect } from 'react'
import { collection, query, where, getDocs } from '../lib/store'
import { db } from '../lib/firebase'
import { Check } from '@phosphor-icons/react'
import { Seg, Chips } from '../ui/Fields'
import { normalizeScope, legKey, stayKey } from '../lib/observerScope'

const MODES = [
  { id: 'all', label: 'All' },
  { id: 'people', label: 'By person' },
  { id: 'items', label: 'Pick' },
  { id: 'none', label: 'None' },
]

const firstName = n => (n || '').split(' ')[0] || 'Unknown'

function legLabel(leg) {
  const route = [leg.from, leg.to].filter(Boolean).join(' → ') || 'Leg'
  const when = leg.depart_at ? leg.depart_at.slice(5, 10).replace('-', '/') : ''
  return [leg.number, route, when].filter(Boolean).join(' · ')
}

function stayLabel(accom) {
  const when = accom.check_in ? accom.check_in.slice(5).replace('-', '/') : ''
  return ['Stay: ' + (accom.name || accom.address || 'Stay'), when].filter(Boolean).join(' · ')
}

function eventLabel(e) {
  const when = e.date ? e.date.slice(5).replace('-', '/') : ''
  return [e.title || 'Event', when, e.time].filter(Boolean).join(' · ')
}

function AreaPicker({ title, area, onChange, members, items, emptyText }) {
  const toggle = id => onChange({ ...area, ids: area.ids.includes(id) ? area.ids.filter(x => x !== id) : [...area.ids, id] })
  return (
    <div className="hx-scopeBox">
      <h3 className="hx-sh hx-sm" style={{ marginTop: 0 }}>{title}</h3>
      <Seg label={`${title} sharing`} value={area.mode} options={MODES.map(m => ({ value: m.id, label: m.label }))}
        onChange={v => onChange({ mode: v, ids: v === area.mode ? area.ids : [] })} />
      {area.mode === 'people' && (
        <Chips multi label="Whose?" value={area.ids} onChange={ids => onChange({ ...area, ids })}
          options={members.map(m => ({ value: m.id, label: firstName(m.full_name) }))} />
      )}
      {area.mode === 'items' && (
        items == null
          ? <p className="hx-muted">Loading…</p>
          : items.length === 0
            ? <p className="hx-muted">{emptyText}</p>
            : (
              <div className="hx-pickList" style={{ maxHeight: 240, overflowY: 'auto' }}>
                {items.map(it => (
                  <label key={it.key}>
                    <input type="checkbox" checked={area.ids.includes(it.key)} onChange={() => toggle(it.key)} />
                    <span>{it.label}</span>
                  </label>
                ))}
              </div>
            )
      )}
    </div>
  )
}

// Edit what one observer can see. `legs` / `accoms` are the normalized lists
// from lib/travel.js; events are loaded here on demand.
export default function ObserverScopeEditor({ tripId, scope, members, legs = [], accoms = [], onSave, onCancel }) {
  const [draft, setDraft] = useState(() => normalizeScope(scope))
  const [events, setEvents] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    getDocs(query(collection(db, 'itinerary_events'), where('trip_id', '==', tripId))).then(snap => {
      // An observer never sees a private event, so there is nothing to pick.
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => !e.visibility)
      rows.sort((a, b) => `${a.date || ''}${a.time || ''}`.localeCompare(`${b.date || ''}${b.time || ''}`))
      if (!cancelled) setEvents(rows)
    })
    return () => { cancelled = true }
  }, [tripId])

  const travelItems = [
    ...[...legs]
      .sort((a, b) => (a.depart_at || '').localeCompare(b.depart_at || ''))
      .map(l => ({ key: legKey(l), label: legLabel(l) })),
    ...accoms.map(a => ({ key: stayKey(a), label: stayLabel(a) })),
  ]
  const eventItems = events?.map(e => ({ key: e.id, label: eventLabel(e) }))

  async function save() {
    setSaving(true)
    await onSave(draft)
    setSaving(false)
  }

  return (
    <div>
      <AreaPicker title="Travel" area={draft.travel} members={members}
        items={travelItems} emptyText="No legs or stays yet."
        onChange={travel => setDraft(d => ({ ...d, travel }))} />
      <AreaPicker title="Events" area={draft.events} members={members}
        items={eventItems} emptyText="No events yet."
        onChange={evts => setDraft(d => ({ ...d, events: evts }))} />
      <p className="hx-why">By person includes anything added for them later. Pick is a fixed list.</p>
      <p className="hx-honest">Observers never see polls, ideas, photos or history.</p>
      <div className="hx-acts">
        <button type="button" className="hx-btn hx-pri" onClick={save} disabled={saving}>
          <Check className="hx-ic" weight="bold" />{saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="hx-btn hx-sec" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}
