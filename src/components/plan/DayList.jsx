import { Check, Plus } from '@phosphor-icons/react'
import { PersonDots } from '../../ui/Fields'
import ItemIcon from './ItemIcon'
import { fmtH, isMine } from '../../lib/plan'

function TimeCell({ it, hour12 }) {
  if (it.s == null) return <span className="hx-t">All day</span>
  const t = fmtH(it.s, hour12)
  const [n, ap] = t.split(' ')
  return <span className="hx-t">{n}{ap && <small>{ap}</small>}</span>
}

function WhoTag({ it, mine, byId }) {
  if (mine) return <span className={`hx-mineTag ${it.who.length ? '' : 'hx-open'}`}>{it.who.length ? 'You' : 'Open'}</span>
  const people = it.who.map(id => byId[id]).filter(Boolean)
  return (
    <span className="hx-otherWho">
      <PersonDots people={people} />
      {people.map(p => p.full_name?.split(' ')[0]).join(' and ')}
    </span>
  )
}

export default function DayList({ rows, next, now, meId, observer, hour12, byId, onOpen, onFree }) {
  return (
    <div className="hx-rows">
      {rows.map((r, i) => {
        const gap = i ? <div className="hx-gap" key={`g${i}`} /> : null
        if (r.free) {
          return [gap, (
            <button type="button" className="hx-freeRow" key={`f${r.free.s}`} onClick={() => onFree(r.free)}>
              <span className="hx-t">{fmtH(r.free.s, hour12)}</span><Plus className="hx-ic hx-s" weight="bold" />Free until {fmtH(r.free.e, hour12)}
            </button>
          )]
        }
        const it = r.it
        const mine = isMine(it, meId, observer)
        const isNext = next && next.id === it.id
        const done = it.s != null && it.endMs != null && it.endMs <= now
        if (it.k !== 'ev') {
          const tm = it.k === 'arr' ? `Lands ${fmtH(it.s, hour12)}` : fmtH(it.s, hour12)
          return [gap, (
            <button type="button" key={it.id} onClick={() => onOpen(it)}
              className={`hx-quietLine ${mine ? 'hx-mineq' : ''} ${isNext ? 'hx-isnext' : ''} ${done ? 'hx-done' : ''}`}>
              <span className="hx-t">{tm}</span><span className="hx-ci"><ItemIcon item={it} /></span>
              <span className="hx-m">{it.title}{it.k === 'leg' && it.ref.number ? ` · ${it.ref.number}` : ''}
                {isNext && <span className="hx-tag" style={{ minHeight: 20, padding: '0 8px', fontSize: 'var(--t-xs)', marginLeft: 8 }}>Next</span>}
                {!mine && <> <PersonDots people={it.who.map(id => byId[id]).filter(Boolean)} /></>}
              </span>
            </button>
          )]
        }
        const isNow = it.s != null && it.startMs <= now && it.endMs > now
        return [gap, (
          <button type="button" key={it.id} onClick={() => onOpen(it)}
            className={`hx-ev ${mine ? 'hx-mine' : 'hx-other'} ${isNext ? 'hx-isnext' : ''} ${it.type === 'note' ? 'hx-quiet' : ''} ${done ? 'hx-done' : ''}`}>
            <TimeCell it={it} hour12={hour12} />
            <span className="hx-m"><b>{it.title}</b>
              <span>
                <WhoTag it={it} mine={mine} byId={byId} />
                {isNext && <span className="hx-nextTag">Next</span>}
                {isNow && <span className="hx-nowTag">Now</span>}
                {it.place && <span>{it.place.split(',')[0]}</span>}
                {it.booked === 'needs' && <span className={mine ? 'hx-need' : ''}>Needs booking</span>}
                {it.booked === 'booked' && <span><Check className="hx-ic hx-s" weight="bold" />Booked</span>}
              </span>
            </span>
            <span className="hx-ci"><ItemIcon item={it} /></span>
          </button>
        )]
      })}
    </div>
  )
}
