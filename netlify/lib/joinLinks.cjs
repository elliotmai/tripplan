// Trip join links: a member makes a link, anyone signed in to Hive who opens
// it can join the trip as a traveler. All of it runs here, on Wander's server,
// because the row rules only let a traveler add someone (a stranger cannot add
// themself). The link is a random token stored as a doc in `trip_join_links`
// (id = token); no one but this server can read or write that collection.
//
//   POST /api/joinLinkCreate  { trip, reset? }  Bearer → { token, expires_at }   a traveler only
//   GET  /api/joinPreview?token=…                       → { name, destination, start_date, end_date, travelers }
//   POST /api/joinTrip        { token }          Bearer → { trip_id, already }
//
// Environment (functions): SUPABASE_SERVICE_ROLE_KEY. On dev-- and sandbox--
// deploys the same names with DEV_ in front (DEV_SUPABASE_SERVICE_ROLE_KEY)
// are used against Hive's dev database; without them these answer 503 there,
// so a test deploy can never write to the real trips.
const { randomBytes } = require('node:crypto')

const PROD = { url: 'https://fcjiummxpacwriwopcho.supabase.co', publishable: 'sb_publishable_fZo1FUg_j4O1EHH-W2Jr1A_4P8W3o2S', key: 'SUPABASE_SERVICE_ROLE_KEY' }
const DEV = { url: 'https://tlnexcgdobbgqmlgvujg.supabase.co', publishable: 'sb_publishable_sQF-X7NXiKpI4-7Rq5EyPw_QYkP-NEu', key: 'DEV_SUPABASE_SERVICE_ROLE_KEY' }
const LIFETIME_MS = 30 * 24 * 60 * 60 * 1000
const TOKEN = /^[A-Za-z0-9_-]{32,64}$/
const ID = /^[A-Za-z0-9_-]{1,128}$/

class JoinError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

function target(host, env = process.env) {
  const cfg = /^(dev|sandbox)--/.test(String(host || '')) ? DEV : PROD
  const key = env[cfg.key]
  if (!key) throw new JoinError(503, 'Join links are not set up on this site yet.')
  return { ...cfg, serviceKey: key }
}

