import { useMemo, useState, useEffect, useReducer } from 'react'
import { useAuth } from '../contexts/useAuth'
import {
  getOrCreateFeedTokens, revokeFeedTokens, updateFeedFilter, DEFAULT_FEED_FILTER,
} from '../lib/calendarTokens'
import { membersWithTravel, normalizeLegs, normalizeAccommodations } from '../lib/travel'
import { googleCalendars, clearTripFromGoogle, getAutoSync, isSyncOff, getSyncLink, setSyncLink, syncTripToGoogle } from '../lib/googleSync'
import { X, Copy, CalendarPlus, Check, RefreshCw, AlertTriangle, Users, Filter } from 'lucide-react'

const PLATFORMS = [
  {
    id: 'apple',
    label: 'Apple Calendar',
    icon: '🍎',
    steps: [
      'Open Calendar on iPhone or Mac',
      'Mac: File → New Calendar Subscription  |  iPhone: Calendars → Add Calendar → Other Calendar…',
      'Paste any URL below and tap Subscribe',
      'Set Auto-refresh to Every Hour',
      'Repeat for each feed you want separately, or just use the Combined URL',
    ],
  },
  {
    id: 'google',
    label: 'Google Calendar',
    icon: '📅',
    steps: [
      'Open Google Calendar on desktop (calendar.google.com)',
      'Click the + next to "Other calendars" in the left sidebar',
      'Choose "From URL" and paste any URL below',
      'Click "Add calendar"',
      'Repeat for each feed, or just use the Combined URL for everything',
      'Note: Google refreshes every 24 hours — this is a hard Google limitation',
    ],
  },
  {
    id: 'outlook',
    label: 'Outlook',
    icon: '📨',
    steps: [
      'Open Outlook and switch to Calendar view',
      'Click "Add calendar" → "Subscribe from web"',
      'Paste any URL below and click Import',
      'Repeat for each feed, or just use the Combined URL',
    ],
  },
]

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const el = document.createElement('textarea')
      el.value = text
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <button
      onClick={handleCopy}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all flex-shrink-0"
      style={{
        background: copied ? 'rgba(138,171,142,0.2)' : 'rgba(108,195,201,0.12)',
        border: copied ? '1px solid rgba(138,171,142,0.3)' : '1px solid rgba(108,195,201,0.25)',
        color: copied ? '#8aab8e' : '#6cc3c9',
      }}>
      {copied ? <Check size={11} /> : <Copy size={11} />}
      {copied ? 'Copied!' : 'Copy'}
    </button>
  )
}

function FeedRow({ label, emoji, description, url, accentColor }) {
  return (
    <div className="rounded-xl overflow-hidden"
      style={{ background: `${accentColor}08`, border: `1px solid ${accentColor}30` }}>
      <div className="flex items-center justify-between px-4 py-3"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div>
          <p className="text-xs font-medium flex items-center gap-1.5" style={{ color: '#d4cfc8' }}>
            <span>{emoji}</span>{label}
          </p>
          {description && (
            <p className="text-xs mt-0.5" style={{ color: '#5a5248' }}>{description}</p>
          )}
        </div>
        <CopyButton text={url} />
      </div>
      <div className="px-4 py-2.5">
        <p className="text-xs font-mono break-all select-all leading-relaxed" style={{ color: '#5a5248' }}>
          {url}
        </p>
      </div>
    </div>
  )
}

