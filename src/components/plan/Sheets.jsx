import { useState } from 'react'
import {
  CalendarBlank, Clock, MapPin, Users, CheckCircle, WarningCircle, NotePencil, PencilSimple, Trash, MapTrifold,
  CalendarPlus, AirplaneTilt, Bed, Lightbulb, CaretRight, Ticket, Warning, Export, Check, Crosshair, LockSimple, EyeSlash,
} from '@phosphor-icons/react'
import Sheet from '../../ui/Sheet'
import { mapsUrl } from '../../lib/maps'
import { tzLabel } from '../../lib/timezones'
import { downloadICS, downloadCombinedICS } from '../../lib/ical'
import { parseAssigned, wdL, monL, dnum, niceDay, fmtH, rangeWords } from '../../lib/plan'
import { seenBy } from '../../lib/visibility'
import { EVENT_TYPES, TYPE_LABEL } from './eventTypes'
import { initialOf, personColor } from '../../ui/people'

const fullDay = s => `${wdL(s)}, ${monL(s)} ${dnum(s)}, ${s.slice(0, 4)}`

function Kv({ icon, children }) {
  const Icon = icon
  return <p className="hx-kv"><Icon className="hx-ic hx-s" weight="bold" /><span>{children}</span></p>
}

function Box({ on, onClick, children, count }) {
  return (
    <label className="hx-pickRow">
      <input type="checkbox" checked={on} onChange={onClick} />
      <span style={{ flex: 1 }}>{children}</span><span className="hx-tiny">{count}</span>
    </label>
  )
}

function whoText(it, members) {
  if (!it.who.length) return 'No one yet. Anyone can take it.'
  if (it.who.length === members.length && members.length > 1) return 'Everyone'
  return it.who.map(id => members.find(m => m.id === id)?.full_name || 'Someone').join(', ')
}

function Where({ place }) {
  const url = mapsUrl(place)
  return (
    <Kv icon={MapPin}>{place}{url && <><br /><a className="hx-link" href={url} target="_blank" rel="noopener noreferrer"><MapTrifold className="hx-ic hx-s" weight="bold" />Open in Maps</a></>}</Kv>
  )
}

export function EventView({ item, meId, trip, members, hour12, canEdit, onEdit, onDelete, onClose }) {
  const ev = item.ref
  const TypeIcon = (EVENT_TYPES.find(t => t.value === item.type) || EVENT_TYPES[0]).Icon
  return (
    <Sheet onClose={onClose} title={item.title}>
      <span className="hx-chip hx-line" style={{ marginTop: 10 }}><TypeIcon className="hx-ic hx-s" weight="bold" />{TYPE_LABEL[item.type] || 'Event'}</span>
      <div className="hx-kvList">
        <Kv icon={CalendarBlank}>{fullDay(item.date)}</Kv>
        <Kv icon={Clock}>{rangeWords(item, hour12)}{ev.timezone && ev.timezone !== trip.timezone ? ` · ${tzLabel(ev.timezone)}` : ''}</Kv>
        {item.place && <Where place={item.place} />}
        <Kv icon={Users}>{whoText(item, members)}</Kv>
        {ev.visibility && (
          <Kv icon={ev.visibility === 'secret' ? EyeSlash : LockSimple}>Only {seenBy(ev, members, meId)} can see this.<br />
            <span className="hx-tiny">{ev.visibility === 'secret' ? 'Nobody else sees anything, not even “busy”.' : 'Others see “busy” if they plan something at the same time.'}</span></Kv>
        )}
        {item.booked !== 'none' && (
          <Kv icon={item.booked === 'booked' ? CheckCircle : WarningCircle}><b>{item.booked === 'booked' ? 'Booked' : 'Needs booking'}</b>{ev.bookedNote ? <><br />{ev.bookedNote}</> : null}</Kv>
        )}
        {ev.notes && <Kv icon={NotePencil}>{ev.notes}</Kv>}
      </div>
      <div className="hx-acts">
        {canEdit ? (
          <>
            <button type="button" className="hx-btn hx-pri" onClick={onEdit} data-focus><PencilSimple className="hx-ic" weight="bold" />Edit</button>
            <button type="button" className="hx-btn hx-sec" onClick={onDelete}><Trash className="hx-ic" weight="bold" />Delete</button>
          </>
        ) : (
          <button type="button" className="hx-btn hx-sec" onClick={onClose} data-focus>Close</button>
        )}
      </div>
    </Sheet>
  )
}

