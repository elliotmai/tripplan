import { useMemo, useState, useEffect, useReducer } from 'react'
import { useAuth } from '../contexts/useAuth'
import {
  getOrCreateFeedTokens, revokeFeedTokens, updateFeedFilter, DEFAULT_FEED_FILTER,
} from '../lib/calendarTokens'
import { membersWithTravel, normalizeLegs, normalizeAccommodations } from '../lib/travel'
import { googleCalendars, getAutoSync, isSyncOff, getSyncLink, setTripLink, syncNow, loadSettings } from '../lib/googleSync'
import { Copy, CalendarPlus, Check, ArrowsClockwise, Warning, AppleLogo, GoogleLogo, MicrosoftOutlookLogo } from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { Switch, Chips, Seg } from '../ui/Fields'

const PLATFORMS = [
  {
    id: 'apple', label: 'Apple', icon: AppleLogo,
    steps: [
      'Open Calendar on iPhone or Mac',
      'Mac: File, then New Calendar Subscription. iPhone: Calendars, Add Calendar, Other Calendar',
      'Paste any URL below and tap Subscribe',
      'Set Auto-refresh to Every Hour',
      'Repeat for each feed you want separately, or just use the Combined URL',
    ],
  },
  {
    id: 'google', label: 'Google', icon: GoogleLogo,
    steps: [
      'Open Google Calendar on desktop (calendar.google.com)',
      'Click the + next to Other calendars in the left sidebar',
      'Choose From URL and paste any URL below',
      'Click Add calendar',
      'Repeat for each feed, or just use the Combined URL for everything',
      'Google refreshes every 24 hours. That is a Google limit.',
    ],
  },
  {
    id: 'outlook', label: 'Outlook', icon: MicrosoftOutlookLogo,
    steps: [
      'Open Outlook and switch to Calendar view',
      'Click Add calendar, then Subscribe from web',
      'Paste any URL below and click Import',
      'Repeat for each feed, or just use the Combined URL',
    ],
  },
]

function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false)
  async function handleCopy() {
    try { await navigator.clipboard.writeText(text) } catch {
      const el = document.createElement('textarea')
      el.value = text; document.body.appendChild(el); el.select()
      document.execCommand('copy'); document.body.removeChild(el)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <button type="button" className="hx-btn hx-sm hx-sec" onClick={handleCopy} aria-label={`Copy ${label} link`}>
      {copied ? <Check className="hx-ic hx-s" weight="bold" /> : <Copy className="hx-ic hx-s" weight="bold" />}
      <span aria-live="polite">{copied ? 'Copied!' : 'Copy'}</span>
    </button>
  )
}

