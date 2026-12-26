import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CaretDown, AirplaneTilt } from '@phosphor-icons/react'
import { wdS, wdL, monL, monS, dnum, toDate, addDays } from '../../lib/plan'
import { marksWords } from '../../lib/tripDays'

function Marks({ m }) {
  if (!m) return <span className="hx-mk" />
  const dots = [...Array(Math.min(m.mine, 3)).fill('m'), ...Array(Math.min(m.others, 3)).fill('o')].slice(0, m.travel ? 2 : 3)
  return <span className="hx-mk">{dots.map((k, i) => <i key={i} className={k === 'o' ? 'hx-o' : ''} />)}{m.travel && <AirplaneTilt weight="fill" />}</span>
}
const sayDay = (d, m, today) => `${d === today ? 'Today, ' : ''}${wdL(d)}, ${monL(d)} ${dnum(d)}, ${marksWords(m)}`

// Every day of the trip as whole weeks. A phone opens it from the month name; a laptop always shows it.
export function TripCalendar({ days, marks, sel, today, onPick }) {
  const first = days[0], last = days[days.length - 1]
  const cells = []
  for (let d = addDays(first, -toDate(first).getDay()); d <= last || cells.length % 7; d = addDays(d, 1)) cells.push(d)
  return (
    <div className="hx-cal">
      <div className="hx-calDow" aria-hidden="true">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <span key={d}>{d}</span>)}</div>
      <div className="hx-calGrid">
        {cells.map((d, i) => {
          const inTrip = d >= first && d <= last
          const label = d === first || dnum(d) === 1 || (i === 0 && inTrip) ? monS(d) : ''
          if (!inTrip) return <span key={d} className="hx-calOut" />
          const m = marks[d]
          return (
            <button type="button" key={d} data-counter onClick={() => onPick(d)} aria-label={sayDay(d, m, today)}
              aria-current={d === sel ? 'date' : undefined}
              className={`hx-calDay ${m ? 'hx-has' : ''} ${d === today ? 'hx-today' : ''} ${d < today ? 'hx-past' : ''}`}>
              <span className="hx-dn">{label && <small>{label}</small>}{dnum(d)}</span><Marks m={m} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function DateNav({ days, marks, sel, today, onPick, open, setOpen, barRef, nudge }) {
  const strip = useRef(null)
  const [swipe, setSwipe] = useState(null)          // the day a swipe has reached: { from: sel, d }
  const month = swipe?.from === sel ? swipe.d : sel
  const first = useRef(true)
  const swiping = useRef(false)

  // Keep the day being read in the middle of the strip.
  useLayoutEffect(() => {
    const s = strip.current, b = s?.querySelector(`[data-d="${sel}"]`)
    swiping.current = false
    if (!b) return
    const left = b.offsetLeft - (s.clientWidth - b.offsetWidth) / 2
    const calm = first.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(left - s.scrollLeft) > s.clientWidth * 2
    s.scrollTo({ left, behavior: calm ? 'auto' : 'smooth' })
    first.current = false
  }, [sel, open, nudge])

  // The month name follows a swipe, so you know where you are before you tap.
  function onScroll() {
    if (!swiping.current) return
    const s = strip.current, mid = s.scrollLeft + s.clientWidth / 2
    const b = [...s.children].find(c => c.offsetLeft + c.offsetWidth >= mid)
    if (b && b.dataset.d.slice(0, 7) !== month.slice(0, 7)) setSwipe({ from: sel, d: b.dataset.d })
  }
  function onKey(e) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const d = days[days.indexOf(e.target.dataset.d) + step]
    if (d) { e.preventDefault(); strip.current.querySelector(`[data-d="${d}"]`).focus() }
  }
  useEffect(() => {
    if (!open) return undefined
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open, setOpen])

  return (
    <>
      <div className="hx-dateBar" ref={barRef}>
        <div className="hx-dateTop">
          <button type="button" className="hx-monthBtn" aria-expanded={open} onClick={() => setOpen(!open)}>
            {monL(month)} {month.slice(0, 4)}<CaretDown className="hx-ic hx-s" weight="bold" />
          </button>
          {days.includes(today) && (sel !== today || month !== sel) && <button type="button" className="hx-link" onClick={() => { setSwipe(null); onPick(today) }}>Today</button>}
        </div>
        {open
          ? <div className="hx-calDrop"><TripCalendar days={days} marks={marks} sel={sel} today={today} onPick={onPick} /></div>
          : (
            <div className={`hx-strip ${days.length <= 7 ? 'hx-fit' : ''}`} ref={strip} onScroll={onScroll}
              onTouchMove={() => { swiping.current = true }} onWheel={() => { swiping.current = true }} onKeyDown={onKey} role="group" aria-label="Days of the trip">
              {days.map(d => (
                <button type="button" key={d} data-d={d} data-counter tabIndex={d === sel ? 0 : -1} onClick={() => onPick(d)}
                  aria-label={sayDay(d, marks[d], today)} aria-current={d === sel ? 'date' : undefined}
                  className={`${marks[d] ? 'hx-has' : ''} ${d === today ? 'hx-today' : ''} ${d < today ? 'hx-past' : ''}`}>
                  <small>{d === today ? 'Today' : wdS(d)}</small><b>{dnum(d)}</b><Marks m={marks[d]} />
                </button>
              ))}
            </div>
          )}
      </div>
      {open && <div className="hx-calScrim" onClick={() => setOpen(false)} />}
    </>
  )
}
