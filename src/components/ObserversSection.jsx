import { useState, useEffect, useReducer } from 'react'
import {
  collection, query, where, getDocs, addDoc, deleteDoc, updateDoc, doc, getDoc, serverTimestamp,
} from '../lib/store'
import { db } from '../lib/firebase'
import { Eye, Plus, Check, Trash, UserPlus, Sparkle, SlidersHorizontal, WarningCircle } from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { useToast } from '../ui/useToast'
import { FULL_SCOPE, scopeSummary } from '../lib/observerScope'
import ObserverScopeEditor from './ObserverScopeEditor'

// Observers are people who can view a trip without traveling on it. BCC-style:
// you only ever see the observers *you* added, and observers never see each
// other. That privacy is enforced here in the UI (see the note in the rules).
// Each observer also has a scope — which travel and events they can see — set
// by whoever added them (see lib/observerScope.js).
export default function ObserversSection({
  tripId, members = [], currentUser, friends = [], onMembersChanged, legs = [], accoms = [],
}) {
  const [observers, setObservers] = useState([])   // {docId, user_id, name, email, scope} added by me
  const [editingId, setEditingId] = useState(null) // docId whose scope editor is open
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [confirm, setConfirm] = useState(null)
  const toast = useToast()

  const [reloadVersion, reload] = useReducer(v => v + 1, 0)

  useEffect(() => {
    ;(async () => {
      if (!currentUser?.id) return
      const snap = await getDocs(query(
        collection(db, 'trip_observers'),
        where('trip_id', '==', tripId),
        where('added_by', '==', currentUser.id),   // BCC: only the ones I added
      ))
      const rows = await Promise.all(snap.docs.map(async d => {
        const data = d.data()
        const p = await getDoc(doc(db, 'profiles', data.user_id))
        return {
          docId: d.id,
          user_id: data.user_id,
          name: p.exists() ? (p.data().full_name || 'Unknown') : 'Unknown',
          email: p.exists() ? p.data().email : '',
          scope: data.scope || FULL_SCOPE,
        }
      }))
      rows.sort((a, b) => a.name.localeCompare(b.name))
      setObservers(rows)
    })()
  }, [tripId, currentUser?.id, reloadVersion])


  // Add a resolved profile as an observer. Returns an error string, or '' on success.
  async function addProfile(profile) {
    if (profile.id === currentUser.id) return "You can't observe your own trip."
    if (members.some(m => m.id === profile.id)) return `${profile.full_name} is already a traveler.`
    if (observers.some(o => o.user_id === profile.id)) return `${profile.full_name} is already observing.`
    const ref = await addDoc(collection(db, 'trip_observers'), {
      trip_id: tripId, user_id: profile.id, added_by: currentUser.id,
      scope: FULL_SCOPE, created_at: serverTimestamp(),
    })
    setEditingId(ref.id)   // open the scope editor straight away
    return ''
  }

  async function saveScope(docId, scope) {
    await updateDoc(doc(db, 'trip_observers', docId), { scope })
    setEditingId(null)
    reload()
  }

  async function addByEmail() {
    const addr = email.trim().toLowerCase()
    if (!addr) return
    setBusy(true); setMsg('')
    const snap = await getDocs(query(collection(db, 'profiles'), where('email', '==', addr)))
    if (snap.empty) { setMsg('No user found with that email.'); setBusy(false); return }
    const profile = { id: snap.docs[0].id, ...snap.docs[0].data() }
    const err = await addProfile(profile)
    setMsg(err || `${profile.full_name} can now view this trip.`)
    if (!err) setEmail('')
    setBusy(false); reload()
  }

  async function addFriend(friend) {
    setBusy(true); setMsg('')
    const err = await addProfile({ id: friend.id, full_name: friend.full_name })
    setMsg(err || `${friend.full_name} can now view this trip.`)
    setBusy(false); reload()
  }

  async function removeObserver(docId) {
    await deleteDoc(doc(db, 'trip_observers', docId)); setConfirm(null); toast('Observer removed'); reload()
  }

  // Observer → traveler: drop the observer record and add a membership.
  async function promote(o) {
    await deleteDoc(doc(db, 'trip_observers', o.docId))
    await addDoc(collection(db, 'trip_members'), {
      trip_id: tripId, user_id: o.user_id, role: 'member', created_at: serverTimestamp(),
    })
    setMsg(`${o.name} is now a traveler.`)
    toast(`${o.name} is now a traveler`)
    reload(); onMembersChanged?.()
  }

  const observerIds = new Set(observers.map(o => o.user_id))
  const friendCandidates = friends.filter(f => !observerIds.has(f.id) && !members.some(m => m.id === f.id))
  const ok = /view this trip|a traveler/.test(msg)
  const editing = observers.find(o => o.docId === editingId)

  return (
    <section aria-labelledby="obs-h">
      <div className="hx-sectHead"><h2 id="obs-h">Observers</h2>{observers.length > 0 && <span className="hx-tiny">{observers.length} added by you</span>}</div>
      <p className="hx-honest" style={{ marginTop: 6 }}>
        Observers can follow this trip but are not traveling. They cannot see each other, and other travelers do not see the observers you add.
      </p>

      {observers.length === 0 && <p className="hx-muted" style={{ marginTop: 10 }}>No observers yet.</p>}
      <div className="hx-ppl">
        {observers.map(o => (
          <div key={o.docId} className="hx-person hx-m" style={{ flexWrap: 'wrap' }}>
            <span className="hx-pdot" aria-hidden="true" style={{ background: 'var(--surf2)', color: 'var(--ink2)' }}><Eye className="hx-ic hx-s" weight="bold" /></span>
            <div className="hx-grow" style={{ flexBasis: 170 }}>
              <b>{o.name}</b>
              <button type="button" className="hx-link" style={{ minHeight: 36, textAlign: 'left' }} onClick={() => setEditingId(o.docId)} aria-label={`Choose what ${o.name} can see`}>
                <SlidersHorizontal className="hx-ic hx-s" weight="bold" />{scopeSummary(o.scope, members)}
              </button>
            </div>
            <button type="button" className="hx-btn hx-sm hx-sec" onClick={() => promote(o)}><UserPlus className="hx-ic" weight="bold" />Make a traveler</button>
            <button type="button" className="hx-nb" style={{ color: 'var(--ember)' }} aria-label={`Remove observer ${o.name}`} onClick={() => setConfirm(o)}><Trash className="hx-ic hx-s" weight="bold" /></button>
          </div>
        ))}
      </div>

      <div className="hx-card" style={{ marginTop: 12 }}>
        {friendCandidates.length > 0 && (
          <div>
            <p className="hx-tiny" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Sparkle className="hx-ic hx-s" weight="bold" style={{ color: 'var(--gold)' }} />From your friends</p>
            <div className="hx-chips">
              {friendCandidates.map(f => (
                <button key={f.id} type="button" disabled={busy} onClick={() => addFriend(f)}>
                  <Plus className="hx-ic hx-s" weight="bold" />{f.full_name?.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
        )}
        <form onSubmit={e => { e.preventDefault(); addByEmail() }} noValidate style={{ marginTop: friendCandidates.length ? 12 : 0 }}>
          <div className="hx-fld">
            <label htmlFor="obs-email">{friendCandidates.length ? 'Or add an observer by email' : 'Add an observer by email'}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input id="obs-email" type="email" inputMode="email" autoComplete="off" value={email} placeholder="friend@email.com" onChange={e => { setEmail(e.target.value); setMsg('') }} />
              <button type="submit" className="hx-btn hx-pri hx-icon" disabled={busy || !email.trim()} aria-label="Add observer"><Plus className="hx-ic" weight="bold" /></button>
            </div>
          </div>
        </form>
        {msg && (
          <p className={ok ? 'hx-okmsg' : 'hx-err'} role="status" style={{ marginTop: 8 }}>
            {ok ? <Check className="hx-ic hx-s" weight="bold" /> : <WarningCircle className="hx-ic hx-s" weight="bold" />}{msg}
          </p>
        )}
      </div>

      {editing && (
        <Sheet title={`What ${editing.name.split(' ')[0]} can see`} subtitle="Choose which travel and events they follow." onClose={() => setEditingId(null)} wide>
          <ObserverScopeEditor
            tripId={tripId} scope={editing.scope} members={members} legs={legs} accoms={accoms}
            onSave={scope => saveScope(editing.docId, scope)} onCancel={() => setEditingId(null)} />
        </Sheet>
      )}
      {confirm && (
        <Sheet title={`Remove ${confirm.name}?`} onClose={() => setConfirm(null)}>
          <p className="hx-muted" style={{ marginTop: 12 }}>They will no longer be able to view this trip.</p>
          <div className="hx-acts">
            <button type="button" className="hx-btn hx-pri" style={{ background: 'var(--ember)' }} data-focus onClick={() => removeObserver(confirm.docId)}><Trash className="hx-ic" weight="bold" />Remove observer</button>
            <button type="button" className="hx-btn hx-sec" onClick={() => setConfirm(null)}>Keep them</button>
          </div>
        </Sheet>
      )}
    </section>
  )
}
