import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { createLink, preview, join, JoinError, target } = createRequire(import.meta.url)('../../netlify/lib/joinLinks.cjs')

/** An in-memory stand-in for the docs table. */
function fake(seed = {}) {
  const store = new Map(Object.entries(seed))
  const key = (c, id) => `${c}/${id}`
  return {
    store,
    async get(c, id) { const d = store.get(key(c, id)); return d ? { id, data: d } : null },
    async find(c, field, value, extra = {}) {
      const all = [...store].filter(([k]) => k.startsWith(`${c}/`)).map(([k, data]) => ({ id: k.slice(c.length + 1), data }))
      const wanted = { [field]: value, ...(extra['data->>user_id'] ? { user_id: extra['data->>user_id'].replace('eq.', '') } : {}) }
      return all.filter((r) => Object.entries(wanted).every(([f, v]) => String(r.data[f]) === v))
    },
    async insert(c, id, data) { store.set(key(c, id), data) },
    async remove(c, id) { store.delete(key(c, id)) },
  }
}
const trip = { 'trips/t1': { name: 'Lake week', destination: 'Tahoe', start_date: '2027-06-01', end_date: '2027-06-07' }, 'trip_members/m1': { trip_id: 't1', user_id: 'owner' } }
const T = 'A'.repeat(32)

test('only a traveler makes the link, and asking again gives the same one', async () => {
  const api = fake(trip)
  await assert.rejects(() => createLink(api, { trip: 't1' }, 'stranger'), (e) => e.status === 403)
  const a = await createLink(api, { trip: 't1' }, 'owner', { now: 1000, random: () => T })
  const b = await createLink(api, { trip: 't1' }, 'owner', { now: 2000, random: () => 'B'.repeat(32) })
  assert.equal(a.token, b.token)
})

test('reset replaces the old link, so the old one stops working', async () => {
  const api = fake(trip)
  await createLink(api, { trip: 't1' }, 'owner', { now: 1000, random: () => T })
  const fresh = await createLink(api, { trip: 't1', reset: true }, 'owner', { now: 2000, random: () => 'B'.repeat(32) })
  assert.equal(fresh.token, 'B'.repeat(32))
  await assert.rejects(() => preview(api, T, { now: 3000 }), (e) => e.status === 404)
})

test('the preview shows the trip, nothing more, and expired links are refused', async () => {
  const api = fake(trip)
  const { token, expires_at } = await createLink(api, { trip: 't1' }, 'owner', { now: 1000, random: () => T })
  assert.deepEqual(await preview(api, token, { now: 2000 }), { name: 'Lake week', destination: 'Tahoe', start_date: '2027-06-01', end_date: '2027-06-07', travelers: 1 })
  await assert.rejects(() => preview(api, token, { now: expires_at + 1 }), (e) => e.status === 410)
  await assert.rejects(() => preview(api, 'nope'), (e) => e instanceof JoinError && e.status === 404)
})

test('joining adds a traveler once, and tells the trip', async () => {
  const api = fake(trip)
  const { token } = await createLink(api, { trip: 't1' }, 'owner', { now: 1000, random: () => T })
  let n = 0
  const out = await join(api, token, { id: 'sam', name: 'Sam' }, { now: 2000, random: () => `id${n++}` })
  assert.deepEqual(out, { trip_id: 't1', already: false })
  assert.equal(api.store.get('trip_members/id0').user_id, 'sam')
  assert.equal(api.store.get('trip_members/id0').role, 'member')
  assert.equal(api.store.get('trip_activity/id1').actor_name, 'Sam')
  assert.deepEqual(await join(api, token, { id: 'sam', name: 'Sam' }, { now: 3000 }), { trip_id: 't1', already: true })
})

test('a test deploy never touches real trips unless its own database key is set', () => {
  assert.throws(() => target('dev--wander-tripplanner.netlify.app', { SUPABASE_SERVICE_ROLE_KEY: 'x' }), (e) => e.status === 503)
  assert.match(target('dev--wander-tripplanner.netlify.app', { DEV_SUPABASE_SERVICE_ROLE_KEY: 'x' }).url, /tlnexcgdobbgqmlgvujg/)
  assert.match(target('wander.flyingdoublemranch.com', { SUPABASE_SERVICE_ROLE_KEY: 'x' }).url, /fcjiummxpacwriwopcho/)
})