// Flights, trains and stays: tap to see, Edit opens the same form used to add them.
export function TravelView({ item, members, hour12, canEdit, onEdit, onTrack, onClose }) {
  const r = item.ref
  const isStay = item.k === 'in' || item.k === 'out'
  return (
    <Sheet onClose={onClose} title={isStay ? (r.name || 'Your stay') : item.title}>
      <div className="hx-kvList">
        <Kv icon={CalendarBlank}>{fullDay(item.date)}</Kv>
        <Kv icon={Clock}>{item.k === 'arr' ? `Lands ${fmtH(item.s, hour12)}` : item.k === 'in' ? `Check in from ${fmtH(item.s, hour12)}` : item.k === 'out' ? `Check out by ${fmtH(item.s, hour12)}` : rangeWords(item, hour12)}</Kv>
        {isStay && r.address && <Where place={r.address} />}
        {!isStay && item.place && <Kv icon={AirplaneTilt}>{item.place}</Kv>}
        <Kv icon={Users}>{whoText(item, members)}</Kv>
        {r.notes && <Kv icon={NotePencil}>{r.notes}</Kv>}
      </div>
      <div className="hx-acts">
        {onTrack && <button type="button" className="hx-btn hx-sec" onClick={onTrack}><Crosshair className="hx-ic" weight="bold" />Track this flight live</button>}
        {canEdit && <button type="button" className="hx-btn hx-pri" onClick={onEdit} data-focus><PencilSimple className="hx-ic" weight="bold" />Edit</button>}
        <button type="button" className="hx-btn hx-sec" onClick={onClose}>Close</button>
      </div>
    </Sheet>
  )
}

function Row({ icon, title, sub, onClick, focus }) {
  const Icon = icon
  return (
    <button type="button" className="hx-menuItem" onClick={onClick} data-focus={focus ? '' : undefined}>
      <Icon className="hx-ic" weight="bold" /><span><b>{title}</b><span>{sub}</span></span><CaretRight className="hx-ic hx-s hx-go" weight="bold" />
    </button>
  )
}

export function AddPicker({ pre, selDay, hour12, onEvent, onTravel, onStay, onIdea, onAsk, onClose }) {
  return (
    <Sheet title="Add something" subtitle={pre?.timeH != null ? `${niceDay(selDay)} from ${fmtH(pre.timeH, hour12)}` : 'Pick what you are adding.'} onClose={onClose}>
      <div className="hx-menuList" style={{ marginTop: 14 }}>
        <Row icon={CalendarPlus} title="Event" sub="Dinner, a tour, a note" onClick={onEvent} focus />
        <Row icon={AirplaneTilt} title="Flight or transport" sub="Flight, train, bus, car and more" onClick={onTravel} />
        <Row icon={Bed} title="Stay" sub="Hotel, rental, a friend's place" onClick={onStay} />
        <Row icon={Lightbulb} title="Idea" sub="Something to vote on, not scheduled yet" onClick={onIdea} />
      </div>
      <button type="button" className="hx-btn hx-sec" style={{ marginTop: 14, width: '100%' }} onClick={onAsk}>Ask in plain words</button>
    </Sheet>
  )
}

export function SortSheet({ list, onPick, onClose }) {
  const lines = list.map(x => x.kind === 'book'
    ? { icon: Ticket, title: `${x.item.title} needs booking`, sub: niceDay(x.item.date), cta: 'Open it' }
    : x.kind === 'stay'
      ? { icon: Bed, title: `No place to sleep on ${niceDay(x.date)}`, sub: 'Add where you are staying', cta: 'Add a stay' }
      : { icon: Warning, title: `${x.a.title} and ${x.b.title} overlap`, sub: niceDay(x.a.date), cta: 'Fix times' })
  return (
    <Sheet title={`${list.length} to sort out`} subtitle="Only things that are yours or still open." onClose={onClose}>
      <div className="hx-menuList" style={{ marginTop: 12 }}>
        {lines.map((l, i) => (
          <button type="button" key={i} className="hx-menuItem" onClick={() => onPick(list[i])} data-focus={i ? undefined : ''}>
            <l.icon className="hx-ic" weight="bold" /><span><b>{l.title}</b><span>{l.sub}</span></span><span className="hx-go">{l.cta}</span>
          </button>
        ))}
        {!lines.length && <p className="hx-tiny">All sorted.</p>}
      </div>
    </Sheet>
  )
}

export function FreeSheet({ win, day, hour12, canEdit, onAdd, onClose }) {
  return (
    <Sheet title={`Free from ${fmtH(win.s, hour12)} to ${fmtH(win.e, hour12)}`} subtitle={niceDay(day)} onClose={onClose}>
      {canEdit ? (
        <div className="hx-menuList" style={{ marginTop: 12 }}>
          <button type="button" className="hx-menuItem" onClick={onAdd} data-focus>
            <CalendarPlus className="hx-ic" weight="bold" /><span><b>Add an event here</b><span>Starts at {fmtH(win.s, hour12)}</span></span><CaretRight className="hx-ic hx-s hx-go" weight="bold" />
          </button>
        </div>
      ) : <p className="hx-tiny" style={{ marginTop: 12 }}>Nothing planned in this window.</p>}
    </Sheet>
  )
}