function FeedRow({ label, description, url }) {
  return (
    <div className="hx-codeBox">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block' }}>{label}</b>
          {description && <span className="hx-tiny">{description}</span>}
        </div>
        <CopyButton text={url} label={label} />
      </div>
      <code style={{ display: 'block', marginTop: 8, wordBreak: 'break-all', fontSize: 'var(--t-xs)', color: 'var(--ink3)', userSelect: 'all' }}>{url}</code>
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
    <Sheet title="Add to your calendar" subtitle="Live feeds. They update by themselves when the trip changes." onClose={onClose} wide>
      {loading ? (
        <div role="status" aria-label="Loading"><div className="hx-skel" style={{ height: 120, marginTop: 14 }} /><div className="hx-skel" style={{ height: 160, marginTop: 12 }} /></div>
      ) : feeds ? (
        <>
          {!isObserver && <GoogleSync trip={trip} filter={filter} />}

          <FilterPanel filter={filter} travelers={travelersWithTravel} dirty={filterDirty} saving={savingFilter} onChange={updateFilter} onSave={saveFilter} />

          <h3 className="hx-sh hx-sm">Your feed links</h3>
          <FeedRow label="Combined" description="Plans and travel in one calendar. Best for most people." url={feeds.combined.url} />
          <FeedRow label="Plans only" description="Day by day events" url={feeds.itinerary.url} />
          <FeedRow label="Travel only" description="Flights, trains and stays" url={feeds.travel.url} />

          <p className="hx-honest" style={{ marginTop: 12 }}>
            <ArrowsClockwise className="hx-ic hx-s" weight="bold" style={{ verticalAlign: '-3px', marginRight: 6 }} />
            Apple Calendar refreshes every hour. Google Calendar refreshes every 24 hours. That is a Google limit.
          </p>

          <h3 className="hx-sh hx-sm">How to subscribe</h3>
          <Seg label="Calendar app" value={activePlatform} onChange={setActivePlatform}
            options={PLATFORMS.map(p => ({ value: p.id, label: p.label, icon: <p.icon className="hx-ic hx-s" weight="bold" /> }))} />
          <ol className="hx-steps" style={{ marginTop: 12, paddingLeft: 20, display: 'grid', gap: 8, color: 'var(--ink2)' }}>
            {platform.steps.map((step, i) => <li key={i}>{step}</li>)}
          </ol>

          <div style={{ marginTop: 20 }}>
            {!showRevoke ? (
              <button type="button" className="hx-link" onClick={() => setShowRevoke(true)}>
                <ArrowsClockwise className="hx-ic hx-s" weight="bold" />Reset feed links
              </button>
            ) : (
              <div className="hx-banner hx-warn" role="alertdialog" aria-label="Reset feed links" style={{ flexDirection: 'column', alignItems: 'stretch', borderRadius: 14 }}>
                <p style={{ display: 'flex', gap: 8 }}><Warning className="hx-ic" weight="bold" style={{ flex: 'none' }} />
                  New URLs will be generated. Anyone subscribed with the old URLs will stop receiving updates and need to re-subscribe.</p>
                <div className="hx-acts">
                  <button type="button" className="hx-btn hx-pri" style={{ background: 'var(--ember)' }} onClick={handleRevoke} disabled={revoking} data-focus>{revoking ? 'Resetting…' : 'Reset URLs'}</button>
                  <button type="button" className="hx-btn hx-sec" onClick={() => setShowRevoke(false)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="hx-err" role="alert" style={{ marginTop: 16 }}>Could not make feed links. Check your connection and try again.</p>
      )}
    </Sheet>
  )
}

// ─── Write the trip into Google Calendar (through Hive) ─────────────────────

function GoogleSync({ trip, filter }) {
  const [accounts, setAccounts] = useState(null)   // null = loading
  const [problem, setProblem]   = useState('')
  const [link, setLink]         = useState(() => getSyncLink(trip.id))
  const [pick, setPick]         = useState('')
  const [includeTripName, setIncludeTripName] = useState(() => (getSyncLink(trip.id) || (!isSyncOff(trip.id) && getAutoSync()) || {}).includeTripName !== false)
  const [busy, setBusy]         = useState(false)
  const [done, setDone]         = useState('')

  useEffect(() => {
    // Saved choices arrive after the sheet opens: show them (name box included), not the defaults.
    loadSettings().then(() => {
      const saved = getSyncLink(trip.id)
      setLink(saved)
      const cur = saved || (!isSyncOff(trip.id) && getAutoSync()) || null
      if (cur) { setIncludeTripName(cur.includeTripName !== false); setPick(`${cur.accountId}|${cur.calendarId}`) }
    }).catch(() => { })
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
      // Hive moves the trip if the calendar changed (off the old one first), so it is never in two places.
      const old = getSyncLink(trip.id) || (getAutoSync() && !isSyncOff(trip.id) ? getAutoSync() : null)
      const moved = old && (old.accountId !== nextLink.accountId || old.calendarId !== nextLink.calendarId)
      await setTripLink(trip.id, nextLink)
      const res = await syncNow()
      setLink(nextLink)
      if (res?.failed && res.problem) throw new Error(res.problem)
      setDone(moved ? 'Moved to the new calendar.' : 'On your calendar. Hive keeps it up to date, even when Wander is closed.')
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
      await setTripLink(trip.id, { off: true })
      await syncNow()
      setLink(null)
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
    <section className="hx-card" style={{ marginTop: 14 }} aria-labelledby="gsync-h">
      <h3 id="gsync-h" className="hx-sh hx-sm" style={{ marginTop: 0, display: 'flex', gap: 8, alignItems: 'center' }}>
        <CalendarPlus className="hx-ic" weight="bold" style={{ color: 'var(--gold)' }} />Add to my Google Calendar
      </h3>
      <p className="hx-muted" style={{ marginTop: 4 }}>Uses the Google account you linked in Hive. No links to paste, and Hive keeps it up to date, even when Wander is closed.</p>
      {!hasAccounts ? (
        <p className="hx-muted" style={{ marginTop: 12 }}>
          {problem || 'No Google account is linked yet. Link one in Hive under Settings, then come back here. The feed links below work in the meantime.'}
        </p>
      ) : (
        <>
          {current && (
            <p className="hx-okmsg" style={{ marginTop: 12 }}>
              <Check className="hx-ic hx-s" weight="bold" />
              <span>Already on {currentName ? `“${currentName.name}” (${currentName.email})` : 'your calendar'}
                {autoOn && (!link || link.auto) ? ', kept up to date by automatic sync' : ''}. Nothing more to add. Pick a different calendar below only if you want to move it.</span>
            </p>
          )}
          <div className="hx-fld">
            <label htmlFor="gcal-pick">Calendar</label>
            <select id="gcal-pick" value={pick} onChange={e => setPick(e.target.value)}>
              {accounts.map(a => (
                <optgroup key={a.id} label={a.email}>
                  {a.calendars.map(c => <option key={c.id} value={`${a.id}|${c.id}`}>{c.name}{c.primary ? ' (main)' : ''}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <Switch checked={includeTripName} onChange={setIncludeTripName}
            label="Add the trip name as an all-day event"
            desc="The banner across every day of the trip. Turn off to add only the plans, flights and stays." />
          <button type="button" className="hx-btn hx-pri hx-big" style={{ marginTop: 12 }} onClick={start} disabled={busy || !pick}>
            {busy ? 'Working…' : current ? (isCurrent ? 'Update my calendar now' : 'Move to this calendar') : 'Add to my calendar'}
          </button>
          {link && <button type="button" className="hx-link hx-danger" onClick={stop} disabled={busy}>Remove this trip from my calendar</button>}
        </>
      )}
      {done && <p className="hx-okmsg" role="status" style={{ marginTop: 10 }}>{done}</p>}
      {hasAccounts && problem && <p className="hx-err" role="alert">{problem}</p>}
    </section>
  )
}

// ─── Filter panel ─────────────────────────────────────────────────────────────

function FilterPanel({ filter, travelers, dirty, saving, onChange, onSave }) {
  const allIds = travelers.map(m => m.id)
  // null = all (including future); array = explicit list
  const isAll = filter.traveler_ids == null
  const selected = isAll ? new Set(allIds) : new Set(filter.traveler_ids || [])

  function selectAll() { onChange({ traveler_ids: null }) }
  function selectNone() { onChange({ traveler_ids: [] }) }

  return (
    <section className="hx-card" style={{ marginTop: 14 }} aria-labelledby="filter-h">
      <h3 id="filter-h" className="hx-sh hx-sm" style={{ marginTop: 0 }}>What is in your feed</h3>
      <p className="hx-muted" style={{ marginTop: 4 }}>Applies to all three feed links below.</p>
      <Switch checked={filter.include_transport_events !== false} onChange={v => onChange({ include_transport_events: v })}
        label="Include transport" desc="Events tagged Transport, such as transfers planned in the day to day." />
      <Switch checked={!!filter.only_my_events} onChange={v => onChange({ only_my_events: v })}
        label="Only events that include me" desc="Hide events I am not assigned to." />
      {travelers.length > 0 && (
        <div>
          <Chips multi label="Whose travel to include" value={[...selected]}
            hint={isAll ? 'Includes any travelers added later.' : undefined}
            onChange={ids => {
              const next = ids
              onChange({ traveler_ids: next.length === allIds.length ? null : next })
            }}
            options={travelers.map(m => ({ value: m.id, label: m.full_name?.split(' ')[0] || 'Traveler' }))} />
          <div style={{ display: 'flex', gap: 16 }}>
            <button type="button" className="hx-link" onClick={selectAll}>All</button>
            <button type="button" className="hx-link" onClick={selectNone}>None</button>
          </div>
        </div>
      )}
      {dirty && (
        <button type="button" className="hx-btn hx-pri hx-big" style={{ marginTop: 12 }} onClick={onSave} disabled={saving}>
          {saving ? 'Saving…' : 'Apply to feed links'}
        </button>
      )}
    </section>
  )
}
