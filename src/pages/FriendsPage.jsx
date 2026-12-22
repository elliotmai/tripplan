import { useEffect, useMemo, useReducer, useState } from 'react'
import { useAuth } from '../contexts/useAuth'
import {
  listFriendships, fetchProfiles, findProfileByEmail,
  sendFriendRequest, acceptFriendRequest, removeFriendship,
  partitionFriendships, otherUid,
  FRIENDSHIP_SOURCE,
} from '../lib/friends'
import { AirplaneTilt, WarningCircle, ArrowsClockwise } from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { Button, TextField } from '../ui/Fields'
import { useToast } from '../ui/useToast'
import { personColor, initialOf } from '../ui/people'

export default function FriendsPage() {
  const { user } = useAuth()
  const toast = useToast()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [friendships, setFriendships] = useState([])
  const [profiles, setProfiles] = useState({})    // uid → profile
  const [email, setEmail] = useState('')
  const [adding, setAdding] = useState(false)
  const [feedback, setFeedback] = useState(null)  // { type, text }
  const [removing, setRemoving] = useState(null)  // friendship being removed (confirm sheet)

  const [version, reload] = useReducer(v => v + 1, 0)

  useEffect(() => {
    if (!user?.id) return undefined
    let cancelled = false
    ;(async () => {
      try {
        const fs = await listFriendships(user.id)
        const profs = await fetchProfiles(fs.map(f => otherUid(f, user.id)))
        if (cancelled) return
        setProfiles(Object.fromEntries(profs.map(p => [p.id, p])))
        setFriendships(fs)
        setError(false)
      } catch {
        if (!cancelled) setError(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [user?.id, version])

  const { accepted, incoming, outgoing } = useMemo(
    () => partitionFriendships(friendships, user?.id),
    [friendships, user?.id],
  )

  async function handleAdd(e) {
    e?.preventDefault()
    const trimmed = email.trim().toLowerCase()
    if (!trimmed) return
    setAdding(true); setFeedback(null)
    try {
      if (trimmed === user.email?.toLowerCase()) {
        setFeedback({ type: 'error', text: "That's you!" })
        return
      }
      const profile = await findProfileByEmail(trimmed)
      if (!profile) {
        setFeedback({ type: 'error', text: 'No Wander user with that email.' })
        return
      }
      const result = await sendFriendRequest(user.id, profile.id)
      const messages = {
        sent: `Request sent to ${profile.full_name}.`,
        accepted: `You're now friends with ${profile.full_name}!`,
        'already-friends': `You're already friends with ${profile.full_name}.`,
        self: "That's you!",
      }
      setFeedback({ type: result === 'sent' || result === 'accepted' ? 'success' : 'info', text: messages[result] })
      setEmail('')
      reload()
    } catch {
      setFeedback({ type: 'error', text: 'Could not send that request. Check your connection and try again.' })
    } finally {
      setAdding(false)
    }
  }

  async function accept(id) {
    try { await acceptFriendRequest(id); toast('Friend added'); reload() } catch { toast('Could not accept. Try again.') }
  }

  async function decline(id) {
    try { await removeFriendship(id); toast('Request declined'); reload() } catch { toast('Could not decline. Try again.') }
  }

  async function cancelRequest(id) {
    try { await removeFriendship(id); toast('Request canceled'); reload() } catch { toast('Could not cancel. Try again.') }
  }

  async function confirmRemove() {
    const f = removing
    setRemoving(null)
    try { await removeFriendship(f.id); toast('Friend removed'); reload() } catch { toast('Could not remove. Try again.') }
  }

  const removeName = removing ? (profiles[otherUid(removing, user.id)]?.full_name || 'this friend') : ''

  return (
    <div className="hx-pageW">
      <h1 className="hx-pageTitle">Friends</h1>
      <p className="hx-sub">People you can add to trips in one tap.</p>

      <form className="hx-card hx-friendAdd" onSubmit={handleAdd} noValidate>
        <h2 className="hx-sh hx-sm" style={{ marginTop: 0 }}>Add a friend</h2>
        <TextField label="Their email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none"
          placeholder="name@example.com" value={email} onChange={e => { setEmail(e.target.value); setFeedback(null) }}
          error={feedback?.type === 'error' ? feedback.text : undefined}
          hint={!email.trim() ? 'Type their email to send a request.' : undefined} />
        <div className="hx-acts">
          <Button type="submit" kind="pri" disabled={adding || !email.trim()}>{adding ? 'Sending…' : 'Send request'}</Button>
        </div>
        {feedback && feedback.type !== 'error' && (
          <p className={feedback.type === 'success' ? 'hx-okmsg' : 'hx-why'} role="status">{feedback.text}</p>
        )}
      </form>

      {error && (
        <div className="hx-banner hx-err2" role="alert" style={{ borderRadius: 14, marginTop: 16 }}>
          <WarningCircle className="hx-ic hx-s" weight="bold" />
          <span>We couldn't load your friends.</span>
          <button type="button" className="hx-btn hx-sec hx-sm" onClick={() => { setLoading(true); reload() }}>
            <ArrowsClockwise className="hx-ic hx-s" weight="bold" />Try again
          </button>
        </div>
      )}

      {loading && (
        <div className="hx-stack" style={{ marginTop: 24 }} aria-busy="true" aria-label="Loading friends">
          {[1, 2, 3].map(i => <div key={i} className="hx-skel" style={{ height: 72 }} />)}
        </div>
      )}

      {incoming.length > 0 && (
        <section aria-labelledby="fr-in">
          <h2 className="hx-sh" id="fr-in">Requests for you</h2>
          <ul className="hx-friendList">
            {incoming.map(f => {
              const p = profiles[otherUid(f, user.id)]
              return (
                <li key={f.id} className="hx-friend hx-stackedAct">
                  <FriendWho profile={p} source={f.source} />
                  <div className="hx-friendActs">
                    <Button kind="pri" size="sm" onClick={() => accept(f.id)}>Accept</Button>
                    <Button kind="sec" size="sm" onClick={() => decline(f.id)}>Decline</Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {!loading && !error && (
        <section aria-labelledby="fr-all">
          <h2 className="hx-sh" id="fr-all">Your friends</h2>
          {accepted.length === 0 ? (
            <div className="hx-card">
              <p className="hx-muted">No friends yet. Add someone by email above, or invite them to a trip and they show up here.</p>
            </div>
          ) : (
            <ul className="hx-friendList">
              {accepted.map(f => {
                const p = profiles[otherUid(f, user.id)]
                return (
                  <li key={f.id} className="hx-friend">
                    <FriendWho profile={p} source={f.source} />
                    <Button kind="sec" size="sm" onClick={() => setRemoving(f)} aria-label={`Remove ${p?.full_name || 'friend'}`}>Remove</Button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {outgoing.length > 0 && (
        <section aria-labelledby="fr-out">
          <h2 className="hx-sh" id="fr-out">Waiting for a reply</h2>
          <ul className="hx-friendList">
            {outgoing.map(f => {
              const p = profiles[otherUid(f, user.id)]
              return (
                <li key={f.id} className="hx-friend">
                  <FriendWho profile={p} source={f.source} note="Pending" />
                  <Button kind="sec" size="sm" onClick={() => cancelRequest(f.id)}>Cancel request</Button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {removing && (
        <Sheet title={`Remove ${removeName}?`} onClose={() => setRemoving(null)}>
          <p className="hx-muted" style={{ marginTop: 10 }}>
            They won't be in your quick-add list anymore. Trips you share stay as they are.
          </p>
          <div className="hx-acts">
            <Button kind="sec" onClick={() => setRemoving(null)} data-focus>Keep friend</Button>
            <Button kind="pri" onClick={confirmRemove}>Remove friend</Button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

function FriendWho({ profile, source, note }) {
  const name = profile?.full_name || 'Unknown'
  return (
    <div className="hx-person" style={{ flex: 1, minWidth: 0 }}>
      <span className="hx-pdot" aria-hidden="true" style={{ background: personColor(profile?.id), color: 'var(--dk)' }}>{initialOf(name)}</span>
      <div className="hx-grow">
        <b style={{ overflowWrap: 'anywhere' }}>{name}</b>
        <span style={{ overflowWrap: 'anywhere' }}>
          {source === FRIENDSHIP_SOURCE.TRIP && <><AirplaneTilt className="hx-ic hx-s hx-inl" weight="bold" /> From a trip · </>}
          {note ? `${note} · ` : ''}{profile?.email || ''}
        </span>
      </div>
    </div>
  )
}
