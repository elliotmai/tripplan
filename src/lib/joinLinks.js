import { supabase } from './supabase'

// Trip join links: Wander's server makes them and checks them
// (netlify/lib/joinLinks.cjs). Whoever opens one signed in can join the trip.

async function call(path, { method = 'GET', body } = {}) {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || 'Something went wrong. Try again.')
  return out
}

export const linkUrl = token => `${window.location.origin}/join/${token}`

/** The trip's join link; `reset` makes a new one and ends the old. → { token, expires_at } */
export const getJoinLink = (trip, reset = false) => call('/api/joinLinkCreate', { method: 'POST', body: { trip, reset } })

/** What the join page shows → { name, destination, start_date, end_date, travelers } */
export const previewJoin = token => call(`/api/joinPreview?token=${encodeURIComponent(token)}`)

/** → { trip_id, already } */
export const joinTrip = token => call('/api/joinTrip', { method: 'POST', body: { token } })
