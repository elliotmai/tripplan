import { useEffect, useMemo, useState, useRef, useReducer } from 'react'
import {
  collection, query, where, getDocs, addDoc, deleteDoc, updateDoc,
  doc, serverTimestamp,
} from '../lib/store'
import { db } from '../lib/firebase'
import {
  format, parseISO, addDays, startOfMonth, endOfMonth,
  startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isWithinInterval,
} from 'date-fns'
import { Sparkle, Check, X, Trash, Lock, CalendarCheck } from '@phosphor-icons/react'
import { personColor, initialOf } from '../ui/people'
import Sheet from '../ui/Sheet'
import { TextField } from '../ui/Fields'
import { useToast } from '../ui/useToast'

// ─── helpers ──────────────────────────────────────────────────────────────────

const ISO = d => format(d, 'yyyy-MM-dd')
const todayISO = () => ISO(new Date())

// Find the longest contiguous run of dates with the highest average availability.
// Returns { start, end, length, avg } or null.
function suggestedRange(counts, dates, totalMembers) {
  if (!dates.length || !totalMembers) return null
  const max = Math.max(...dates.map(d => counts[d] || 0))
  if (max === 0) return null
  let best = null
  let runStart = null
  let runSum = 0
  let runLen = 0
  function close(endIdx) {
    if (runLen > 0) {
      const candidate = {
        start: dates[runStart],
        end: dates[endIdx],
        length: runLen,
        avg: runSum / runLen,
      }
      // Prefer longer runs at max availability; tie-break on average.
      if (!best
        || candidate.length > best.length
        || (candidate.length === best.length && candidate.avg > best.avg)) {
        best = candidate
      }
    }
    runStart = null; runSum = 0; runLen = 0
  }
  dates.forEach((d, i) => {
    if ((counts[d] || 0) === max) {
      if (runStart === null) runStart = i
      runSum += counts[d] || 0
      runLen += 1
    } else {
      close(i - 1)
    }
  })
  close(dates.length - 1)
  return best
}

// ─── main ─────────────────────────────────────────────────────────────────────

