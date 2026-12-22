import { useState, useEffect, useReducer } from 'react'
import { collection, query, where, getDocs } from '../lib/store'
import { db } from '../lib/firebase'
import { undoActivity } from '../lib/activity'
import { formatDistanceToNow, format } from 'date-fns'
import {
  CaretDown, CaretUp, ArrowUUpLeft, CalendarBlank, Lightbulb, ChartBar, Suitcase, ClockCounterClockwise,
} from '@phosphor-icons/react'

// Read-only change log for a trip. Each entry shows a one-line summary, who made
// the change and when; expanding reveals the field-level detail. Reversible
// changes carry an Undo button.

const ENTITY_META = {
  event: { icon: CalendarBlank },
  idea:  { icon: Lightbulb },
  poll:  { icon: ChartBar },
  trip:  { icon: Suitcase },
}

export default function HistoryTab({ tripId, readOnly = false, onChanged }) {
  const [entries, setEntries] = useState(null)   // null = still loading, 'error' on failure
  const [expanded, setExpanded] = useState(null)
  const [undoing, setUndoing] = useState(null)
  const [undoError, setUndoError] = useState('')

  const [version, reload] = useReducer(v => v + 1, 0)

  useEffect(() => {
    let cancelled = false
    getDocs(query(collection(db, 'trip_activity'), where('trip_id', '==', tripId))).then(snap => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      list.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0))
      if (!cancelled) setEntries(list)
    }).catch(() => { if (!cancelled) setEntries('error') })
    return () => { cancelled = true }
  }, [tripId, version])

  async function handleUndo(entry) {
    setUndoing(entry.id); setUndoError('')
    try {
      await undoActivity(entry)
      reload()
      onChanged?.()
    } catch (e) {
      console.warn('undo failed', e)
      setUndoError('That change could not be undone. Try again in a moment.')
    }
    setUndoing(null)
  }

  if (entries === null) return (
    <div role="status" aria-label="Loading changes">
      <div className="hx-skel" style={{ height: 64, marginTop: 14 }} />
      <div className="hx-skel" style={{ height: 64, marginTop: 10 }} />
      <div className="hx-skel" style={{ height: 64, marginTop: 10 }} />
    </div>
  )

  if (entries === 'error') return (
    <div className="hx-empty" style={{ padding: '28px 8px' }}>
      <h2>We couldn't load the changes</h2>
      <p>Check your connection and try again.</p>
      <button type="button" className="hx-btn hx-pri" onClick={() => { setEntries(null); reload() }}>Try again</button>
    </div>
  )

  if (entries.length === 0) return (
    <div className="hx-empty" style={{ padding: '28px 8px' }}>
      <ClockCounterClockwise className="hx-ic" weight="bold" style={{ width: 40, height: 40, margin: '0 auto 12px', color: 'var(--gold)' }} />
      <h2>No changes yet</h2>
      <p>Edits to events, ideas, polls and trip details will show up here, and you can undo them.</p>
    </div>
  )

  return (
    <div>
      {undoError && <p className="hx-err" role="alert" style={{ marginTop: 10 }}>{undoError}</p>}
      {entries.map(entry => {
        const Icon = (ENTITY_META[entry.entity] || { icon: ClockCounterClockwise }).icon
        const isOpen = expanded === entry.id
        const when = entry.created_at?.toDate?.()
        const canUndo = !readOnly && entry.undo?.ops?.length && !entry.undone
        const hasDetails = entry.details?.length > 0
        return (
          <div key={entry.id} className={`hx-hist ${entry.undone ? 'hx-undone' : ''}`}>
            <Icon className="hx-ic" weight="bold" style={{ color: 'var(--gold)', marginTop: 2 }} />
            <div className="hx-m">
              {hasDetails ? (
                <button type="button" onClick={() => setExpanded(isOpen ? null : entry.id)} aria-expanded={isOpen}
                  style={{ textAlign: 'left', width: '100%', minHeight: 44 }}>
                  <b>{entry.summary}</b>
                  <span>
                    {entry.actor_name} · {when ? formatDistanceToNow(when, { addSuffix: true }) : 'just now'}{entry.undone ? ' · undone' : ''}
                    {isOpen ? <CaretUp className="hx-ic hx-s" style={{ display: 'inline', verticalAlign: '-4px', marginLeft: 4 }} /> : <CaretDown className="hx-ic hx-s" style={{ display: 'inline', verticalAlign: '-4px', marginLeft: 4 }} />}
                  </span>
                </button>
              ) : (
                <div style={{ minHeight: 44 }}>
                  <b>{entry.summary}</b>
                  <span>{entry.actor_name} · {when ? formatDistanceToNow(when, { addSuffix: true }) : 'just now'}{entry.undone ? ' · undone' : ''}</span>
                </div>
              )}
              {isOpen && hasDetails && (
                <ul>
                  {entry.details.map((line, i) => <li key={i}>{line}</li>)}
                  {when && <li className="hx-tiny" style={{ listStyle: 'none', marginLeft: -18 }}>{format(when, "EEE, MMM d 'at' h:mm a")}</li>}
                </ul>
              )}
            </div>
            {canUndo && (
              <button type="button" className="hx-btn hx-sec hx-sm" onClick={() => handleUndo(entry)} disabled={undoing === entry.id}
                aria-label={`Undo: ${entry.summary}`}>
                <ArrowUUpLeft className="hx-ic hx-s" weight="bold" />{undoing === entry.id ? 'Undoing…' : 'Undo'}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
