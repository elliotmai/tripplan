import { useState } from 'react'
import { useAuth } from '../contexts/useAuth'
import { GoogleLogo, WarningCircle } from '@phosphor-icons/react'
import { Button, TextField } from '../ui/Fields'

export default function AuthPage() {
  const { signIn, signUp, signInWithGoogle } = useAuth()
  const [mode, setMode] = useState('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (mode === 'signin') {
        await signIn(email, password)
      } else {
        await signUp(email, password, name)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="hx-authPage">
      <div className="hx-authWrap">
        <div className="hx-brandBig">Wander</div>
        <p className="hx-tag2">Plan trips together, event by event.</p>
        {/^\/join\//.test(window.location.pathname) && (
          <p className="hx-why" role="status" style={{ textAlign: 'center' }}>You’ve been invited to a trip. Sign in or create a free account and you’ll land right in it.</p>
        )}

        <div className="hx-card">
          <h1 className="hx-authH">{mode === 'signin' ? 'Welcome back' : 'Start your journey'}</h1>

          {error && (
            <p className="hx-banner hx-err2" role="alert" style={{ borderRadius: 14, marginTop: 14 }}>
              <WarningCircle className="hx-ic" weight="bold" style={{ flex: 'none' }} />{error}
            </p>
          )}

          <form onSubmit={handleSubmit}>
            {mode === 'signup' && (
              <TextField label="Full name" type="text" value={name} onChange={e => setName(e.target.value)}
                placeholder="Your name" required autoComplete="name" />
            )}
            <TextField label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com" required autoComplete="email" />
            <TextField label="Password" type="password" value={password} onChange={e => setPassword(e.target.value)}
              placeholder="••••••••" required autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />

            <div style={{ marginTop: 20 }}>
              <Button type="submit" size="big" disabled={loading}>
                {loading ? 'Loading…' : mode === 'signin' ? 'Sign in' : 'Create account'}
              </Button>
            </div>
          </form>

          <div className="hx-or">or</div>
          <Button kind="sec" size="big" icon={<GoogleLogo className="hx-ic" weight="bold" />}
            onClick={() => signInWithGoogle().catch(err => setError(err.message))}>
            Continue with Google
          </Button>
          <p className="hx-why" style={{ textAlign: 'center' }}>One account for Wander, Hive and the rest of your apps.</p>
        </div>

        <p className="hx-authSwap">
          {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
          <button type="button" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError('') }}>
            {mode === 'signin' ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      </div>
    </main>
  )
}
