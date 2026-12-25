import { useState, useEffect, useMemo, useCallback } from 'react'
import { collection, query, where, getDocs, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from '../../lib/store'
import { db } from '../../lib/firebase'
import { CaretLeft, CaretRight, MapPin, WarningCircle, Rows, CalendarDots, Export, Plus, CalendarCheck } from '@phosphor-icons/react'
import { logActivity, fieldDiff, fieldSummaryLines, undoActivity } from '../../lib/activity'
import { fetchWeatherForTrip } from '../../lib/weather'
import { formatTemp, isHour12 } from '../../lib/format'
import {
  buildItems, nextUp, sortOut, freeWindows, isMine, tripDays, isoDay, whenWords, wdL, wdS, monS, dnum,
  parseAssigned, hToHm,
} from '../../lib/plan'
import { useToast } from '../../ui/useToast'
import { Seg } from '../../ui/Fields'
import Dial from './Dial'
import DayList from './DayList'
import MonthView from './MonthView'
import WxIcon from './WxIcon'
import EventForm, { ConfirmDelete } from './EventForm'
import { LegSheet, StaySheet } from './TravelSheets'
import IdeaSheet from '../IdeaSheet'
import FlightMap from '../FlightMap'
import { isTrackable, toTrackableFlights } from '../../lib/flightTracking'
import { canEditTravel } from '../../lib/travelWrite'
import { EventView, TravelView, AddPicker, SortSheet, FreeSheet, ExportSheet } from './Sheets'

const ASSIGNED_LABEL = (raw, members) => {
  const { assignees, assignAll } = parseAssigned(raw, members.map(m => m.id))
  if (assignAll) return 'Everyone'
  if (!assignees.length) return 'No one'
  return assignees.map(id => members.find(m => m.id === id)?.full_name?.split(' ')[0] || '?').join(', ')
}

function eventFields(members) {
  return [
    { key: 'title', label: 'Title' },
    { key: 'time', label: 'Start time' },
    { key: 'end_time', label: 'End time' },
    { key: 'type', label: 'Type' },
    { key: 'location', label: 'Location' },
    { key: 'assigned_to', label: 'Assigned to', format: v => ASSIGNED_LABEL(v, members) },
    { key: 'booked', label: 'Booking', format: v => (v === true ? 'Booked' : v === false ? 'Needs booking' : 'Not needed') },
    { key: 'bookedNote', label: 'Booking note' },
    { key: 'notes', label: 'Notes' },
  ]
}

function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return now
}

