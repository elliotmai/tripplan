import { useState } from 'react'
import { ClockCounterClockwise, GoogleLogo, Key, CaretLeft } from '@phosphor-icons/react'
import { importHistory, openOldAccount } from '../lib/importHistory'
import { Button, TextField } from '../ui/Fields'

/* Account → a quiet way for someone whose earlier Wander account used another
   email to bring those trips over. Only opens when asked. */
export default function BringTripsOver() {
  const [state, setState] = useState('closed') // closed | offer | password | moving | done
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')

  async function run() {
    setState('moving'); setMessage('')
    try {
      const n = await importHistory()
      if (n === null) return setState('offer')
      setMessage(n ? `Brought over ${n} things. Refresh to see them all.` : 'You’re all set. There was nothing new to bring over.')
      setState('done')
    } catch (e) {
      setMessage(e.message || 'Could not bring your trips over.')
      setState('offer')
    }
  }

  if (state === 'closed') return (
    <button type="button" className="hx-menuItem" onClick={() => setState('offer')}>
      <ClockCounterClockwise className="hx-ic" weight="bold" />
      <span><b>Bring your old trips over</b><span>Used Wander before with another email?</span></span>
    </button>
  )

  return (
    <div className="hx-scopeBox" style={{ marginTop: 0 }}>
      {state === 'moving' && <p role="status">Bringing your trips over…</p>}
      {state === 'done' && (
        <div role="status">
          <p>{message}</p>
          <Button size="sm" style={{ marginTop: 10 }} onClick={() => window.location.reload()}>Refresh</Button>
        </div>
      )}
      {(state === 'offer' || state === 'password') && (
        <>
          <h4>Bring your old trips over</h4>
          <p className="hx-sub" style={{ fontSize: 16 }}>Sign in to the Wander account you used before to bring its trips, friends and calendar links here.</p>
          {message && <p className="hx-err" role="alert">{message}</p>}
          {state === 'password' ? (
            <form onSubmit={async (e) => {
              e.preventDefault()
              if (await openOldAccount({ email: email.trim(), password })) { setPassword(''); run() }
              else setMessage('That email and password didn’t open an earlier Wander account.')
            }}>
              <TextField label="The email you used before" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" />
              <TextField label="Its password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="off" />
              <div className="hx-acts">
                <Button kind="sec" style={{ flex: '0 1 auto', minWidth: 110 }} onClick={() => { setState('offer'); setMessage('') }} icon={<CaretLeft className="hx-ic" weight="bold" />}>Back</Button>
                <Button type="submit" style={{ flex: '1 1 180px' }} disabled={!email.trim() || !password}>Bring them over</Button>
              </div>
            </form>
          ) : (
            <div className="hx-acts" style={{ flexWrap: 'wrap' }}>
              <Button icon={<GoogleLogo className="hx-ic" weight="bold" />} onClick={async () => {
                if (await openOldAccount({ google: true })) run()
                else setMessage('That Google account didn’t open an earlier Wander account.')
              }}>I used Google</Button>
              <Button kind="sec" icon={<Key className="hx-ic" weight="bold" />} onClick={() => { setState('password'); setMessage('') }}>I used a password</Button>
              <Button kind="sec" onClick={() => { setState('closed'); setMessage('') }}>Cancel</Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
