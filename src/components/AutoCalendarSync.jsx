import { useState, useEffect } from 'react'
import { CalendarPlus, WarningCircle } from '@phosphor-icons/react'
import { googleCalendars, getAutoSync, setAutoSync, loadSettings, syncNow, autoSyncStatus } from '../lib/googleSync'
import { Button } from '../ui/Fields'

/**
 * Account → Calendar: one switch that puts every trip (plans, flights, stays)
 * on your Google Calendar and keeps them in step, instead of adding trips one
 * by one. Uses the Google accounts linked in Hive.
 */
export default function AutoCalendarSync() {
  const [accounts, setAccounts] = useState(null)
  const [cfg, setCfg] = useState(() => getAutoSync())
  const [pick, setPick] = useState('')
  const [includeTripName, setIncludeTripName] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [problem, setProblem] = useState('')

  useEffect(() => {
    loadSettings().catch(() => { })
    googleCalendars()
      .then(a => {
        setAccounts(a)
        const c = getAutoSync()
        if (c) { setCfg(c); setPick(`${c.accountId}|${c.calendarId}`); setIncludeTripName(c.includeTripName !== false) }
        else {
          const first = a[0]?.calendars.find(x => x.primary) || a[0]?.calendars[0]
          if (first) setPick(`${a[0].id}|${first.id}`)
        }
      })
      .catch(e => { setAccounts([]); setProblem(e.message) })
  }, [])

  async function turnOn() {
    const [accountId, calendarId] = pick.split('|')
    const next = { accountId, calendarId, includeTripName }
    setBusy(true); setMsg(''); setProblem('')
    try {
      await setAutoSync(next); setCfg(next)
      const res = await syncNow()
      setMsg(`On. ${res?.trips ?? 0} trip${res?.trips === 1 ? '' : 's'} on your calendar${res?.failed ? `, ${res.failed} couldn’t be added` : ''}. New trips and changes follow on their own, even when Wander is closed.`)
    } catch (e) { setProblem(e.message) }
    setBusy(false)
  }

  async function turnOff() {
    setCfg(null)
    try { await setAutoSync(null) } catch (e) { setProblem(e.message) }
    setMsg('Off. Trips already on your calendar stay there; remove one from its Calendar sheet.')
  }

  if (accounts === null) return <div className="hx-skel" style={{ height: 120 }} />
  const none = accounts.length === 0

  return (
    <div>
      <h3><CalendarPlus className="hx-ic hx-inl" weight="bold" style={{ color: 'var(--gold)' }} />Add all my trips to Google Calendar</h3>
      <p className="hx-sub">
        Every trip you travel on, with its plans, flights and stays, kept up to date. Trips that ended over a month ago are skipped.
      </p>
      {none ? (
        <p className="hx-banner hx-info" style={{ borderRadius: 14, marginTop: 12 }}>
          {problem || 'No Google account is linked yet. Link one in Hive under Settings, then come back here.'}
        </p>
      ) : (
        <>
          <div className="hx-fld">
            <label htmlFor="cal-pick">Which calendar</label>
            <select id="cal-pick" value={pick} onChange={e => setPick(e.target.value)} disabled={!!cfg}>
              {accounts.map(a => (
                <optgroup key={a.id} label={a.email}>
                  {a.calendars.map(c => <option key={c.id} value={`${a.id}|${c.id}`}>{c.name}{c.primary ? ' (main)' : ''}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <label className="hx-ckRow">
            <input type="checkbox" checked={includeTripName} disabled={!!cfg} onChange={e => setIncludeTripName(e.target.checked)} />
            Add each trip’s name as an all-day banner
          </label>
          <div style={{ marginTop: 10 }}>
            {cfg ? (
              <Button kind="sec" size="big" onClick={turnOff}>Turn off automatic sync</Button>
            ) : (
              <Button size="big" onClick={turnOn} disabled={busy || !pick}>{busy ? 'Adding your trips…' : 'Turn on automatic sync'}</Button>
            )}
          </div>
        </>
      )}
      {cfg && (() => {
        const st = autoSyncStatus()
        return st.problem
          ? <p className="hx-err" role="alert"><WarningCircle className="hx-ic hx-s" weight="bold" />Last sync problem: {st.problem}</p>
          : st.okAt ? <p className="hx-why">Last synced {new Date(st.okAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p> : null
      })()}
      {cfg && autoSyncStatus().held && (() => {
        const h = autoSyncStatus().held
        return <p className="hx-why">Your private events stay out of this calendar because {h.who?.length ? `it is shared with ${h.who.join(', ')}` : 'Google would not say who it is shared with'}. Pick a calendar only you can see to get them there.</p>
      })()}
      {msg && <p className="hx-okmsg" role="status">{msg}</p>}
      {!none && problem && <p className="hx-err" role="alert"><WarningCircle className="hx-ic hx-s" weight="bold" />{problem}</p>}
    </div>
  )
}