// Export to a calendar file: filter by type and person, then download.
export function ExportSheet({ scope, trip, events, members, legs, accoms, onClose }) {
  const allIds = members.map(m => m.id)
  const inScope = scope === 'all' ? events : events.filter(e => e.date === scope)
  const asg = e => { const a = parseAssigned(e.assigned_to, allIds); return a.assignAll ? allIds : a.assignees }
  const usedTypes = [...new Set(inScope.map(e => e.type || 'activity'))]
  const usedPeople = [...new Set(inScope.flatMap(asg))]
  const hasOpen = inScope.some(e => asg(e).length === 0)
  const [types, setTypes] = useState(new Set(usedTypes))
  const [people, setPeople] = useState(new Set(['__unassigned__', ...usedPeople]))
  const nPrivate = inScope.filter(e => e.visibility).length
  const [withPrivate, setWithPrivate] = useState(false)
  const [done, setDone] = useState(null)
  const flip = (set, setSet, v) => setSet(prev => { const n = new Set(prev); if (n.has(v)) n.delete(v); else n.add(v); return n })
  const chosen = inScope.filter(e => {
    if (e.visibility && !withPrivate) return false
    if (!types.has(e.type || 'activity')) return false
    const w = asg(e)
    return w.length === 0 ? people.has('__unassigned__') : w.some(id => people.has(id))
  })
  const hasTravel = scope === 'all' && (legs.length > 0 || accoms.length > 0)
  const label = scope === 'all' ? trip.name : `${trip.name}: ${niceDay(scope)}`

  function run(kind) {
    if (!chosen.length) return
    if (kind === 'combined') downloadCombinedICS({ events: chosen, legs, accommodations: accoms, trip })
    else downloadICS(chosen, label, trip)
    setDone(kind)
    setTimeout(onClose, 1100)
  }
  const nameOf = id => members.find(m => m.id === id)?.full_name || 'Someone'
  return (
    <Sheet title="Export to calendar" subtitle={scope === 'all' ? trip.name : fullDay(scope)} onClose={onClose}>
      <h3 className="hx-sh hx-sm">Event types</h3>
      <div className="hx-pickList">
        {EVENT_TYPES.filter(t => usedTypes.includes(t.value)).map(t => (
          <Box key={t.value} on={types.has(t.value)} onClick={() => flip(types, setTypes, t.value)} count={inScope.filter(e => (e.type || 'activity') === t.value).length}>{t.label}</Box>
        ))}
      </div>
      <button type="button" className="hx-link" onClick={() => setTypes(new Set(usedTypes))}>All</button>
      <button type="button" className="hx-link" onClick={() => setTypes(new Set())}>None</button>
      {(usedPeople.length > 0 || hasOpen) && (
        <>
          <h3 className="hx-sh hx-sm">Include events for</h3>
          <div className="hx-pickList">
            {hasOpen && <Box on={people.has('__unassigned__')} onClick={() => flip(people, setPeople, '__unassigned__')} count={inScope.filter(e => asg(e).length === 0).length}>Nobody yet</Box>}
            {usedPeople.map(id => (
              <Box key={id} on={people.has(id)} onClick={() => flip(people, setPeople, id)} count={inScope.filter(e => asg(e).includes(id)).length}>
                <span className="hx-pdot" style={{ background: personColor(id), width: 24, height: 24, fontSize: 'var(--t-xs)', marginRight: 8, verticalAlign: 'middle' }}>{initialOf(nameOf(id))}</span>{nameOf(id)}
              </Box>
            ))}
          </div>
          <button type="button" className="hx-link" onClick={() => setPeople(new Set(['__unassigned__', ...usedPeople]))}>All</button>
          <button type="button" className="hx-link" onClick={() => setPeople(new Set())}>None</button>
        </>
      )}
      {nPrivate > 0 && (
        <>
          <h3 className="hx-sh hx-sm">Private events</h3>
          <div className="hx-pickList"><Box on={withPrivate} onClick={() => setWithPrivate(v => !v)} count={nPrivate}>Include private events</Box></div>
          <p className="hx-tiny">Leave this off if other people can see the calendar you add them to.</p>
        </>
      )}
      <div className="hx-acts" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
        <button type="button" className="hx-btn hx-pri" disabled={!chosen.length} onClick={() => run('itinerary')}>
          {done === 'itinerary' ? <><Check className="hx-ic" weight="bold" />Exported</> : <><Export className="hx-ic" weight="bold" />Export itinerary ({chosen.length} {chosen.length === 1 ? 'event' : 'events'})</>}
        </button>
        {hasTravel && (
          <button type="button" className="hx-btn hx-sec" disabled={!chosen.length} onClick={() => run('combined')}>
            {done === 'combined' ? <><Check className="hx-ic" weight="bold" />Exported</> : 'Export itinerary and travel (all in one)'}
          </button>
        )}
      </div>
      {!chosen.length && <p className="hx-why">Nothing matches. Choose at least one type and one person.</p>}
    </Sheet>
  )
}
