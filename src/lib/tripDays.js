// Which marks a day gets on the date strip and the calendar.
export function dayMarks(items, mineFn) {
  const by = {}
  for (const it of items) {
    if (it.k === 'in' || it.k === 'out' || it.k === 'arr') continue
    const d = (by[it.date] ||= { mine: 0, others: 0, travel: false })
    if (it.k === 'leg') d.travel = true
    else if (mineFn(it)) d.mine++
    else d.others++
  }
  return by
}
export function marksWords(m) {
  if (!m) return 'nothing planned'
  const n = m.mine + m.others
  return [n && `${n} ${n === 1 ? 'event' : 'events'}`, m.travel && 'a flight or drive'].filter(Boolean).join(' and ')
}
// Days in order, with runs of two or more empty days folded into one row.
// `solo` is a day someone jumped to: it always stands on its own.
export function foldDays(days, busy, { solo, today, open }) {
  const out = []
  let run = []
  const flush = () => {
    if (run.length > 1 && !open.has(run[0])) out.push({ gap: true, from: run[0], to: run[run.length - 1], n: run.length })
    else run.forEach(date => out.push({ date }))
    run = []
  }
  for (const d of days) {
    if (busy.has(d) || d === solo || d === today) { flush(); out.push({ date: d }) } else run.push(d)
  }
  flush()
  return out
}
