import test from 'node:test'
import assert from 'node:assert/strict'
import { dayMarks, marksWords, foldDays } from './tripDays.js'

const days = ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']
const opts = { solo: null, today: '2026-12-26', open: new Set() }

test('two or more empty days in a row fold into one row', () => {
  assert.deepEqual(foldDays(days, new Set(['2026-11-28', '2026-12-02']), opts), [
    { date: '2026-11-28' }, { gap: true, from: '2026-11-29', to: '2026-12-01', n: 3 }, { date: '2026-12-02' },
  ])
})
test('one empty day stays a day', () => {
  assert.ok(foldDays(days.slice(0, 3), new Set(['2026-11-28', '2026-11-30']), opts).every(r => r.date))
})
test('today and a day someone jumped to always stand on their own', () => {
  const rows = foldDays(days, new Set(), { ...opts, solo: '2026-11-30' })
  assert.deepEqual(rows.map(r => r.date || r.n), [2, '2026-11-30', 2])
  assert.equal(foldDays(days, new Set(), { ...opts, today: '2026-11-28' })[0].date, '2026-11-28')
})
test('an opened run shows every day', () => {
  assert.equal(foldDays(days, new Set(), { ...opts, open: new Set(['2026-11-28']) }).length, 5)
})
test('marks count events, note travel and skip check-ins', () => {
  const m = dayMarks([
    { date: 'a', k: 'ev', mine: true }, { date: 'a', k: 'ev' }, { date: 'a', k: 'leg' }, { date: 'b', k: 'in' },
  ], i => !!i.mine)
  assert.deepEqual(m, { a: { mine: 1, others: 1, travel: true } })
  assert.equal(marksWords(m.a), '2 events and a flight or drive')
  assert.equal(marksWords(m.b), 'nothing planned')
})