export default function DatesTab({ tripId, trip, members, currentUser, onTripUpdated, readOnly = false }) {
  const [poll, setPoll] = useState(null)
  const [availability, setAvailability] = useState([])  // [{ id, user_id, dates }]
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [lockRange, setLockRange] = useState(null)  // { start, end }
  const [lockMsg, setLockMsg] = useState('')
  const [confirm, setConfirm] = useState(null)   // 'delete' | null
  const toast = useToast()

  const isOwner = members.find(m => m.id === currentUser?.id)?.role === 'owner'

  // Refs for race-free availability writes: myDocId pins the current user's doc
  // so we never create a duplicate; writeLock serializes writes so rapid taps
  // apply in order; availRef mirrors state so back-to-back taps compute from
  // fresh data without waiting for a re-render.
  const myDocIdRef = useRef(null)
  const writeLock = useRef(Promise.resolve())
  const availRef = useRef([])

  const [reloadVersion, reload] = useReducer(v => v + 1, 0)

  useEffect(() => {
    ;(async () => {
      setLoading(true)
      const pollSnap = await getDocs(
        query(collection(db, 'date_polls'), where('trip_id', '==', tripId))
      )
      if (pollSnap.empty) {
        setPoll(null); setAvailability([]); setLoading(false); return
      }
      // Latest poll wins (one trip can only have one active in this UI).
      const polls = pollSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0))
      const latest = polls[0]
      setPoll(latest)

      const availSnap = await getDocs(
        query(collection(db, 'date_availability'), where('poll_id', '==', latest.id))
      )
      const rows = availSnap.docs.map(d => ({ id: d.id, ...d.data() }))
      const mineDoc = rows.find(a => a.user_id === currentUser?.id)
      myDocIdRef.current = mineDoc ? mineDoc.id : null
      availRef.current = rows
      setAvailability(rows)
      setLoading(false)
    })()
  }, [tripId, currentUser?.id, reloadVersion])


  // ── derived ────────────────────────────────────────────────────────────────

  const myDoc = availability.find(a => a.user_id === currentUser?.id)
  const myDates = useMemo(() => new Set(myDoc?.dates || []), [myDoc])

  // Only count responses from people currently on the trip — a removed member's
  // stale availability shouldn't skew the heatmap, totals, or the suggestion.
  const memberIds = useMemo(() => new Set(members.map(m => m.id)), [members])
  const memberAvailability = useMemo(
    () => availability.filter(a => memberIds.has(a.user_id)),
    [availability, memberIds],
  )
  const respondedCount = memberAvailability.length

  const dateCounts = useMemo(() => {
    const counts = {}
    memberAvailability.forEach(a => (a.dates || []).forEach(d => {
      counts[d] = (counts[d] || 0) + 1
    }))
    return counts
  }, [memberAvailability])

  const allDates = useMemo(() => {
    if (!poll?.range_start || !poll?.range_end) return []
    return eachDayOfInterval({
      start: parseISO(poll.range_start),
      end: parseISO(poll.range_end),
    }).map(ISO)
  }, [poll?.range_start, poll?.range_end])

  const suggestion = useMemo(
    () => suggestedRange(dateCounts, allDates, members.length),
    [dateCounts, allDates, members.length],
  )

  // ── actions ────────────────────────────────────────────────────────────────

  async function createPoll(rangeStart, rangeEnd) {
    setSaving(true)
    await addDoc(collection(db, 'date_polls'), {
      trip_id: tripId,
      range_start: rangeStart,
      range_end: rangeEnd,
      created_by: currentUser.id,
      created_at: serverTimestamp(),
    })
    setShowCreate(false)
    reload()
    setSaving(false)
  }

  async function deletePoll() {
    if (!poll) return
    setSaving(true)
    // Delete all availability docs for this poll, then the poll itself.
    await Promise.all(availability.map(a => deleteDoc(doc(db, 'date_availability', a.id))))
    await deleteDoc(doc(db, 'date_polls', poll.id))
    myDocIdRef.current = null
    availRef.current = []
    setPoll(null); setAvailability([])
    setSaving(false)
  }

  // Persist the current user's dates. Serialized via writeLock so concurrent
  // taps can't race into two addDocs (which used to create duplicate docs).
  async function persistDates(dates) {
    if (!poll || !currentUser?.id) return
    if (myDocIdRef.current) {
      await updateDoc(doc(db, 'date_availability', myDocIdRef.current), {
        dates, updated_at: serverTimestamp(),
      })
    } else {
      const ref = await addDoc(collection(db, 'date_availability'), {
        poll_id: poll.id, trip_id: tripId, user_id: currentUser.id,
        dates, created_at: serverTimestamp(), updated_at: serverTimestamp(),
      })
      myDocIdRef.current = ref.id
      // Swap the local placeholder id for the real one, in state and the ref.
      const patch = a => (a.user_id === currentUser.id ? { ...a, id: ref.id } : a)
      availRef.current = availRef.current.map(patch)
      setAvailability(prev => prev.map(patch))
    }
  }

  function toggleDate(iso) {
    if (readOnly || !poll || !currentUser?.id) return
    const mine = availRef.current.find(a => a.user_id === currentUser.id)
    const next = new Set(mine?.dates || [])
    if (next.has(iso)) next.delete(iso); else next.add(iso)
    const dates = [...next].sort()

    const others = availRef.current.filter(a => a.user_id !== currentUser.id)
    const nextMine = {
      id: mine?.id || myDocIdRef.current || `local_${currentUser.id}`,
      user_id: currentUser.id, dates, poll_id: poll.id, trip_id: tripId,
    }
    const nextAvail = [...others, nextMine]
    availRef.current = nextAvail          // keep ref fresh for rapid taps
    setAvailability(nextAvail)            // optimistic UI

    writeLock.current = writeLock.current.then(() => persistDates(dates)).catch(() => { })
  }

  async function clearMine() {
    await writeLock.current.catch(() => { })   // let any pending create finish
    if (!myDocIdRef.current) return
    const id = myDocIdRef.current
    const prevDates = [...myDates]
    myDocIdRef.current = null
    await deleteDoc(doc(db, 'date_availability', id))
    reload()
    toast('Your days were cleared', {
      undo: async () => {
        const ref = await addDoc(collection(db, 'date_availability'), {
          poll_id: poll.id, trip_id: tripId, user_id: currentUser.id,
          dates: prevDates, created_at: serverTimestamp(), updated_at: serverTimestamp(),
        })
        myDocIdRef.current = ref.id
        reload()
      },
    })
  }

  async function applyLock() {
    // Inputs default-display the suggestion, but lockRange stays null until
    // the user actually edits — fall back to the suggestion in that case.
    const start = lockRange?.start || suggestion?.start
    const end = lockRange?.end || suggestion?.end
    if (!start || !end || start > end) return
    setSaving(true); setLockMsg('')
    try {
      await updateDoc(doc(db, 'trips', tripId), {
        start_date: start,
        end_date: end,
        updated_at: serverTimestamp(),
      })
      setLockMsg('Trip dates updated!')
      toast('Trip dates updated')
      onTripUpdated?.()
      setTimeout(() => setLockMsg(''), 2500)
    } finally {
      setSaving(false)
    }
  }

  // ── render ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div role="status" aria-label="Loading dates">
        <div className="hx-skel" style={{ height: 90, marginTop: 14 }} />
        <div className="hx-skel" style={{ height: 300, marginTop: 12 }} />
      </div>
    )
  }

  if (!poll) {
    if (showCreate) {
      return <CreatePollSheet saving={saving} onCreate={createPoll} onCancel={() => setShowCreate(false)} existingTrip={trip} />
    }
    return (
      <div className="hx-empty" style={{ padding: '36px 8px' }}>
        <CalendarCheck className="hx-ic" weight="bold" style={{ width: 44, height: 44, margin: '0 auto 12px', color: 'var(--gold)' }} />
        <h2>Pick the perfect dates</h2>
        <p>Set a window, let everyone tap the days they are free, then lock in the dates that work for the whole crew.</p>
        {isOwner ? (
          <button type="button" className="hx-btn hx-pri" onClick={() => setShowCreate(true)}>Start date planning</button>
        ) : (
          <p className="hx-why">Only the trip owner can start a date poll.</p>
        )}
      </div>
    )
  }

  const lockStart = lockRange?.start || suggestion?.start
  const lockEnd = lockRange?.end || suggestion?.end
  const lockValid = !!(lockStart && lockEnd && lockStart <= lockEnd)
  const bestSet = new Set(suggestion ? allDates.filter(d => d >= suggestion.start && d <= suggestion.end) : [])

  return (
    <div>
      <div className="hx-card" style={{ marginTop: 14 }}>
        <div className="hx-cardRow">
          <div className="hx-m">
            <span>Date poll</span>
            <b style={{ fontFamily: 'var(--display)', fontSize: 'var(--h-sm)' }}>
              {format(parseISO(poll.range_start), 'MMM d')} to {format(parseISO(poll.range_end), 'MMM d, yyyy')}
            </b>
            <span>{respondedCount} of {members.length} {members.length === 1 ? 'traveler has' : 'travelers have'} answered. {readOnly ? '' : 'Tap the days you are free.'}</span>
          </div>
          {isOwner && (
            <button type="button" className="hx-nb" style={{ color: 'var(--ember)' }} onClick={() => setConfirm('delete')} aria-label="Delete poll" disabled={saving}>
              <Trash className="hx-ic hx-s" weight="bold" />
            </button>
          )}
        </div>
      </div>

      <Calendar rangeStart={poll.range_start} rangeEnd={poll.range_end} myDates={myDates} counts={dateCounts}
        totalMembers={members.length} bestSet={bestSet} onToggle={toggleDate} readOnly={readOnly} />

      <div className="hx-legend" aria-label="Legend">
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><i style={{ background: 'rgb(217 182 90/.18)' }} />Few</span>
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><i style={{ background: 'rgb(217 182 90/.55)' }} />Many</span>
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><i style={{ background: 'var(--foil)' }} />All</span>
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><i style={{ boxShadow: 'inset 0 0 0 2.5px var(--gold-hi)' }} />You</span>
        {myDates.size > 0 && !readOnly && (
          <button type="button" className="hx-link" style={{ marginLeft: 'auto', color: 'var(--ember)' }} onClick={clearMine}>
            <X className="hx-ic hx-s" weight="bold" />Clear mine
          </button>
        )}
      </div>

      {suggestion && (
        <div className="hx-card" style={{ marginTop: 16, boxShadow: 'inset 0 0 0 1.5px rgb(217 182 90/.45)' }}>
          <div className="hx-cardRow">
            <Sparkle className="hx-ic" weight="bold" style={{ color: 'var(--gold)' }} />
            <div className="hx-m">
              <span>Best window</span>
              <b style={{ fontFamily: 'var(--display)', fontSize: 'var(--h-sm)' }}>
                {format(parseISO(suggestion.start), 'MMM d')}
                {suggestion.length > 1 && ` to ${format(parseISO(suggestion.end), 'MMM d')}`}
              </b>
              <span>
                {suggestion.length} {suggestion.length === 1 ? 'day' : 'days'}
                {' · '}
                {suggestion.avg >= members.length && members.length > 0 ? 'everyone is free' : `${Math.round(suggestion.avg)} of ${members.length} free`}
              </span>
            </div>
          </div>
          {isOwner ? (
            <>
              <div className="hx-two">
                <TextField label="Starts" type="date" value={lockStart || ''} onChange={e => setLockRange({ start: e.target.value, end: lockEnd })} />
                <TextField label="Ends" type="date" value={lockEnd || ''} min={lockStart || undefined}
                  onChange={e => setLockRange({ start: lockStart, end: e.target.value })}
                  error={lockStart && lockEnd && lockStart > lockEnd ? 'The end must be on or after the start. Move the end later.' : ''} />
              </div>
              <button type="button" className="hx-btn hx-pri hx-big" style={{ marginTop: 14 }} onClick={applyLock} disabled={saving || !lockValid}>
                {lockMsg ? <><Check className="hx-ic" weight="bold" />{lockMsg}</> : <><Lock className="hx-ic" weight="bold" />Lock as trip dates</>}
              </button>
              <p className="hx-why" style={{ textAlign: 'center' }}>Updates the trip's start and end dates for everyone.</p>
            </>
          ) : (
            <p className="hx-why">The trip owner can lock these in as the trip dates.</p>
          )}
        </div>
      )}

      {availability.length > 0 && (
        <>
          <h3 className="hx-sh hx-sm">Responses</h3>
          <div className="hx-ppl">
            {members.map(m => {
              const a = availability.find(av => av.user_id === m.id)
              const count = a?.dates?.length || 0
              return (
                <div key={m.id} className="hx-person">
                  <span className="hx-pdot" style={{ background: a ? personColor(m.id) : 'var(--surf2)', color: a ? 'var(--dk)' : 'var(--ink3)' }}>{initialOf(m.full_name)}</span>
                  <div className="hx-grow">
                    <b>{m.full_name}</b>
                    <span>{a ? `${count} ${count === 1 ? 'day' : 'days'} marked` : 'No answer yet'}</span>
                  </div>
                  {a && <Check className="hx-ic hx-s" weight="bold" style={{ color: 'var(--gold)' }} />}
                </div>
              )
            })}
          </div>
        </>
      )}

      {confirm === 'delete' && (
        <Sheet title="Delete this date poll?" onClose={() => setConfirm(null)}>
          <p className="hx-muted" style={{ marginTop: 12 }}>Delete this date poll? All availability will be lost.</p>
          <div className="hx-acts">
            <button type="button" className="hx-btn hx-pri" style={{ background: 'var(--ember)' }} data-focus disabled={saving}
              onClick={async () => { await deletePoll(); setConfirm(null) }}>
              <Trash className="hx-ic" weight="bold" />{saving ? 'Deleting…' : 'Delete poll'}
            </button>
            <button type="button" className="hx-btn hx-sec" onClick={() => setConfirm(null)}>Keep it</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

// ─── create poll ──────────────────────────────────────────────────────────────

function CreatePollSheet({ saving, onCreate, onCancel, existingTrip }) {
  const defaultStart = existingTrip?.start_date || todayISO()
  const defaultEnd = existingTrip?.end_date || ISO(addDays(parseISO(defaultStart), 60))
  const [start, setStart] = useState(defaultStart)
  const [end, setEnd] = useState(defaultEnd)
  const bad = start && end && start > end ? 'The window cannot end before it starts. Move the end later.' : ''
  const valid = start && end && !bad
  return (
    <Sheet title="New date poll" subtitle="Pick the window of dates everyone should consider." onClose={onCancel}>
      <form onSubmit={e => { e.preventDefault(); if (valid && !saving) onCreate(start, end) }} noValidate>
        <div className="hx-two">
          <TextField label="Window starts" type="date" value={start} onChange={e => setStart(e.target.value)} data-focus />
          <TextField label="Window ends" type="date" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} error={bad} />
        </div>
        <div className="hx-acts">
          <button type="submit" className="hx-btn hx-pri" disabled={saving || !valid}>{saving ? 'Creating…' : 'Create poll'}</button>
          <button type="button" className="hx-btn hx-sec" onClick={onCancel}>Cancel</button>
        </div>
        {!valid && !bad && <p className="hx-why">Choose both dates to create the poll.</p>}
      </form>
    </Sheet>
  )
}

// ─── calendar grid ────────────────────────────────────────────────────────────

function Calendar({ rangeStart, rangeEnd, myDates, counts, totalMembers, bestSet, onToggle, readOnly }) {
  const start = parseISO(rangeStart)
  const end = parseISO(rangeEnd)
  const months = []
  let cursor = startOfMonth(start)
  while (cursor <= end) {
    months.push(cursor)
    cursor = startOfMonth(addDays(endOfMonth(cursor), 1))
  }
  return (
    <>
      {months.map(month => (
        <MonthGrid key={ISO(month)} month={month} rangeStart={start} rangeEnd={end} myDates={myDates} counts={counts}
          totalMembers={totalMembers} bestSet={bestSet} onToggle={onToggle} readOnly={readOnly} />
      ))}
    </>
  )
}

function levelOf(count, total) {
  if (!count || !total) return 0
  const r = count / total
  return r >= 1 ? 4 : r >= 0.67 ? 3 : r >= 0.34 ? 2 : 1
}

function MonthGrid({ month, rangeStart, rangeEnd, myDates, counts, totalMembers, bestSet, onToggle, readOnly }) {
  const gridStart = startOfWeek(startOfMonth(month), { weekStartsOn: 0 })
  const gridEnd = endOfWeek(endOfMonth(month), { weekStartsOn: 0 })
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd })
  return (
    <div className="hx-month">
      <div className="hx-mHead"><h2>{format(month, 'MMMM yyyy')}</h2></div>
      <div className="hx-dow" aria-hidden="true">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="hx-grid7">
        {days.map(day => {
          const inMonth = isSameMonth(day, month)
          const inRange = isWithinInterval(day, { start: rangeStart, end: rangeEnd })
          const iso = ISO(day)
          if (!inMonth) return <span key={iso} className="hx-heat hx-out" aria-hidden="true" />
          if (!inRange) return <span key={iso} className="hx-heat hx-off" aria-hidden="true">{format(day, 'd')}</span>
          const count = counts[iso] || 0
          const mine = myDates.has(iso)
          return (
            <button key={iso} type="button" disabled={readOnly}
              className={`hx-heat ${mine ? 'hx-mine' : ''} ${bestSet.has(iso) ? 'hx-best' : ''}`}
              data-l={levelOf(count, totalMembers)}
              aria-pressed={mine}
              aria-label={`${format(day, 'EEEE, MMMM d')}. ${count} of ${totalMembers} free.${mine ? ' You are free.' : ''}`}
              onClick={() => onToggle(iso)}>
              {format(day, 'd')}
            </button>
          )
        })}
      </div>
    </div>
  )
}