export default function PlanTab({ tripId, trip, members, user, observer, legs, accoms, travelDetails = [], eventFilter, refreshKey = 0, addSignal = 0, onOpenMore, onTravelChanged }) {
  const toast = useToast()
  const now = useNow()
  const today = isoDay(new Date(now))
  const hour12 = isHour12(user?.time_format)
  const tempUnit = user?.temp_unit || 'C'
  const canEdit = !observer
  const meId = user?.id
  const byId = useMemo(() => Object.fromEntries(members.map(m => [m.id, m])), [members])

  const [events, setEvents] = useState(null)       // null while loading, 'error' on failure
  const [weather, setWeather] = useState([])
  const [mode, setMode] = useState('list')
  const [picked, setSel] = useState(null)
  const [sheet, setSheet] = useState(null)        // { type, ... }
  const [busy, setBusy] = useState(false)
  const [datePoll, setDatePoll] = useState(null)   // an open date poll, if there is one

  useEffect(() => {
    if (observer) return
    let off = false
    getDocs(query(collection(db, 'date_polls'), where('trip_id', '==', tripId)))
      .then(s => { if (!off) setDatePoll(s.docs.length ? { id: s.docs[0].id, ...s.docs[0].data() } : null) })
      .catch(() => {})
    return () => { off = true }
  }, [tripId, observer, refreshKey])

  const load = useCallback(async () => {
    try {
      const snap = await getDocs(query(collection(db, 'itinerary_events'), where('trip_id', '==', tripId)))
      let list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      if (eventFilter) list = list.filter(eventFilter)
      setEvents(list)
    } catch (e) {
      console.error('Loading events failed', e)
      setEvents(prev => prev || 'error')
    }
  }, [tripId, eventFilter])
  useEffect(() => { load() }, [load, refreshKey])
  useEffect(() => { if (addSignal) setSheet({ type: 'add' }) }, [addSignal])

  useEffect(() => {
    if (trip.lat && trip.lon && trip.start_date && trip.end_date) {
      fetchWeatherForTrip(trip.lat, trip.lon, trip.start_date, trip.end_date).then(w => setWeather(w || []))
    }
  }, [trip.lat, trip.lon, trip.start_date, trip.end_date])

  const evList = Array.isArray(events) ? events : []
  const items = useMemo(() => buildItems({ trip, events: evList, legs, accoms, members }), [trip, events, legs, accoms, members]) // eslint-disable-line react-hooks/exhaustive-deps
  const days = tripDays(trip)
  const next = useMemo(() => nextUp(items, meId, observer, now), [items, meId, observer, now])
  const sorts = useMemo(() => sortOut({ trip, items, accoms, meId, observer, now, today }), [trip, items, accoms, meId, observer, now, today])
  const mineFn = it => isMine(it, meId, observer)

  // The day that matters: today during the trip, else the day of what is next. Until someone picks a day.
  const defaultDay = useMemo(() => {
    if (!days.length) return null
    const during = today >= days[0] && today <= days[days.length - 1]
    if (!during) return next && days.includes(next.date) ? next.date : days[0]
    const todayLeft = items.some(i => i.date === today && i.k === 'ev' && i.s != null && mineFn(i) && i.endMs > now)
    return todayLeft || !next || !days.includes(next.date) ? today : next.date
  }, [trip.start_date, trip.end_date, items, next, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const sel = picked && days.includes(picked) ? picked : defaultDay

  // ── writes ────────────────────────────────────────────────────────────────
  async function saveEvent(data, existing) {
    setBusy(true)
    try {
      const fields = eventFields(members)
      if (existing) {
        const before = existing
        await updateDoc(doc(db, 'itinerary_events', existing.id), { ...data, updated_at: serverTimestamp() })
        const { lines, prev } = fieldDiff(before, data, fields)
        if (lines.length) {
          await logActivity(tripId, user, {
            action: 'update', entity: 'event', summary: `Edited event “${data.title}”`, details: lines,
            undo: { ops: [{ op: 'update', collection: 'itinerary_events', docId: existing.id, data: prev }] },
          })
        }
        toast('Saved')
      } else {
        const payload = { trip_id: tripId, ...data, created_by: user.id, created_at: serverTimestamp() }
        const ref = await addDoc(collection(db, 'itinerary_events'), payload)
        await logActivity(tripId, user, {
          action: 'create', entity: 'event', summary: `Added event “${data.title}”`,
          details: [`Day: ${data.date}`, ...fieldSummaryLines(data, fields)],
          undo: { ops: [{ op: 'delete', collection: 'itinerary_events', docId: ref.id }] },
        })
        toast('Event added')
      }
      setSel(data.date)
      setMode('list')
      setSheet(null)
      await load()
    } catch (e) {
      console.error(e)
      toast('That did not save. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  async function deleteEvent(ev) {
    setBusy(true)
    try {
      await deleteDoc(doc(db, 'itinerary_events', ev.id))
      const { id: _id, ...data } = ev
      const logId = await logActivity(tripId, user, {
        action: 'delete', entity: 'event', summary: `Deleted event “${ev.title || 'event'}”`,
        details: [...(ev.date ? [`Day: ${ev.date}`] : []), ...fieldSummaryLines(ev, eventFields(members))],
        undo: { ops: [{ op: 'set', collection: 'itinerary_events', docId: ev.id, data }] },
      })
      setSheet(null)
      await load()
      toast(`${ev.title || 'Event'} deleted`, {
        undo: async () => {
          try {
            await undoActivity({ id: logId, undo: { ops: [{ op: 'set', collection: 'itinerary_events', docId: ev.id, data }] } })
            await load()
            toast('Brought back')
          } catch { toast('Could not undo that. Open Changes to try again.') }
        },
      })
    } catch (e) {
      console.error(e)
      toast('That did not delete. Try again.')
    } finally { setBusy(false) }
  }

  // ── derived for the selected day ──────────────────────────────────────────
  const nowH = new Date(now).getHours() + new Date(now).getMinutes() / 60
  const dayItems = useMemo(() => items.filter(i => i.date === sel), [items, sel])
  const free = useMemo(() => (sel ? freeWindows(trip, items, sel, meId, observer, nowH) : []), [trip, items, sel, meId, observer]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => [
    ...dayItems.map(it => ({ s: it.s == null ? -1 : it.s, it })),
    ...free.map(w => ({ s: w.s, free: w })),
  ].sort((a, b) => a.s - b.s), [dayItems, free])
  const evCount = dayItems.filter(i => i.k === 'ev').length
  const dayN = days.indexOf(sel) + 1
  const wxDay = weather.find(w => w.date === sel)

  function openItem(it) {
    if (it.k === 'ev') setSheet({ type: 'event', id: it.evId })
    else setSheet({ type: 'travel', id: it.id })
  }
  const evById = id => evList.find(e => e.id === id)
  const sheetItem = id => items.find(i => i.id === id || i.evId === id)

  // ── no dates yet ──────────────────────────────────────────────────────────
  if (!days.length) {
    return (
      <div className="hx-empty">
        <h2>Add dates to see the itinerary</h2>
        <p>Pick dates together, or set them yourself.</p>
        {canEdit && (
          <div className="hx-stack" style={{ maxWidth: 320, margin: '0 auto' }}>
            <button type="button" className="hx-btn hx-pri" onClick={() => onOpenMore('dates')}><CalendarCheck className="hx-ic" weight="bold" />Pick dates together</button>
            <button type="button" className="hx-btn hx-sec" onClick={() => onOpenMore('edit')}>Set dates</button>
          </div>
        )}
      </div>
    )
  }
  if (events === null) {
    return (<><div className="hx-skel" style={{ height: 150, marginTop: 20 }} /><div className="hx-skel" style={{ height: 320, marginTop: 16 }} /></>)
  }
  if (events === 'error') {
    return (
      <div className="hx-empty">
        <h2>We couldn't load the plan</h2>
        <p>Your trip is safe. Check your connection and try again.</p>
        <button type="button" className="hx-btn hx-pri" onClick={() => { setEvents(null); load() }}>Try again</button>
      </div>
    )
  }

  const nextCard = next ? (
    <button type="button" className="hx-next" onClick={() => { setSel(next.date); openItem(next) }}
      aria-label={`Next up: ${next.title}. ${whenWords(next, { today, now, hour12 })}. Open details`}>
      <span className="hx-tag"><i />Next up</span>
      <h2>{next.title}</h2>
      <p className="hx-when">{whenWords(next, { today, now, hour12 })}</p>
      <p className="hx-where"><MapPin className="hx-ic hx-s" weight="bold" />{next.place || 'No place added'}</p>
      <span className="hx-go"><CaretRight className="hx-ic" weight="bold" /></span>
    </button>
  ) : (
    <div className="hx-nextDone"><b style={{ fontSize: 'var(--t-lg)', color: 'var(--ink)' }}>Nothing coming up</b><br />
      {observer ? 'Nothing is visible to you right now.' : 'Everything planned for you is done. Add something new below.'}
    </div>
  )

  const modeRow = (
    <div className="hx-modeRow">
      <Seg label="View" value={mode} onChange={setMode} options={[
        { value: 'list', label: 'List', icon: <Rows className="hx-ic hx-s" weight="bold" /> },
        { value: 'month', label: 'Calendar', icon: <CalendarDots className="hx-ic hx-s" weight="bold" /> },
      ]} />
      {evList.length > 0 && <button type="button" className="hx-link" onClick={() => setSheet({ type: 'export', scope: 'all' })}><Export className="hx-ic hx-s" weight="bold" />Export trip</button>}
    </div>
  )

  const sortLine = sorts.length > 0 && (
    <button type="button" className="hx-sortPill" style={{ marginTop: 14 }} onClick={() => setSheet({ type: 'sort' })}>
      <WarningCircle className="hx-ic hx-s" weight="bold" />{sorts.length} to sort out
    </button>
  )

  const left = (
    <>
      {nextCard}
      {sortLine}
      <div className="hx-dayNav">
        <button type="button" className="hx-nb" data-counter aria-label="Previous day" disabled={dayN <= 1} onClick={() => setSel(days[dayN - 2])}><CaretLeft className="hx-ic" weight="bold" /></button>
        <div className="hx-lbl"><b>{wdL(sel)}, {monS(sel)} {dnum(sel)}</b><span>Day {dayN} of {days.length}{sel === today ? ' · today' : ''}</span></div>
        <button type="button" className="hx-nb" data-counter aria-label="Next day" disabled={dayN >= days.length} onClick={() => setSel(days[dayN])}><CaretRight className="hx-ic" weight="bold" /></button>
      </div>
      {sel !== today && days.includes(today) && <div style={{ textAlign: 'center' }}><button type="button" className="hx-todayBtn" onClick={() => setSel(today)}>Back to today</button></div>}
      {next && next.date !== sel && <div style={{ textAlign: 'center' }}><button type="button" className="hx-todayBtn" onClick={() => setSel(next.date)}>Show next on {wdS(next.date)}, {monS(next.date)} {dnum(next.date)}</button></div>}
      <div className="hx-dialWrap">
        <Dial items={dayItems} next={next} free={free} meId={meId} observer={observer} isToday={sel === today} hour12={hour12}
          label={`Dial of ${wdL(sel)}. ${evCount} ${evCount === 1 ? 'event' : 'events'}. Use the list for details.`}
          onPick={openItem} onFree={w => setSheet({ type: 'free', win: w })} />
        <div className="hx-dialMid"><b>{evCount}</b><span>{evCount === 1 ? 'event' : 'events'}</span></div>
      </div>
    </>
  )

  const right = (
    <>
      <div className="hx-rowsH">
        <div><h2>{wdL(sel)}</h2>
          {wxDay && <span className="hx-wx" title={wxDay.label}><WxIcon code={wxDay.code} />{formatTemp(wxDay.maxTemp, tempUnit)} / {formatTemp(wxDay.minTemp, tempUnit)}{wxDay.precipProb > 20 ? ` · ${wxDay.precipProb}% rain` : ''}</span>}
        </div>
        {dayItems.some(i => i.k === 'ev') && <button type="button" className="hx-link" onClick={() => setSheet({ type: 'export', scope: sel })}><Export className="hx-ic hx-s" weight="bold" />Export day</button>}
      </div>
      <p className="hx-honest">{observer ? 'You are following along. This is the part of the plan shared with you.' : 'Yours and open events are bright.'}</p>
      {rows.length
        ? <DayList rows={rows} next={next} now={now} meId={meId} observer={observer} hour12={hour12} byId={byId} onOpen={openItem} onFree={w => setSheet({ type: 'free', win: w })} />
        : <div className="hx-emptyDay"><b style={{ color: 'var(--ink)' }}>Empty</b><br />No events yet.</div>}
      {canEdit && <button type="button" className="hx-link" style={{ marginTop: 8 }} onClick={() => setSheet({ type: 'add' })}><Plus className="hx-ic hx-s" weight="bold" />Add to this day</button>}
    </>
  )

  // ── sheets ────────────────────────────────────────────────────────────────
  const close = () => setSheet(null)
  let sheetEl = null
  if (sheet?.type === 'event') {
    const it = sheetItem(sheet.id), ev = evById(sheet.id)
    if (it && ev) sheetEl = <EventView item={it} trip={trip} members={members} hour12={hour12} canEdit={canEdit} onClose={close}
      onEdit={() => setSheet({ type: 'form', id: ev.id })} onDelete={() => setSheet({ type: 'delete', id: ev.id })} />
  } else if (sheet?.type === 'travel') {
    const it = sheetItem(sheet.id)
    if (it) {
      const isLeg = it.k === 'leg' || it.k === 'arr'
      sheetEl = <TravelView item={it} members={members} hour12={hour12} canEdit={canEdit && canEditTravel(it.ref, user, observer)} onClose={close}
        onEdit={() => setSheet({ type: isLeg ? 'leg' : 'stay', ref: it.ref })}
        onTrack={isLeg && isTrackable(it.ref) ? () => setSheet({ type: 'track', ref: it.ref }) : undefined} />
    }
  } else if (sheet?.type === 'leg') {
    sheetEl = <LegSheet tripId={tripId} trip={trip} user={user} members={members} leg={sheet.ref || null} travelDetails={travelDetails} onClose={close} onSaved={onTravelChanged} />
  } else if (sheet?.type === 'stay') {
    sheetEl = <StaySheet tripId={tripId} trip={trip} user={user} members={members} accom={sheet.ref || null} preDate={sel} onClose={close} onSaved={onTravelChanged} />
  } else if (sheet?.type === 'idea') {
    sheetEl = <IdeaSheet tripId={tripId} trip={trip} currentUser={user} onClose={close} onSaved={() => { toast('Idea added. See it on the Ideas tab.') }} />
  } else if (sheet?.type === 'track') {
    sheetEl = <FlightMap flights={toTrackableFlights([sheet.ref], { tripId, tripName: trip?.name, tripEmoji: trip?.cover_emoji })} focusFlight={sheet.ref.number} onClose={close} />
  } else if (sheet?.type === 'form') {
    const ev = sheet.id ? evById(sheet.id) : null
    sheetEl = <EventForm trip={trip} members={members} initial={ev} pre={sheet.pre} saving={busy} onCancel={close} onSave={d => saveEvent(d, ev)} />
  } else if (sheet?.type === 'delete') {
    const ev = evById(sheet.id)
    if (ev) sheetEl = <ConfirmDelete title={`Delete ${ev.title}?`} body="It will be removed for everyone on the trip. You can undo right after." busy={busy}
      onCancel={() => setSheet({ type: 'event', id: ev.id })} onConfirm={() => deleteEvent(ev)} />
  } else if (sheet?.type === 'add') {
    sheetEl = <AddPicker pre={sheet.pre} selDay={sel} hour12={hour12} onClose={close}
      onEvent={() => setSheet({ type: 'form', id: null, pre: { date: sel, ...(sheet.pre || {}) } })}
      onTravel={() => setSheet({ type: 'leg' })} onStay={() => setSheet({ type: 'stay' })}
      onIdea={() => setSheet({ type: 'idea' })} onAsk={() => { close(); onOpenMore('ask') }} />
  } else if (sheet?.type === 'sort') {
    sheetEl = <SortSheet list={sorts} onClose={close} onPick={x => {
      if (x.kind === 'stay') { setSel(x.date); setSheet({ type: 'stay' }) }
      else if (x.kind === 'book') { setSel(x.item.date); setSheet({ type: 'event', id: x.item.evId }) }
      else { setSel(x.a.date); setSheet({ type: 'form', id: x.a.evId }) }
    }} />
  } else if (sheet?.type === 'free') {
    sheetEl = <FreeSheet win={sheet.win} day={sel} hour12={hour12} canEdit={canEdit} onClose={close}
      onAdd={() => setSheet({ type: 'form', id: null, pre: { date: sel, time: hToHm(sheet.win.s), end_time: hToHm(Math.min(sheet.win.s + 1.5, sheet.win.e)) } })} />
  } else if (sheet?.type === 'export') {
    sheetEl = <ExportSheet scope={sheet.scope} trip={trip} events={evList} members={members} legs={legs} accoms={accoms} onClose={close} />
  }

  return (
    <>
      {datePoll && canEdit && (
        <button type="button" className="hx-noticeCard" onClick={() => onOpenMore('dates')}>
          <span className="hx-ico"><CalendarCheck className="hx-ic" weight="bold" /></span>
          <span><b>Date poll is open</b>Tap the days you are free so the group can pick dates.</span>
          <CaretRight className="hx-ic hx-s" weight="bold" style={{ marginLeft: 'auto' }} />
        </button>
      )}
      {modeRow}
      {mode === 'month'
        ? <MonthView trip={trip} items={items} weather={weather} sel={sel} today={today} tempUnit={tempUnit} mineFn={mineFn}
          onPick={d => { setSel(d); setMode('list') }} />
        : <div className="hx-tripLayout"><div className="hx-tripLeft">{left}</div><div className="hx-tripRight">{right}</div></div>}
      {sheetEl}
      <PlanDock canEdit={canEdit} onAdd={() => setSheet({ type: 'add' })} />
    </>
  )
}

// The one big button on phones; laptops get it in the header instead.
function PlanDock({ canEdit, onAdd }) {
  if (!canEdit) return null
  return (
    <div className="hx-dock">
      <button type="button" className="hx-btn hx-pri hx-big" onClick={onAdd}><Plus className="hx-ic" weight="bold" />Add something</button>
    </div>
  )
}

