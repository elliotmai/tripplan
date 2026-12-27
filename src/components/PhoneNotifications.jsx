import { useEffect, useState } from 'react'
import { BellRinging, Copy, DeviceMobile } from '@phosphor-icons/react'
import { mySubscription, sendTest, myPrefs, savePrefs, wanderOn, withWander } from '../lib/phoneNotifications'
import { useToast } from '../ui/useToast'

// Account > Phone notifications. Trip changes, polls and invites reach the
// phone through the free ntfy app, so people don't need to open Hive.
export default function PhoneNotifications() {
  const toast = useToast()
  const [sub, setSub] = useState(null)
  const [prefs, setPrefs] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    Promise.all([mySubscription(), myPrefs()])
      .then(([s, p]) => { if (live) { setSub(s); setPrefs(p.prefs) } })
      .catch(e => live && setError(e.message))
    return () => { live = false }
  }, [])

  async function flip() {
    setBusy(true)
    try { setPrefs((await savePrefs(withWander(prefs, !wanderOn(prefs)))).prefs) }
    catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  async function test() {
    setBusy(true)
    try { const r = await sendTest(); toast(r.sent ? 'Test sent. Check your phone.' : 'Could not reach your phone. Subscribe first.') }
    catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(sub.web); toast('Link copied.') } catch { toast('Could not copy.') }
  }

  return (
    <section aria-labelledby="pn-h">
      <h3 id="pn-h" className="hx-sh hx-sm" style={{ marginTop: 0 }}>Phone notifications</h3>
      <p className="hx-why">Get a ping when someone changes a trip, starts a poll, or adds you to one. You don’t need to open Hive. It uses the free ntfy app.</p>
      {error && <p className="hx-err" role="alert">{error}</p>}
      {!sub && !error && <p role="status" className="hx-tiny">Loading…</p>}
      {sub && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
            <a className="hx-btn hx-pri" href={sub.app}><DeviceMobile className="hx-ic" weight="bold" />Open in ntfy</a>
            <button type="button" className="hx-btn hx-sec" onClick={copy}><Copy className="hx-ic" weight="bold" />Copy link</button>
            <button type="button" className="hx-btn hx-sec" onClick={test} disabled={busy}><BellRinging className="hx-ic" weight="bold" />Send a test</button>
          </div>
          <p className="hx-tiny">Don’t share that link: anyone with it can read your notifications.</p>
          {prefs && (
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10 }}>
              <input type="checkbox" checked={wanderOn(prefs)} onChange={flip} disabled={busy} />
              Send me Wander notifications
            </label>
          )}
        </>
      )}
    </section>
  )
}
