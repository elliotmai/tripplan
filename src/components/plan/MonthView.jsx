import { monL, wdL, isoDay, tripDays } from '../../lib/plan'
import { formatTemp } from '../../lib/format'
import WxIcon from './WxIcon'

export default function MonthView({ trip, items, weather, sel, today, tempUnit, mineFn, onPick }) {
  const days = tripDays(trip)
  const months = [...new Set(days.map(d => d.slice(0, 7)))]
  const wx = Object.fromEntries((weather || []).map(w => [w.date, w]))
  return (
    <div className="hx-month">
      {months.map(ym => {
        const [y, m] = ym.split('-').map(Number)
        const pad = new Date(y, m - 1, 1).getDay()
        const nd = new Date(y, m, 0).getDate()
        const cells = []
        for (let i = 0; i < pad; i++) cells.push(<div className="hx-cell hx-out" key={`p${i}`} />)
        for (let d = 1; d <= nd; d++) {
          const ds = isoDay(new Date(y, m - 1, d))
          if (!days.includes(ds)) { cells.push(<div className="hx-cell hx-out" key={ds}>{d}</div>); continue }
          const its = items.filter(x => x.date === ds && x.k === 'ev')
          const w = wx[ds]
          cells.push(
            <button type="button" key={ds} className={`hx-cell ${ds === today ? 'hx-today' : ''} ${ds === sel ? 'hx-sel' : ''}`}
              onClick={() => onPick(ds)}
              aria-label={`${wdL(ds)} ${monL(ds)} ${d}, ${its.length} ${its.length === 1 ? 'event' : 'events'}${w ? `, ${w.label}` : ''}`}>
              {d}
              {w && <><WxIcon code={w.code} /><small>{formatTemp(w.maxTemp, tempUnit)}</small></>}
              <span className="hx-dots">{its.slice(0, 4).map(x => <i key={x.id} className={mineFn(x) ? '' : 'hx-o'} />)}</span>
            </button>,
          )
        }
        return (
          <div key={ym}>
            <div className="hx-mHead"><h2>{monL(`${ym}-01`)} {y}</h2></div>
            <div className="hx-dow">{'SMTWTFS'.split('').map((c, i) => <span key={i} aria-label={wdL(isoDay(new Date(2023, 0, 1 + i)))}>{c}</span>)}</div>
            <div className="hx-grid7">{cells}</div>
          </div>
        )
      })}
      <p className="hx-note">Tap a day to see its plan. Filled dots are yours or open, hollow dots belong to others.</p>
    </div>
  )
}
