import test from 'node:test'
import assert from 'node:assert/strict'
import { clashes, clashLine, seenBy } from './visibility.js'

const members = [{ id: 'e', full_name: 'Eli Mai' }, { id: 'n', full_name: 'Nate' }, { id: 'na', full_name: 'Nadia' }, { id: 'c', full_name: 'Cameron' }]
const busy = [{ user_id: 'na', date: 'd', start_time: '14:00', end_time: '22:00' }, { user_id: 'c', date: 'd', start_time: '14:00', end_time: '22:00' }]
const ask = x => clashes({ who: ['e', 'na', 'c'], date: 'd', items: [], busy, meId: 'e', ...x }).map(c => clashLine(c, members, false))

test('says who can see it, me first, whoever made it included', () => {
  assert.equal(seenBy({ assigned_to: ['n'], created_by: 'e' }, members, 'e'), 'you and Nate')
  assert.equal(seenBy({ assigned_to: ['na', 'n', 'e'], created_by: 'e' }, members, 'e'), 'you, Nadia and Nate')
  assert.equal(seenBy({ assigned_to: [], created_by: 'e' }, members, 'e'), 'you')
})

test('people busy at the same hours share one line, with no reason given', () => {
  assert.deepEqual(ask({ time: '18:00', endTime: '20:00' }), ['Nadia and Cameron are busy 14:00 to 22:00.'])
  assert.deepEqual(ask({ time: '09:00', endTime: '10:00' }), [])
  assert.deepEqual(ask({ time: '13:30' }), ['Nadia and Cameron are busy 14:00 to 22:00.'], 'no end means an hour')
  assert.deepEqual(ask({ time: '12:00', endTime: '14:00' }), [], 'back to back is fine')
  assert.deepEqual(ask({ time: null }), ['Nadia and Cameron are busy 14:00 to 22:00.'], 'all day')
  assert.deepEqual(ask({ time: '18:00', who: ['e'] }), [])
  assert.deepEqual(ask({ time: '09:00', busy: [{ user_id: 'na', date: 'd', start_time: null, end_time: null }] }), ['Nadia is busy all day.'])
})

test('plans you can see are named, and the event being edited is not its own clash', () => {
  const items = [{ id: 'i1', evId: 'x', k: 'ev', date: 'd', s: 19, e: 20, title: 'Dinner', who: ['e', 'n'] }]
  assert.deepEqual(ask({ time: '19:30', busy: [], items }), ['You have Dinner, 19:00 to 20:00.'])
  assert.deepEqual(ask({ time: '19:30', busy: [], items, skip: 'x' }), [])
})
