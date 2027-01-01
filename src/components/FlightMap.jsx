import { useState, useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, CircleMarker, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  AirplaneTilt, AirplaneLanding, ArrowsClockwise, Crosshair, UsersThree, X,
  Broadcast, Wrench, Hourglass, WarningCircle, CaretDown, CaretUp, AirplaneTakeoff,
} from '@phosphor-icons/react'
import { fetchFlightPosition, normalizeFlightNumber } from '../lib/flightTracking'
import { resolvePlace } from '../lib/airports'

const POLL_MS = 45_000
const BACKOFF_MS = 180_000  // back off to 3 min after a rate-limit

// Phosphor's AirplaneTilt (fill weight), the same icon set as the rest of Wander.
// Leaflet needs the marker as an HTML string, so the path is inlined here.
const PH_PLANE = 'M215.52,197.26a8,8,0,0,1-1.86,8.39l-24,24A8,8,0,0,1,184,232a7.09,7.09,0,0,1-.79,0,8,8,0,0,1-5.87-3.52l-44.07-66.12L112,183.59V208a8,8,0,0,1-2.34,5.65s-14,14.06-15.88,15.88A7.91,7.91,0,0,1,91,231.41a8,8,0,0,1-10.41-4.35l-.06-.15-14.7-36.76L29,175.42a8,8,0,0,1-2.69-13.08l16-16A8,8,0,0,1,48,144H72.4l21.27-21.27L27.56,78.65a8,8,0,0,1-1.22-12.32l24-24a8,8,0,0,1,8.39-1.86l85.94,31.25L176.2,40.19a28,28,0,0,1,39.6,39.6l-31.53,31.53Z'

function planeIcon(track, dim) {
  const color = dim ? '#B9AE95' : '#F3E2AE'
  const glow = dim ? 'none' : 'drop-shadow(0 0 6px rgba(217,182,90,.8))'
  const size = dim ? 26 : 34
  // The icon points up-right, so turn it back 45° to put the nose north at 0°;
  // rotating by the flight's heading then points it the right way.
  return L.divIcon({
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    html: `<div style="transform: rotate(${(track ?? 0) - 45}deg); transition: transform .5s linear;
             width:40px;height:40px;display:flex;align-items:center;justify-content:center;filter:${glow};
             opacity:${dim ? 0.85 : 1};">
             <svg width="${size}" height="${size}" viewBox="0 0 256 256" fill="${color}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
               <path d="${PH_PLANE}"/>
             </svg>
           </div>`,
  })
}

function Follow({ position, enabled }) {
  const map = useMap()
  useEffect(() => {
    if (enabled && position) map.setView([position.lat, position.lon], map.getZoom(), { animate: true })
  }, [position, enabled, map])
  return null
}

const STATE_COPY = {
  loading: { Icon: Broadcast, title: 'Locating flights…', body: 'Checking the live flight network.' },
  none_airborne: { Icon: AirplaneLanding, title: 'No flights airborne right now', body: 'None of these flights are sharing a live position yet. They show up here by themselves once they are in the air.' },
  none_trackable: { Icon: AirplaneTilt, title: 'No trackable flights', body: 'Add a flight number to a flight on your trip to track it live.' },
  not_configured: { Icon: Wrench, title: 'Tracking not set up', body: 'Live flight tracking has not been turned on for this app yet.' },
  rate_limited: { Icon: Hourglass, title: 'Tracking paused', body: 'Too many lookups at once. Wander slows down and tries again in a few minutes.' },
  error: { Icon: WarningCircle, title: 'Couldn’t reach tracking', body: 'Something went wrong getting positions. Try again in a moment.' },
}

