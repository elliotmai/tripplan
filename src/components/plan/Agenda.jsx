import { Fragment } from 'react'
import { LockSimple, EyeSlash, CaretDown, CaretUp, CaretRight, ClockClockwise, Plus } from '@phosphor-icons/react'
import { PersonDots } from '../../ui/Fields'
import ItemIcon from './ItemIcon'
import WxIcon from './WxIcon'
import { formatTemp } from '../../lib/format'
import { seenBy } from '../../lib/visibility'
import { dayDiff, fmtH, rangeWords, wdS, wdL, monL, monS, dnum } from '../../lib/plan'

const names = (who, byId, meId) => who.map(id => (id === meId ? 'You' : byId[id]?.full_name?.split(' ')[0])).filter(Boolean)
const landsOn = n => (n === 0 ? '' : n === 1 ? ' next day' : n === -1 ? ' the day before' : ` ${n} days later`)
const andList = a => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)

function Row({ it, privacy, mine, isNext, now, hour12, byId, meId, onOpen }) {
  const done = (it.s != null && it.endMs != null && it.endMs <= now) || (it.allDay && it.dayEndMs <= now)
  const isNow = it.s != null && it.endMs != null && it.startMs <= now && it.endMs > now
  if (it.k !== 'ev') {
    const who = it.who.includes(meId) && it.who.length === 1 ? '' : andList(names(it.who, byId, meId))
    const r = it.ref
    const what = it.k === 'leg' ? [r.from, r.to].filter(Boolean).join(' to ') || it.title : it.k === 'arr' ? `Lands in ${r.to || ''}` : it.k === 'in' ? `Check in, ${r.name || 'your stay'}` : `Check out, ${r.name || 'your stay'}`
    const when = it.k === 'leg' && r.arrive_at
      ? `${fmtH(it.s, hour12)}, lands ${fmtH(+r.arrive_at.slice(11, 13) + r.arrive_at.slice(14, 16) / 60, hour12)}${landsOn(dayDiff(r.arrive_at.slice(0, 10), it.date))}`
      : fmtH(it.s, hour12)
    return (
      <button type="button" onClick={() => onOpen(it)} className={`hx-agQuiet ${mine ? 'hx-mine' : ''} ${isNext ? 'hx-isnext' : ''} ${done ? 'hx-done' : ''}`}>
        <ItemIcon item={it} className="hx-ic hx-s" />
        <span className="hx-m">{who && <b>{who}</b>} <span>{what}</span></span>
        <span className="hx-when">{when}</span>
      </button>
    )
  }
  return (
    <button type="button" onClick={() => onOpen(it)} className={`hx-agEv ${mine ? 'hx-mine' : ''} ${isNext ? 'hx-isnext' : ''} ${done ? 'hx-done' : ''}`}>
      <span className="hx-m"><b>{it.title}</b>
        <span className="hx-meta">
          {it.s != null && <span className="hx-when">{rangeWords(it, hour12)}</span>}
          {isNext && <span className="hx-nextTag">Next</span>}
          {isNow && <span className="hx-nowTag">Now</span>}
          {it.place && <span className="hx-pl">{it.place.split(',')[0]}</span>}
          {it.booked === 'needs' && <span className="hx-need">Needs booking</span>}
          {privacy && <span className="hx-lockTag">{it.ref.visibility === 'secret' ? <EyeSlash weight="bold" aria-hidden="true" /> : <LockSimple weight="bold" aria-hidden="true" />}Only {privacy}</span>}
          {!mine && <span className="hx-otherWho"><PersonDots people={it.who.map(id => byId[id]).filter(Boolean)} />{andList(names(it.who, byId))}</span>}
        </span>
      </span>
      <ItemIcon item={it} />
    </button>
  )
}

// The whole trip as one list: the date down the left edge, what is happening on the right.
export default function Agenda({ rows, byDay, wx, tempUnit, today, next, now, hour12, byId, meId, mineFn, canEdit, flash,
  past, onPast, onOpen, onOpenDay, onOpenGap, onAdd }) {
  return (
    <div className="hx-agenda">
      {past && (
        <button type="button" className="hx-pastFold" aria-expanded={past.open} onClick={onPast}>
          {past.open ? <CaretUp className="hx-ic hx-s" weight="bold" /> : <ClockClockwise className="hx-ic hx-s" weight="bold" />}
          <span>{past.open ? 'Hide earlier days' : `Earlier, ${monS(past.from)} ${dnum(past.from)} to ${monS(past.to)} ${dnum(past.to)}`}</span>
          {!past.open && <small>{past.n} {past.n === 1 ? 'event' : 'events'}</small>}
        </button>
      )}
      {rows.map((r, i) => {
        const d = r.date || r.from
        const before = rows[i - 1]
        const head = before && (before.to || before.date).slice(0, 7) !== d.slice(0, 7) ? <h2 className="hx-agMonth">{monL(d)}</h2> : null
        if (r.gap) {
          const sameM = r.from.slice(0, 7) === r.to.slice(0, 7)
          return (
            <Fragment key={d}>{head}
              <button type="button" className="hx-agGap" data-day={d} onClick={() => onOpenGap(r.from)} aria-label={`${monS(r.from)} ${dnum(r.from)} to ${monS(r.to)} ${dnum(r.to)}, nothing planned. Show these ${r.n} days`}>
                <span>{monS(r.from)} {dnum(r.from)} to {sameM ? '' : `${monS(r.to)} `}{dnum(r.to)}</span><span>Nothing planned</span><CaretDown className="hx-ic hx-s" weight="bold" />
              </button>
            </Fragment>
          )
        }
        const its = byDay[d] || []
        const w = wx[d]
        const timed = its.filter(i => i.k === 'ev' && i.s != null).length
        return (
          <Fragment key={d}>{head}
            <section className={`hx-agDay ${d === today ? 'hx-today' : ''} ${d < today ? 'hx-past' : ''} ${flash === d ? 'hx-flash' : ''}`} data-day={d} aria-label={`${wdL(d)}, ${monL(d)} ${dnum(d)}`}>
              <button type="button" className="hx-agDate" onClick={() => onOpenDay(d)} aria-label={`Open ${wdL(d)}, ${monL(d)} ${dnum(d)}${w ? `. ${w.label}, high ${formatTemp(w.maxTemp, tempUnit)}` : ''}`}>
                <small>{d === today ? 'Today' : wdS(d)}</small><b>{dnum(d)}</b>
                {w && <span className="hx-agWx"><WxIcon code={w.code} className="hx-ic" />{formatTemp(w.maxTemp, tempUnit).replace(/[CF]$/, '')}</span>}
              </button>
              <div className="hx-agItems">
                {its.map(it => <Row key={it.id} it={it} privacy={it.k === 'ev' && it.ref.visibility ? seenBy(it.ref, Object.values(byId), meId) : null} mine={mineFn(it)} isNext={next?.id === it.id} now={now} hour12={hour12} byId={byId} meId={meId} onOpen={onOpen} />)}
                {!its.length && (canEdit && d >= today
                  ? <button type="button" className="hx-agNone" onClick={() => onAdd(d)}>Nothing planned<span><Plus className="hx-ic hx-s" weight="bold" />Add</span></button>
                  : <p className="hx-agNone">Nothing planned</p>)}
                {timed > 1 && <button type="button" className="hx-agMore" onClick={() => onOpenDay(d)}>See {wdL(d)} on the dial<CaretRight className="hx-ic hx-s" weight="bold" /></button>}
              </div>
            </section>
          </Fragment>
        )
      })}
    </div>
  )
}
