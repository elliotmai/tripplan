import { useState, useEffect } from 'react'
import { CalendarPlus } from 'lucide-react'
import { useAuth } from '../contexts/useAuth'
import { googleCalendars, getAutoSync, setAutoSync, autoSyncAllTrips } from '../lib/googleSync'
import { collection, query, where, getDocs, doc, getDoc } from '../lib/store'
import { db } from '../lib/firebase'

/**
 * Account → Calendar: one switch that puts every trip (plans, flights, stays)
 * on your Google Calendar and keeps them in step, instead of adding trips one
 * by one. Uses the Google accounts linked in Hive.
 */
export default function AutoCalendarSync() {
  const { user } = useAuth()
  const [accounts, setAccounts] = useState(null)
  const [cfg, setCfg] = useState(() => getAutoSync())
  const [pick, setPick] = useState('')
  const [includeTripName, setIncludeTripName] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [problem, setProblem] = useState('')

  useEffect(() => {
    googleCalendars()
      .then(a => {
        setAccounts(a)
        const c = getAutoSync()
        if (c) { setPick(`${c.accountId}|${c.calendarId}`); setIncludeTripName(c.includeTripName !== false) }
        else {
          const first = a[0]?.calendars.find(x => x.primary) || a[0]?.calendars[0]
          if (first) setPick(`${a[0].id}|${first.id}`)
        }
      })
      .catch(e => { setAccounts([]); setProblem(e.message) })
  }, [])

  async function myTrips() {
    const mem = await getDocs(query(collection(db, 'trip_members'), where('user_id', '==', user.id)))
    const snaps = await Promise.all(mem.docs.map(d => getDoc(doc(db, 'trips', d.data().trip_id))))
    return snaps.filter(s => s.exists()).map(s => ({ id: s.id, ...s.data() }))
  }

  async function turnOn() {
    const [accountId, calendarId] = pick.split('|')
    const next = { accountId, calendarId, includeTripName }
    setBusy(true); setMsg(''); setProblem('')
    try {
      setAutoSync(next); setCfg(next)
      const res = await autoSyncAllTrips({ trips: await myTrips(), userId: user.id, force: true })
      setMsg(`On. ${res?.trips ?? 0} trip${res?.trips === 1 ? '' : 's'} on your calendar${res?.failed ? `, ${res.failed} couldn’t be added` : ''}. New trips and changes follow on their own.`)
    } catch (e) { setProblem(e.message) }
    setBusy(false)
  }

  function turnOff() {
    setAutoSync(null); setCfg(null)
    setMsg('Off. Trips already on your calendar stay there; remove one from its Calendar sheet.')
  }

  if (accounts === null) return null
  const none = accounts.length === 0

  return (
    <div className="px-5 py-4 space-y-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
      <div>
        <p className="text-sm font-medium flex items-center gap-1.5" style={{ color: '#d4cfc8' }}>
          <CalendarPlus size={14} style={{ color: '#8aab8e' }} />Add all my trips to Google Calendar
        </p>
        <p className="text-xs mt-0.5" style={{ color: '#5a5248' }}>
          Every trip you travel on, with its plans, flights and stays, kept up to date. Trips that ended over a month ago are skipped.
        </p>
      </div>
      {none ? (
        <p className="text-xs" style={{ color: '#b5aea4' }}>
          {problem || 'No Google account is linked yet. Link one in Hive under Settings, then come back here.'}
        </p>
      ) : (
        <>
          <select value={pick} onChange={e => setPick(e.target.value)} disabled={!!cfg}
            className="w-full rounded-xl px-3 py-2.5 text-sm"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#d4cfc8' }}>
            {accounts.map(a => (
              <optgroup key={a.id} label={a.email}>
                {a.calendars.map(c => <option key={c.id} value={`${a.id}|${c.id}`}>{c.name}{c.primary ? ' (main)' : ''}</option>)}
              </optgroup>
            ))}
          </select>
          <label className="flex items-center gap-2 text-xs" style={{ color: '#b5aea4' }}>
            <input type="checkbox" checked={includeTripName} disabled={!!cfg} onChange={e => setIncludeTripName(e.target.checked)} />
            Add each trip’s name as an all-day banner
          </label>
          {cfg ? (
            <button onClick={turnOff} className="w-full py-2.5 rounded-xl text-sm"
              style={{ background: 'rgba(255,255,255,0.05)', color: '#d4cfc8' }}>
              Turn off automatic sync
            </button>
          ) : (
            <button onClick={turnOn} disabled={busy || !pick}
              className="w-full py-2.5 rounded-xl text-sm font-medium transition-all active:scale-95"
              style={{ background: busy ? '#3d3830' : 'linear-gradient(135deg, #8aab8e 0%, #6c9070 100%)', color: busy ? '#5a5248' : '#0a0908' }}>
              {busy ? 'Adding your trips…' : 'Turn on automatic sync'}
            </button>
          )}
        </>
      )}
      {msg && <p className="text-xs" style={{ color: '#8aab8e' }}>{msg}</p>}
      {!none && problem && <p className="text-xs" style={{ color: '#c47c5a' }}>{problem}</p>}
    </div>
  )
}
