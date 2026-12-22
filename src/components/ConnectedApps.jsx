import { useState, useEffect } from 'react'
import { PlugsConnected, Copy, Check, Plus, LinkBreak, WarningCircle } from '@phosphor-icons/react'
import { createAppToken, listAppTokens, revokeAppToken } from '../lib/appTokens'
import Sheet from '../ui/Sheet'
import { Button, TextField } from '../ui/Fields'
import { useToast } from '../ui/useToast'

/**
 * Apps allowed to read your trips (Account → Connected apps).
 *
 * The first one is Galaxy Farm, which shows a housesitter when you are back
 * and what you are on — so the barn screen stops needing anyone to retype a
 * flight time into a second app.
 *
 * A token is shown **once**, on the screen that mints it. The list afterwards
 * carries the label and when it was last used and never the secret: a list
 * that redisplays it turns one screenshot into standing access, and there is
 * nothing re-minting cannot also do. Revoking is immediate — the endpoints
 * look the token up on every request, so there is no session to expire.
 */

function timeAgo(stamp) {
  if (!stamp?.seconds) return 'never used'
  const days = Math.floor((Date.now() / 1000 - stamp.seconds) / 86400)
  if (days <= 0) return 'used today'
  if (days === 1) return 'used yesterday'
  if (days < 30) return `used ${days}d ago`
  return `used ${Math.floor(days / 30)}mo ago`
}

export default function ConnectedApps({ userId }) {
  const toast = useToast()
  const [tokens, setTokens] = useState([])
  const [loading, setLoading] = useState(true)
  const [label, setLabel] = useState('')
  const [minting, setMinting] = useState(false)
  const [fresh, setFresh] = useState(null)
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState(null) // { id, label }
  const [error, setError] = useState('')

  useEffect(() => {
    if (!userId) return
    listAppTokens(userId)
      .then(setTokens)
      .catch(() => setTokens([]))
      .finally(() => setLoading(false))
  }, [userId])

  async function mint() {
    if (!label.trim() || minting) return
    setMinting(true); setError('')
    try {
      const { token } = await createAppToken(label, userId)
      setFresh(token)
      setLabel('')
      setTokens(await listAppTokens(userId))
    } catch (e) {
      setError(e?.message || 'Could not connect that app. Try again.')
    } finally {
      setMinting(false)
    }
  }

  async function revoke() {
    // Irreversible and silent from the app's side — it just starts getting
    // 403s — so it is worth one confirm naming what stops working.
    const { id, label: name } = confirm
    setConfirm(null)
    await revokeAppToken(id)
    setTokens(t => t.filter(x => x.id !== id))
    toast(`${name} disconnected`)
  }

  function copy() {
    navigator.clipboard?.writeText(fresh).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div>
      <p className="hx-sub" style={{ fontSize: 16 }}>
        Give another app read-only access to your trips: its dates, and the flights on it.
        Nothing can be changed with a token, and you can disconnect at any time.
      </p>

      {fresh && (
        <div className="hx-scopeBox" role="status">
          <h4><WarningCircle className="hx-ic hx-inl" weight="bold" style={{ color: 'var(--ember)' }} />Copy this now. It is not shown again.</h4>
          <div className="hx-codeBox">
            <code>{fresh}</code>
            <button type="button" className="hx-btn hx-sec hx-sm" onClick={copy} aria-label="Copy token">
              {copied ? <Check className="hx-ic hx-s" weight="bold" /> : <Copy className="hx-ic hx-s" weight="bold" />}{copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <Button kind="sec" size="sm" style={{ marginTop: 12 }} onClick={() => setFresh(null)}>Done</Button>
        </div>
      )}

      <form className="hx-two1" style={{ marginTop: 14 }} onSubmit={e => { e.preventDefault(); mint() }}>
        <input
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder="App name, e.g. Galaxy Farm"
          aria-label="App name"
          maxLength={60}
        />
        <Button type="submit" disabled={!label.trim() || minting} icon={<Plus className="hx-ic" weight="bold" />}>
          {minting ? 'Connecting…' : 'Connect'}
        </Button>
      </form>
      {error && <p className="hx-err" role="alert"><WarningCircle className="hx-ic hx-s" weight="bold" />{error}</p>}

      <div style={{ marginTop: 10 }}>
        {loading ? (
          <div className="hx-skel" style={{ height: 56 }} />
        ) : tokens.length === 0 ? (
          <p className="hx-sub" style={{ fontSize: 16 }}>Nothing connected yet.</p>
        ) : (
          <ul className="hx-friendList">
            {tokens.map(token => (
              <li key={token.id} className="hx-friend">
                <div className="hx-person">
                  <span className="hx-pdot" style={{ background: 'var(--surf2)', color: 'var(--gold)' }} aria-hidden="true"><PlugsConnected className="hx-ic" weight="bold" /></span>
                  <div className="hx-grow"><b>{token.label}</b><span>{timeAgo(token.last_used_at)}</span></div>
                </div>
                <button type="button" className="hx-btn hx-sec hx-sm" onClick={() => setConfirm({ id: token.id, label: token.label })} aria-label={`Disconnect ${token.label}`}>
                  <LinkBreak className="hx-ic hx-s" weight="bold" />Disconnect
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {confirm && (
        <Sheet title={`Disconnect ${confirm.label}?`} onClose={() => setConfirm(null)}>
          <p className="hx-sub">It loses access to your trips immediately.</p>
          <div className="hx-acts">
            <Button kind="sec" onClick={() => setConfirm(null)} data-focus>Keep it</Button>
            <Button onClick={revoke}>Disconnect</Button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