export default function CalendarSubscribeSheet({
  trip, members = [], travelDetails = [], sharedLegs = [], sharedAccoms = [], isObserver = false, onClose,
}) {
  const { user } = useAuth()
  const [feeds, setFeeds]                   = useState(null)
  const [loading, setLoading]               = useState(true)
  const [revoking, setRevoking]             = useState(false)
  const [activePlatform, setActivePlatform] = useState('apple')
  const [showRevoke, setShowRevoke]         = useState(false)
  const [filter, setFilter]                 = useState(DEFAULT_FEED_FILTER)
  const [savingFilter, setSavingFilter]     = useState(false)
  const [filterDirty, setFilterDirty]       = useState(false)

  const allLegs = useMemo(
    () => normalizeLegs({ legacyDetails: travelDetails, sharedLegs, members }),
    [travelDetails, sharedLegs, members]
  )
  const allAccoms = useMemo(
    () => normalizeAccommodations({ legacyDetails: travelDetails, sharedAccoms, members }),
    [travelDetails, sharedAccoms, members]
  )
  const travelersWithTravel = useMemo(
    () => membersWithTravel(members, allLegs, allAccoms),
    [members, allLegs, allAccoms]
  )

  const [reloadTokensVersion, reloadTokens] = useReducer(v => v + 1, 0)

  useEffect(() => {
    ;(async () => {
      setLoading(true)
      try {
        const result = await getOrCreateFeedTokens(trip.id, user.id)
        setFeeds(result)
        const stored = result.combined?.filter || result.travel?.filter || result.itinerary?.filter
        if (stored) setFilter({ ...DEFAULT_FEED_FILTER, ...stored })
        setFilterDirty(false)
      } catch (e) {
        console.error('Failed to create calendar tokens:', e)
      }
      setLoading(false)
    })()
  }, [trip.id, user.id, reloadTokensVersion])


  async function handleRevoke() {
    setRevoking(true)
    await revokeFeedTokens(trip.id, user.id)
    setShowRevoke(false)
    setRevoking(false)
    reloadTokens()
  }

  function updateFilter(patch) {
    setFilter(prev => ({ ...prev, ...patch }))
    setFilterDirty(true)
  }

  async function saveFilter() {
    setSavingFilter(true)
    try {
      await updateFeedFilter(trip.id, user.id, filter)
      setFilterDirty(false)
    } finally {
      setSavingFilter(false)
    }
  }

  const platform = PLATFORMS.find(p => p.id === activePlatform)

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(6px)' }}>
      <div className="w-full max-w-lg rounded-t-3xl slide-up overflow-hidden"
        style={{
          background: '#1c1916',
          border: '1px solid rgba(108,195,201,0.14)',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
        }}>

        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 flex-shrink-0">
          <div>
            <h2 className="font-display text-2xl font-light" style={{ color: '#f2ede6', fontStyle: 'italic' }}>
              Subscribe to Calendar
            </h2>
            <p className="text-xs mt-0.5" style={{ color: '#5a5248' }}>
              Live feeds — update automatically when the trip changes
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(255,255,255,0.06)' }}>
            <X size={14} style={{ color: '#5a5248' }} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 px-6 pb-8 space-y-6">

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-6 h-6 rounded-full border-2 animate-spin"
                style={{ borderColor: 'rgba(108,195,201,0.2)', borderTopColor: '#6cc3c9' }} />
            </div>
          ) : feeds ? (
            <>
              {!isObserver && (
                <GoogleSync
                  trip={trip}
                  legs={allLegs}
                  accoms={allAccoms}
                  filter={filter}
                />
              )}

              {/* Filter panel */}
              <FilterPanel
                filter={filter}
                travelers={travelersWithTravel}
                dirty={filterDirty}
                saving={savingFilter}
                onChange={updateFilter}
                onSave={saveFilter}
              />

              {/* Feed URLs */}
              <div className="space-y-3">
                <p className="text-xs tracking-widest uppercase" style={{ color: '#5a5248' }}>Your Feed URLs</p>

                <FeedRow
                  label="Combined — everything"
                  emoji="🗺️"
                  description="Itinerary + travel in one calendar (recommended)"
                  url={feeds.combined.url}
                  accentColor="#8aab8e"
                />
                <FeedRow
                  label="Itinerary only"
                  emoji="📅"
                  description="Day-by-day events"
                  url={feeds.itinerary.url}
                  accentColor="#6cc3c9"
                />
                <FeedRow
                  label="Travel details only"
                  emoji="✈️"
                  description="Journey legs & accommodation"
                  url={feeds.travel.url}
                  accentColor="#7a9ab5"
                />
              </div>

              {/* Refresh note */}
              <div className="flex items-start gap-3 px-4 py-3 rounded-xl"
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                <RefreshCw size={13} style={{ color: '#5a5248', flexShrink: 0, marginTop: 1 }} />
                <p className="text-xs leading-relaxed" style={{ color: '#5a5248' }}>
                  Apple Calendar refreshes every hour. Google Calendar refreshes every 24 hours — this is a hard Google limitation.
                </p>
              </div>

              {/* Platform instructions */}
              <div>
                <p className="text-xs tracking-widest uppercase mb-3" style={{ color: '#5a5248' }}>
                  How to subscribe
                </p>
                <div className="flex gap-2 mb-4">
                  {PLATFORMS.map(p => (
                    <button key={p.id} onClick={() => setActivePlatform(p.id)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs transition-all flex-1 justify-center"
                      style={{
                        background: activePlatform === p.id ? 'rgba(108,195,201,0.15)' : 'rgba(255,255,255,0.03)',
                        border: activePlatform === p.id ? '1px solid rgba(108,195,201,0.3)' : '1px solid rgba(255,255,255,0.06)',
                        color: activePlatform === p.id ? '#6cc3c9' : '#5a5248',
                      }}>
                      <span>{p.icon}</span>
                      <span>{p.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>

                <div className="rounded-xl px-4 py-4"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <ol className="space-y-2.5">
                    {platform.steps.map((step, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <span className="text-xs flex-shrink-0 w-4 text-right mt-0.5"
                          style={{ color: '#3d3830' }}>{i + 1}.</span>
                        <span className="text-xs leading-relaxed" style={{ color: '#b5aea4' }}>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              {/* Reset */}
              <div>
                {!showRevoke ? (
                  <button onClick={() => setShowRevoke(true)}
                    className="text-xs flex items-center gap-1.5"
                    style={{ color: '#3d3830' }}>
                    <RefreshCw size={10} />
                    Reset feed URLs (revokes existing subscriptions)
                  </button>
                ) : (
                  <div className="rounded-xl p-4 space-y-3"
                    style={{ background: 'rgba(196,124,90,0.08)', border: '1px solid rgba(196,124,90,0.2)' }}>
                    <div className="flex items-start gap-2">
                      <AlertTriangle size={13} style={{ color: '#c47c5a', flexShrink: 0, marginTop: 1 }} />
                      <p className="text-xs leading-relaxed" style={{ color: '#c47c5a' }}>
                        New URLs will be generated. Anyone subscribed with old URLs will stop receiving updates and need to re-subscribe.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={handleRevoke} disabled={revoking}
                        className="flex-1 py-2 rounded-xl text-xs font-medium"
                        style={{ background: 'rgba(196,124,90,0.8)', color: '#fff' }}>
                        {revoking ? 'Resetting…' : 'Reset URLs'}
                      </button>
                      <button onClick={() => setShowRevoke(false)}
                        className="px-4 py-2 rounded-xl text-xs"
                        style={{ color: '#5a5248', background: 'rgba(255,255,255,0.04)' }}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-center py-8" style={{ color: '#c47c5a' }}>
              Failed to generate feed URLs. Check your connection and try again.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Write the trip into Google Calendar (through Hive) ─────────────────────

function GoogleSync({ trip, legs, accoms, filter }) {
  const [accounts, setAccounts] = useState(null)   // null = loading
  const [problem, setProblem]   = useState('')
  const [link, setLink]         = useState(() => getSyncLink(trip.id))
  const [pick, setPick]         = useState('')
  const [includeTripName, setIncludeTripName] = useState(() => getSyncLink(trip.id)?.includeTripName !== false)
  const [busy, setBusy]         = useState(false)
  const [done, setDone]         = useState('')

  useEffect(() => {
    googleCalendars()
      .then(a => {
        setAccounts(a)
        const first = a[0]?.calendars.find(c => c.primary) || a[0]?.calendars[0]
        if (first && !getSyncLink(trip.id)) setPick(`${a[0].id}|${first.id}`)
        const cur = link || (getAutoSync() && !isSyncOff(trip.id) ? getAutoSync() : null)
        if (cur) setPick(`${cur.accountId}|${cur.calendarId}`)
      })
      .catch(e => { setAccounts([]); setProblem(e.message) })
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  async function run(nextLink) {
    setBusy(true); setDone(''); setProblem('')
    try {
      const ids = filter.traveler_ids
      const mine = x => ids == null || (x.traveler_ids || []).some(i => ids.includes(i))
      // Choosing another calendar moves the trip: take it off the old one first, so it is never in two places.
      const old = getSyncLink(trip.id) || (getAutoSync() && !isSyncOff(trip.id) ? getAutoSync() : null)
      const moved = old && (old.accountId !== nextLink.accountId || old.calendarId !== nextLink.calendarId)
      if (moved) await clearTripFromGoogle({ trip, link: old })
      const res = await syncTripToGoogle({
        trip, legs: legs.filter(mine), accoms: accoms.filter(mine), link: nextLink,
      })
      setSyncLink(trip.id, nextLink)
      setLink(nextLink)
      setDone(moved ? 'Moved to the new calendar.' : `On your calendar: ${res.added} added, ${res.updated} updated, ${res.removed} removed.`)
    } catch (e) {
      setProblem(e.message)
    }
    setBusy(false)
  }

  function start() {
    const [accountId, calendarId] = pick.split('|')
    run({
      accountId, calendarId, includeTripName,
      includeTransport: filter.include_transport_events !== false,
      travelerIds: filter.traveler_ids ?? null,
    })
  }

  async function stop() {
    setBusy(true); setProblem(''); setDone('')
    try {
      await clearTripFromGoogle({ trip, link })
      setSyncLink(trip.id, getAutoSync() ? { off: true } : null); setLink(null)
      setDone('Removed this trip from your calendar.')
    } catch (e) { setProblem(e.message) }
    setBusy(false)
  }

  if (accounts === null) return null
  const hasAccounts = accounts.length > 0
  const autoOn = !!getAutoSync() && !isSyncOff(trip.id)
  const current = link || (autoOn ? getAutoSync() : null)
  const currentName = current && accounts.flatMap(a => a.calendars.map(c => ({ ...c, key: `${a.id}|${c.id}`, email: a.email })))
    .find(c => c.key === `${current.accountId}|${current.calendarId}`)
  const isCurrent = !!current && pick === `${current.accountId}|${current.calendarId}`

  return (
    <div className="rounded-xl overflow-hidden"
      style={{ background: 'rgba(138,171,142,0.07)', border: '1px solid rgba(138,171,142,0.3)' }}>
      <div className="px-4 py-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <p className="text-sm font-medium flex items-center gap-1.5" style={{ color: '#d4cfc8' }}>
          <CalendarPlus size={14} style={{ color: '#8aab8e' }} />Add to my Google Calendar
        </p>
        <p className="text-xs mt-0.5" style={{ color: '#5a5248' }}>
          Uses the Google account you linked in Hive. No URLs to paste, and it updates whenever you open the trip.
        </p>
      </div>
      <div className="px-4 py-4 space-y-3">
        {!hasAccounts ? (
          <p className="text-xs leading-relaxed" style={{ color: '#b5aea4' }}>
            {problem || 'No Google account is linked yet. Link one in Hive under Settings, then come back here. The feed URLs below work in the meantime.'}
          </p>
        ) : (
          <>
            {current && (
              <p className="text-xs leading-relaxed rounded-lg px-3 py-2"
                style={{ background: 'rgba(138,171,142,0.12)', color: '#b5cdb8' }}>
                ✓ Already on {currentName ? `“${currentName.name}” (${currentName.email})` : 'your calendar'}
                {autoOn && (!link || link.auto) ? ', kept up to date by automatic sync' : ''}. Nothing more to add.
                Pick a different calendar below only if you want to move it.
              </p>
            )}
            <select value={pick} onChange={e => setPick(e.target.value)}
              className="w-full rounded-xl px-3 py-2.5 text-sm"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#d4cfc8' }}>
              {accounts.map(a => (
                <optgroup key={a.id} label={a.email}>
                  {a.calendars.map(c => <option key={c.id} value={`${a.id}|${c.id}`}>{c.name}{c.primary ? ' (main)' : ''}</option>)}
                </optgroup>
              ))}
            </select>
            <ToggleRow
              label="Add the trip name as an all-day event"
              description="The banner across every day of the trip. Turn off to add only the plans, flights and stays."
              checked={includeTripName}
              onChange={setIncludeTripName}
            />
            <button onClick={start} disabled={busy || !pick}
              className="w-full py-2.5 rounded-xl text-sm font-medium transition-all active:scale-95"
              style={{ background: busy ? '#3d3830' : 'linear-gradient(135deg, #8aab8e 0%, #6c9070 100%)', color: busy ? '#5a5248' : '#0a0908' }}>
              {busy ? 'Working…' : current ? (isCurrent ? 'Update my calendar now' : 'Move to this calendar') : 'Add to my calendar'}
            </button>
            {link && (
              <button onClick={stop} disabled={busy} className="text-xs" style={{ color: '#5a5248' }}>
                Remove this trip from my calendar
              </button>
            )}
          </>
        )}
        {done && <p className="text-xs" style={{ color: '#8aab8e' }}>{done}</p>}
        {hasAccounts && problem && <p className="text-xs" style={{ color: '#c47c5a' }}>{problem}</p>}
      </div>
    </div>
  )
}

// ─── Filter panel ─────────────────────────────────────────────────────────────

function ToggleRow({ label, description, checked, onChange }) {
  return (
    <button onClick={() => onChange(!checked)}
      className="w-full flex items-start gap-3 px-4 py-3 rounded-xl text-left transition-all"
      style={{
        background: checked ? 'rgba(108,195,201,0.08)' : 'rgba(255,255,255,0.03)',
        border: checked ? '1px solid rgba(108,195,201,0.2)' : '1px solid rgba(255,255,255,0.06)',
      }}>
      <div className="flex-1 min-w-0">
        <p className="text-sm" style={{ color: checked ? '#d4cfc8' : '#b5aea4' }}>{label}</p>
        {description && <p className="text-xs mt-0.5" style={{ color: '#5a5248' }}>{description}</p>}
      </div>
      <div className="w-9 h-5 rounded-full flex-shrink-0 mt-0.5 relative transition-all"
        style={{ background: checked ? '#6cc3c9' : 'rgba(255,255,255,0.1)' }}>
        <div className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all"
          style={{ left: checked ? 'calc(100% - 18px)' : '2px' }} />
      </div>
    </button>
  )
}

function FilterPanel({ filter, travelers, dirty, saving, onChange, onSave }) {
  const allIds = travelers.map(m => m.id)
  // null = all (including future); array = explicit list
  const isAll = filter.traveler_ids == null
  const selected = isAll ? new Set(allIds) : new Set(filter.traveler_ids || [])

  function toggleTraveler(id) {
    let next
    if (isAll) {
      next = allIds.filter(i => i !== id)
    } else {
      next = selected.has(id) ? [...selected].filter(i => i !== id) : [...selected, id]
    }
    // If user re-selects everyone, store null (means "all current and future").
    if (next.length === allIds.length) {
      onChange({ traveler_ids: null })
    } else {
      onChange({ traveler_ids: next })
    }
  }

  function selectAll() { onChange({ traveler_ids: null }) }
  function selectNone() { onChange({ traveler_ids: [] }) }

  return (
    <div className="rounded-xl overflow-hidden"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="px-4 py-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <p className="text-xs flex items-center gap-1.5" style={{ color: '#6cc3c9' }}>
          <Filter size={11} />Customize what's in your feed
        </p>
        <p className="text-xs mt-0.5" style={{ color: '#5a5248' }}>
          Applies to all three feed URLs above.
        </p>
      </div>

      <div className="px-4 py-4 space-y-3">

        <ToggleRow
          label="Include transport in itinerary"
          description="Events tagged Transport (e.g. transfers planned in the day-to-day)."
          checked={filter.include_transport_events !== false}
          onChange={v => onChange({ include_transport_events: v })}
        />

        <ToggleRow
          label="Only events that include me"
          description="Hide itinerary events I'm not assigned to."
          checked={!!filter.only_my_events}
          onChange={v => onChange({ only_my_events: v })}
        />

        {travelers.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2 mt-1">
              <p className="text-xs flex items-center gap-1.5" style={{ color: '#5a5248' }}>
                <Users size={10} />Whose travel details to include
              </p>
              <div className="flex gap-3">
                <button onClick={selectAll} className="text-xs" style={{ color: '#6cc3c9' }}>All</button>
                <button onClick={selectNone} className="text-xs" style={{ color: '#5a5248' }}>None</button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {travelers.map(m => {
                const sel = selected.has(m.id)
                return (
                  <button key={m.id} onClick={() => toggleTraveler(m.id)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs transition-all"
                    style={{
                      background: sel ? 'rgba(108,195,201,0.15)' : 'rgba(255,255,255,0.04)',
                      border: sel ? '1px solid rgba(108,195,201,0.35)' : '1px solid rgba(255,255,255,0.08)',
                      color: sel ? '#6cc3c9' : '#5a5248',
                    }}>
                    {m.full_name?.split(' ')[0]}
                    {sel && <Check size={9} />}
                  </button>
                )
              })}
            </div>
            {isAll && (
              <p className="text-xs mt-2" style={{ color: '#3d3830' }}>
                Includes any travelers added later.
              </p>
            )}
          </div>
        )}

        {dirty && (
          <button onClick={onSave} disabled={saving}
            className="w-full py-2.5 rounded-xl text-xs font-medium mt-2 transition-all active:scale-95"
            style={{
              background: saving ? '#3d3830' : 'linear-gradient(135deg, #6cc3c9 0%, #3fa3ad 100%)',
              color: saving ? '#5a5248' : '#0a0908',
            }}>
            {saving ? 'Saving…' : 'Apply to feed URLs'}
          </button>
        )}
      </div>
    </div>
  )
}
