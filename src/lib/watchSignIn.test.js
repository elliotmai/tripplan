import { test } from 'node:test'
import assert from 'node:assert/strict'
import { watchSignIn } from './watchSignIn.js'

const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

/** A stand-in for supabase.auth; `emit` sends an event the way Supabase does. */
function fakeAuth(getSession) {
  let emit
  let stopped = false
  const auth = {
    getSession,
    onAuthStateChange: (cb) => {
      emit = cb
      return { data: { subscription: { unsubscribe: () => { stopped = true; } } } }
    },
  }
  return { auth, emit: (...args) => emit(...args), stopped: () => stopped }
}
const reads = async () => ({ data: { session: null }, error: null })
const throws = async () => { throw new Error('Auth session missing!'); }

test('a saved sign-in that has run out and cannot renew counts as signed out', async () => {
  const seen = []
  watchSignIn(fakeAuth(throws).auth, (event, session) => seen.push([event, session]))
  await settle()
  assert.deepEqual(seen, [['INITIAL_SESSION', null]])
})

test('Supabase is the only one to answer when the sign-in reads fine', async () => {
  const seen = []
  const { auth, emit } = fakeAuth(reads)
  watchSignIn(auth, (event) => seen.push(event))
  await settle()
  assert.deepEqual(seen, [])
  emit('SIGNED_IN', { user: { id: 'u' } })
  assert.deepEqual(seen, ['SIGNED_IN'])
})

test('someone Supabase already reported is never signed out by this', async () => {
  const seen = []
  const { auth, emit } = fakeAuth(throws)
  watchSignIn(auth, (event) => seen.push(event))
  emit('SIGNED_IN', { user: { id: 'u' } })
  await settle()
  assert.deepEqual(seen, ['SIGNED_IN'])
})

test('nothing is said once nobody is listening', async () => {
  const seen = []
  const { auth, stopped } = fakeAuth(throws)
  watchSignIn(auth, (event) => seen.push(event))()
  await settle()
  assert.deepEqual(seen, [])
  assert.deepEqual(stopped(), true)
})