// `flights`: enriched objects from toTrackableFlights (number, from, to,
// travelers[], tripName, tripEmoji). Multiple legs can share a flight number
// (e.g. two people on the same flight); we group by number and merge context.
// `full` is the Flights page: the map fills the screen and everything else floats over it.
// `upcoming` (full only) = flights not in the air yet, drawn as dashed routes and listed.
// `emptyCopy` (full only) = { title, body } shown when there is nothing to list at all.
export default function FlightMap({ flights = [], focusFlight, onClose, embedded = false, full = false, upcoming = [], emptyCopy }) {
  const grouped = useMemo(() => {
    const byNum = new Map()
    for (const f of flights) {
      if (!f.number) continue
      const g = byNum.get(f.number) || {
        number: f.number, from: f.from, to: f.to,
        travelers: new Set(), trips: new Map(),
      }
        ; (f.travelers || []).forEach(t => g.travelers.add(t))
      if (f.tripName) g.trips.set(f.tripName, f.tripEmoji || '✈️')
      if (!g.from) g.from = f.from
      if (!g.to) g.to = f.to
      byNum.set(f.number, g)
    }
    return [...byNum.values()].map(g => ({
      ...g,
      travelers: [...g.travelers],
      trips: [...g.trips.entries()].map(([name, emoji]) => ({ name, emoji })),
    }))
  }, [flights])

  const metaFor = num => grouped.find(g => g.number === num)

  const [positions, setPositions] = useState({})
  const [trails, setTrails] = useState({})
  const [status, setStatus] = useState('loading') // loading|ok|none_airborne|none_trackable|not_configured|error|rate_limited
  const [selected, setSelected] = useState(focusFlight ? normalizeFlightNumber(focusFlight) : null)
  const [follow, setFollow] = useState(true)
  const [updatedAt, setUpdatedAt] = useState(null)

  // Stable identity for the set of flights we're watching. Polling keys off this
  // string, so ordinary re-renders (which rebuild the flights array) don't
  // restart the loop — only an actual change to which flights we track does.
  const numbersKey = useMemo(() => grouped.map(g => g.number).sort().join(','), [grouped])

  // Returns the delay (ms) to wait before the next poll — longer after a 429.
  async function poll() {
    if (grouped.length === 0) { setStatus('none_trackable'); return POLL_MS }
    const results = await Promise.allSettled(grouped.map(g => fetchFlightPosition(g.number)))

    if (results.every(r => r.status === 'rejected' && r.reason?.message === 'not_configured')) {
      setStatus('not_configured'); return POLL_MS
    }

    const nextPos = {}
    let anyAirborne = false
    let anyOk = false
    results.forEach((r, i) => {
      const num = grouped[i].number
      if (r.status === 'fulfilled' && r.value) {
        anyOk = true
        if (r.value.airborne && r.value.position) { nextPos[num] = r.value.position; anyAirborne = true }
        else nextPos[num] = null
      } else {
        nextPos[num] = null
      }
    })

    // Rate limited: back off hard and tell the user, but keep any positions we have.
    const rateLimited = results.some(r => r.status === 'rejected' && r.reason?.upstreamStatus === 429)
    if (rateLimited && !anyOk) {
      setStatus('rate_limited')
      return BACKOFF_MS
    }
    // Every lookup failed for some other reason: say so instead of "nothing airborne".
    if (!anyOk) {
      setStatus('error')
      return POLL_MS
    }

    setPositions(nextPos)
    setTrails(prev => {
      const next = { ...prev }
      for (const [num, pos] of Object.entries(nextPos)) {
        if (!pos) continue
        const pt = [pos.lat, pos.lon]
        const arr = next[num] || []
        const last = arr[arr.length - 1]
        next[num] = (last && last[0] === pt[0] && last[1] === pt[1]) ? arr : [...arr, pt].slice(-200)
      }
      return next
    })
    setUpdatedAt(Date.now())
    setStatus(anyAirborne ? 'ok' : 'none_airborne')
    setSelected(cur => {
      if (cur && nextPos[cur]) return cur
      if (focusFlight && nextPos[normalizeFlightNumber(focusFlight)]) return normalizeFlightNumber(focusFlight)
      return Object.keys(nextPos).find(n => nextPos[n]) || cur
    })
    return rateLimited ? BACKOFF_MS : POLL_MS
  }

  useEffect(() => {
    let stopped = false
    let handle
    async function loop() {
      const delay = await poll().catch(() => { setStatus('error'); return POLL_MS })
      if (!stopped) handle = setTimeout(loop, delay || POLL_MS)
    }
    loop()
    return () => { stopped = true; clearTimeout(handle) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numbersKey])

  // Where each known route starts and ends (full page only).
  const [routes, setRoutes] = useState([])
  const routeKey = full ? [...grouped, ...upcoming].map(g => `${g.number}|${g.from}|${g.to}`).join(';') : ''
  useEffect(() => {
    if (!full) return
    let off = false
    ;(async () => {
      const out = []
      for (const g of [...grouped, ...upcoming]) {
        const [a, b] = await Promise.all([resolvePlace(g.from), resolvePlace(g.to)])
        if (a && b) out.push({ key: g.number + (g._dep || ''), number: g.number, a, b, soon: !!g._dep })
      }
      if (!off) setRoutes(out)
    })()
    return () => { off = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey])
  const [open, setOpen] = useState({ info: true, soon: upcoming.length > 0 && flights.length === 0 })
  const toggle = k => setOpen(o => ({ ...o, [k]: !o[k] }))

  const airborne = Object.entries(positions).filter(([, p]) => p).map(([num, p]) => ({ num, ...p }))
  const sel = selected ? positions[selected] : null
  const selMeta = selected ? metaFor(selected) : null
  const copy = STATE_COPY[status]

  if (full) {
    const ok = status === 'ok'
    const title = ok ? `${airborne.length} flight${airborne.length !== 1 ? 's' : ''} in the air`
      : upcoming.length ? 'Nothing in the air right now' : (emptyCopy?.title || copy.title)
    const sub = ok && selMeta ? `${selected}${[selMeta.from, selMeta.to].filter(Boolean).length ? ' · ' + [selMeta.from, selMeta.to].filter(Boolean).join(' → ') : ''}`
      : upcoming.length ? 'Tracking starts around each departure.' : (emptyCopy?.body || '')
    return (
      <div className="hx-fmMapBox">
        <MapContainer center={ok && sel ? [sel.lat, sel.lon] : [39, -98]} zoom={ok ? 5 : 4} zoomControl={false}
          style={{ height: '100%', width: '100%', background: '#0B0A08' }}>
          <TileLayer maxZoom={16}
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
            attribution='Map &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' />
          <TileLayer maxZoom={16}
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}" />
          {routes.map(r => (
            <div key={r.key}>
              <Polyline positions={[r.a, r.b]} pathOptions={{ color: '#D9B65A', weight: 2, opacity: r.soon ? 0.55 : 0.3, dashArray: '2 8' }} />
              <CircleMarker center={r.a} radius={4} pathOptions={{ color: '#D9B65A', weight: 1.5, fillColor: '#0B0A08', fillOpacity: 1 }} />
              <CircleMarker center={r.b} radius={4} pathOptions={{ color: '#D9B65A', weight: 1.5, fillColor: '#D9B65A', fillOpacity: 1 }} />
            </div>
          ))}
          {airborne.map(ac => {
            const isSel = ac.num === selected
            const trail = trails[ac.num] || []
            return (
              <div key={ac.num}>
                {trail.length > 1 && <Polyline positions={trail} pathOptions={{ color: isSel ? '#D9B65A' : '#8C826B', weight: 2.5, opacity: isSel ? 0.65 : 0.3 }} />}
                <Marker position={[ac.lat, ac.lon]} icon={planeIcon(ac.track, !isSel)} eventHandlers={{ click: () => setSelected(ac.num) }} />
              </div>
            )
          })}
          {ok ? <Follow position={sel} enabled={follow} /> : <FitRoutes routes={routes} />}
        </MapContainer>

        <div className="hx-fmBar">
          <AirplaneTilt className="hx-ic" weight="fill" style={{ color: 'var(--gold)' }} />
          <div className="hx-fmTitle"><b>{title}</b>{sub && <span>{sub}</span>}</div>
          <button type="button" className="hx-btn hx-sec hx-sm hx-icon" aria-label="Refresh flights" onClick={() => poll().catch(() => setStatus('error'))}>
            <ArrowsClockwise className="hx-ic hx-s" weight="bold" />
          </button>
        </div>

        {ok && (
          <button type="button" className="hx-fmFollow hx-fmFollowTop" aria-pressed={follow} onClick={() => setFollow(f => !f)}>
            <Crosshair className="hx-ic hx-s" weight="bold" />{follow ? 'Following' : 'Follow'}
          </button>
        )}

        <div className="hx-fmDock">
          {ok && airborne.length > 1 && (
            <div className="hx-fmChips2">
              {airborne.map(ac => (
                <button key={ac.num} type="button" aria-pressed={ac.num === selected} onClick={() => setSelected(ac.num)}>
                  {metaFor(ac.num)?.trips[0]?.emoji || '✈️'} {ac.num}
                </button>
              ))}
            </div>
          )}
          {ok && sel && selMeta && (
            <section className="hx-fmCard">
              <button type="button" className="hx-fmCardHead" aria-expanded={open.info} onClick={() => toggle('info')}>
                <b>{selected}</b><span>{sel.alt != null ? `${sel.alt.toLocaleString()} ft` : ''}{sel.gspeed != null ? ` · ${sel.gspeed} kt` : ''}</span>
                {open.info ? <CaretDown className="hx-ic hx-s" weight="bold" /> : <CaretUp className="hx-ic hx-s" weight="bold" />}
              </button>
              {open.info && (
                <div className="hx-fmCardBody">
                  <div className="hx-flightGrid">
                    <div><span>Route</span><b>{[sel.orig_iata, sel.dest_iata].filter(Boolean).join(' → ') || [selMeta.from, selMeta.to].filter(Boolean).join(' → ') || '—'}</b></div>
                    <div><span>Altitude</span><b>{sel.alt != null ? `${sel.alt.toLocaleString()} ft` : '—'}</b></div>
                    <div><span>Speed</span><b>{sel.gspeed != null ? `${sel.gspeed} kt` : '—'}</b></div>
                    {sel.type && <div><span>Aircraft</span><b>{sel.type}</b></div>}
                  </div>
                  <FlightContext meta={selMeta} />
                </div>
              )}
            </section>
          )}
          {upcoming.length > 0 && (
            <section className="hx-fmCard">
              <button type="button" className="hx-fmCardHead" aria-expanded={open.soon} onClick={() => toggle('soon')}>
                <AirplaneTakeoff className="hx-ic hx-s" weight="bold" /><b>Coming up</b><span>{upcoming.length} flight{upcoming.length !== 1 ? 's' : ''}</span>
                {open.soon ? <CaretDown className="hx-ic hx-s" weight="bold" /> : <CaretUp className="hx-ic hx-s" weight="bold" />}
              </button>
              {open.soon && (
                <ul className="hx-fmSoonList">
                  {upcoming.map((f, i) => (
                    <li key={`${f.number}-${i}`}>
                      <span aria-hidden="true">{f.tripEmoji || '✈️'}</span>
                      <div><b className="hx-fmNum">{f.number}</b>
                        <span>{f.when}{[f.from, f.to].filter(Boolean).length ? ` · ${[f.from, f.to].filter(Boolean).join(' → ')}` : ''}</span>
                        {f.travelers?.length > 0 && <span className="hx-fmWho"><UsersThree className="hx-ic hx-s" weight="bold" />{f.travelers.join(', ')}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={`hx-fm ${embedded ? 'hx-emb' : 'hx-over'}`} {...(!embedded ? { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Live flight tracking' } : {})}>
      <div className="hx-fmHead">
        <AirplaneTilt className="hx-ic" weight="fill" style={{ color: 'var(--gold)' }} />
        <div className="hx-fmTitle">
          <b>{status === 'ok' ? `${airborne.length} flight${airborne.length !== 1 ? 's' : ''} in the air` : 'Live flight tracking'}</b>
          {selMeta && (
            <span>{selected}{[selMeta.from, selMeta.to].filter(Boolean).length ? ' · ' + [selMeta.from, selMeta.to].filter(Boolean).join(' → ') : ''}</span>
          )}
        </div>
        <button type="button" className="hx-btn hx-sec hx-sm" onClick={() => poll().catch(() => setStatus('error'))}>
          <ArrowsClockwise className="hx-ic hx-s" weight="bold" />Refresh
        </button>
        {!embedded && onClose && (
          <button type="button" className="hx-btn hx-sec hx-sm hx-icon" onClick={onClose} aria-label="Close live tracking" data-autofocus>
            <X className="hx-ic" weight="bold" />
          </button>
        )}
      </div>

      <div className="hx-fmBody">
        {status === 'ok' && (
          <>
            <MapContainer center={sel ? [sel.lat, sel.lon] : [airborne[0].lat, airborne[0].lon]} zoom={5} zoomControl={false}
              style={{ height: '100%', width: '100%', background: '#0B0A08' }}>
              {/* Esri's dark gray canvas: dark like the rest of Wander, and no key needed.
                  (CARTO's free tiles now answer "API key required".) */}
              <TileLayer maxZoom={16}
                url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
                attribution='Map &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' />
              <TileLayer maxZoom={16}
                url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}" />
              {airborne.map(ac => {
                const isSel = ac.num === selected
                const trail = trails[ac.num] || []
                return (
                  <div key={ac.num}>
                    {trail.length > 1 && (
                      <Polyline positions={trail}
                        pathOptions={{ color: isSel ? '#D9B65A' : '#8C826B', weight: 2.5, opacity: isSel ? 0.65 : 0.3 }} />
                    )}
                    <Marker position={[ac.lat, ac.lon]} icon={planeIcon(ac.track, !isSel)}
                      eventHandlers={{ click: () => setSelected(ac.num) }} />
                  </div>
                )
              })}
              <Follow position={sel} enabled={follow} />
            </MapContainer>

            <button type="button" className="hx-fmFollow" aria-pressed={follow} onClick={() => setFollow(f => !f)}>
              <Crosshair className="hx-ic hx-s" weight="bold" />{follow ? 'Following' : 'Follow'}
            </button>

            {sel && selMeta && (
              <div className="hx-fmPanel">
                <div className="hx-flightGrid">
                  <div><span>Flight</span><b>{selected}</b></div>
                  <div><span>Route</span><b>{[sel.orig_iata, sel.dest_iata].filter(Boolean).join(' → ') || '—'}</b></div>
                  <div><span>Altitude</span><b>{sel.alt != null ? `${sel.alt.toLocaleString()} ft` : '—'}</b></div>
                  <div><span>Speed</span><b>{sel.gspeed != null ? `${sel.gspeed} kt` : '—'}</b></div>
                  {sel.type && <div><span>Aircraft</span><b>{sel.type}</b></div>}
                </div>
                <FlightContext meta={selMeta} />
              </div>
            )}

            {airborne.length > 1 && (
              <div className="hx-fmChips">
                {airborne.map(ac => {
                  const m = metaFor(ac.num)
                  return (
                    <button key={ac.num} type="button" aria-pressed={ac.num === selected} onClick={() => setSelected(ac.num)}>
                      {m?.trips[0]?.emoji || '✈️'} {ac.num}
                    </button>
                  )
                })}
              </div>
            )}
          </>
        )}

        {status !== 'ok' && (
          <div className="hx-fmState" role="status">
            <copy.Icon className="hx-fmBig" weight="duotone" />
            <h2>{copy.title}</h2>
            <p>{copy.body}</p>

            {/* Even when nothing's airborne, list every flight with its trip + crew */}
            {grouped.length > 0 && status !== 'not_configured' && (
              <ul className="hx-fmList">
                {grouped.map(g => (
                  <li key={g.number} className="hx-card">
                    <span className="hx-fmEm" aria-hidden="true">{g.trips[0]?.emoji || '✈️'}</span>
                    <div>
                      <b className="hx-fmNum">{g.number}</b>
                      <span>
                        {g.trips.map(t => t.name).join(', ') || 'Trip'}
                        {[g.from, g.to].filter(Boolean).length ? ` · ${[g.from, g.to].filter(Boolean).join(' → ')}` : ''}
                      </span>
                      {g.travelers.length > 0 && (
                        <span className="hx-fmWho"><UsersThree className="hx-ic hx-s" weight="bold" />{g.travelers.join(', ')}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {grouped.length > 0 && (status === 'none_airborne' || status === 'error') && (
              <button type="button" className="hx-btn hx-pri" style={{ marginTop: 18 }} onClick={() => poll().catch(() => setStatus('error'))}>
                <ArrowsClockwise className="hx-ic" weight="bold" />Check again
              </button>
            )}
          </div>
        )}
      </div>

      <p className="hx-fmFoot">
        {updatedAt ? `Updated ${Math.round((Date.now() - updatedAt) / 1000)}s ago · refreshes every ${POLL_MS / 1000}s` : 'Live data via Flightradar24'}
      </p>
    </div>
  )
}

function FitRoutes({ routes }) {
  const map = useMap()
  useEffect(() => {
    if (!routes.length) return
    const pts = routes.flatMap(r => [r.a, r.b])
    map.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 6 })
  }, [routes, map])
  return null
}

function FlightContext({ meta }) {
  if (!meta) return null
  const tripLabel = meta.trips.map(t => `${t.emoji} ${t.name}`).join(' · ')
  return (
    <div className="hx-fmCtx">
      {tripLabel && <p>{tripLabel}</p>}
      {meta.travelers.length > 0 && (
        <p className="hx-fmWho"><UsersThree className="hx-ic hx-s" weight="bold" />{meta.travelers.join(', ')}</p>
      )}
    </div>
  )
}
