import { supabase } from './supabase'

// Phone notifications: Hive sends them (through ntfy), and each person's phone
// subscribes to their own private address. Wander only asks Hive for that
// address and for the switch that turns Wander's notifications on and off.

const HIVE_DEV = 'https://dev--fridge-board-7u23.netlify.app'
const HIVE_PROD = 'https://hive.flyingdoublemranch.com'
const onBranchDeploy = typeof window !== 'undefined' && /^(dev|sandbox)--/.test(window.location.hostname)
const HIVE = onBranchDeploy ? HIVE_DEV : HIVE_PROD

async function hive(path, body) {
  const { data } = await supabase.auth.getSession()
  const res = await fetch(`${HIVE}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${data.session?.access_token}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || 'Notifications are unavailable right now.')
  return out
}

/** { topic, server, web, app }: where this person's phone subscribes. */
export const mySubscription = () => hive('/api/notify/me')
/** A test notification to this person's phone. */
export const sendTest = () => hive('/api/notify/test', {})
/** { prefs: { apps_off, quiet_start, quiet_end, time_zone } } */
export const myPrefs = () => hive('/api/notify/prefs')
export const savePrefs = prefs => hive('/api/notify/prefs', prefs)

/** Wander's switch: is it on (not in apps_off)? */
export const wanderOn = prefs => !(prefs?.apps_off || []).includes('wander')
export const withWander = (prefs, on) => ({
  ...prefs,
  apps_off: on ? (prefs.apps_off || []).filter(a => a !== 'wander') : [...new Set([...(prefs.apps_off || []), 'wander'])],
})