function makeApi(cfg, f = fetch) {
  const h = () => ({ apikey: cfg.serviceKey, authorization: `Bearer ${cfg.serviceKey}`, 'accept-profile': 'wander', 'content-profile': 'wander', 'content-type': 'application/json' })
  const docs = `${cfg.url}/rest/v1/docs`
  const ok = async (res) => { if (!res.ok) throw new JoinError(502, `Database answered ${res.status}`); return res }
  return {
    async get(collection, id) {
      const res = await ok(await f(`${docs}?collection=eq.${encodeURIComponent(collection)}&id=eq.${encodeURIComponent(id)}&select=id,data`, { headers: h() }))
      return (await res.json())[0] || null
    },
    async find(collection, field, value, extra = {}) {
      const q = new URLSearchParams({ collection: `eq.${collection}`, select: 'id,data', [`data->>${field}`]: `eq.${value}`, ...extra })
      return (await (await ok(await f(`${docs}?${q}`, { headers: h() }))).json())
    },
    async insert(collection, id, data) {
      await ok(await f(docs, { method: 'POST', headers: h(), body: JSON.stringify({ collection, id, data }) }))
    },
    async remove(collection, id) {
      await ok(await f(`${docs}?collection=eq.${encodeURIComponent(collection)}&id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: h() }))
    },
    async user(req) {
      const token = String(req.headers?.authorization || req.headers?.Authorization || '').replace(/^Bearer\s+/i, '').trim()
      if (!token) throw new JoinError(401, 'Sign in to Wander first.')
      const res = await f(`${cfg.url}/auth/v1/user`, { headers: { apikey: cfg.publishable, authorization: `Bearer ${token}` } })
      if (!res.ok) throw new JoinError(401, 'Sign in to Wander first.')
      const u = await res.json()
      if (!u?.id) throw new JoinError(401, 'Sign in to Wander first.')
      return { id: u.id, name: u.user_metadata?.full_name || u.user_metadata?.name || (u.email || '').split('@')[0] || 'Someone' }
    },
  }
}

const isTraveler = async (api, tripId, uid) => (await api.find('trip_members', 'trip_id', tripId, { 'data->>user_id': `eq.${uid}`, limit: '1' })).length > 0

/** The trip's live link (made if there is none, or if `reset`). */
async function createLink(api, { trip, reset = false }, uid, { now = Date.now(), random = () => randomBytes(24).toString('base64url') } = {}) {
  if (!ID.test(String(trip || ''))) throw new JoinError(400, 'Which trip?')
  if (!(await isTraveler(api, trip, uid))) throw new JoinError(403, 'Only people on the trip can make its link.')
  const links = await api.find('trip_join_links', 'trip_id', trip)
  const live = links.filter((l) => l.data.expires_at > now).sort((a, b) => b.data.expires_at - a.data.expires_at)
  if (reset) await Promise.all(links.map((l) => api.remove('trip_join_links', l.id)))
  else if (live[0]) return { token: live[0].id, expires_at: live[0].data.expires_at }
  const token = random()
  const data = { trip_id: trip, created_by: uid, created_at: now, expires_at: now + LIFETIME_MS }
  await api.insert('trip_join_links', token, data)
  return { token, expires_at: data.expires_at }
}

async function linkFor(api, token, now) {
  if (!TOKEN.test(String(token || ''))) throw new JoinError(404, 'This link is not valid.')
  const link = await api.get('trip_join_links', token)
  if (!link) throw new JoinError(404, 'This link is not valid any more. Ask for a new one.')
  if (!(link.data.expires_at > now)) throw new JoinError(410, 'This link has expired. Ask for a new one.')
  return link.data
}

/** What the page shows before someone joins: the trip's name and dates only. */
async function preview(api, token, { now = Date.now() } = {}) {
  const link = await linkFor(api, token, now)
  const trip = await api.get('trips', link.trip_id)
  if (!trip) throw new JoinError(404, 'This trip is gone.')
  const members = await api.find('trip_members', 'trip_id', link.trip_id)
  const t = trip.data
  return { name: t.name || 'A trip', destination: t.destination || null, start_date: t.start_date || null, end_date: t.end_date || null, travelers: members.length }
}

/** Add this person as a traveler. Joining twice is fine. */
async function join(api, token, user, { now = Date.now(), random = () => randomBytes(12).toString('base64url') } = {}) {
  const link = await linkFor(api, token, now)
  const trip = await api.get('trips', link.trip_id)
  if (!trip) throw new JoinError(404, 'This trip is gone.')
  if (await isTraveler(api, link.trip_id, user.id)) return { trip_id: link.trip_id, already: true }
  await api.insert('trip_members', random(), { trip_id: link.trip_id, user_id: user.id, role: 'member', created_at: { $ts: now }, joined_by: 'link' })
  // The trip's activity: shows in History and tells the other travelers.
  await api.insert('trip_activity', random(), {
    trip_id: link.trip_id, actor_id: user.id, actor_name: user.name, action: 'create', entity: 'member',
    summary: 'Joined the trip from an invite link', details: [], undo: null, undone: false, created_at: { $ts: now },
  }).catch(() => {})
  return { trip_id: link.trip_id, already: false }
}

/** Express-style handlers, as wanderApi's others, built on the pieces above. */
function handlers(deps = {}) {
  const run = (fn) => async (req, res) => {
    try {
      const host = req.headers?.['x-forwarded-host'] || req.headers?.host
      const api = deps.api || makeApi(target(host), deps.fetch)
      res.set('Cache-Control', 'no-store')
      return res.json(await fn(api, req))
    } catch (e) {
      if (e instanceof JoinError) return res.status(e.status).json({ error: e.message })
      console.error('[join links]', e)
      return res.status(500).json({ error: 'Something went wrong. Try again.' })
    }
  }
  const post = (fn) => run(async (api, req) => {
    if (req.method !== 'POST') throw new JoinError(405, 'POST this.')
    return fn(api, req)
  })
  return {
    joinLinkCreate: post(async (api, req) => createLink(api, req.body || {}, (await api.user(req)).id)),
    joinPreview: run(async (api, req) => preview(api, req.query?.token)),
    joinTrip: post(async (api, req) => join(api, req.body?.token, await api.user(req))),
  }
}

module.exports = { JoinError, target, makeApi, createLink, preview, join, handlers, LIFETIME_MS }
