import { useEffect, useMemo, useState } from 'react'
import {
  collection, query, where, getDocs, addDoc, deleteDoc, doc, serverTimestamp,
} from '../lib/store'
import { pruneTravel } from '../lib/pruneTravel'
import { db } from '../lib/firebase'
import { normalizeLegs, normalizeAccommodations, legsForMember, accomsForMember } from '../lib/travel'
import { listFriendships, fetchProfiles, ensureTripFriendship, otherUid, FRIENDSHIP_STATUS } from '../lib/friends'
import {
  DotsThree, UserPlus, LinkSimple, ShareNetwork, Plus, Eye, UserMinus, Sparkle, Check, WarningCircle,
} from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { PersonDot } from '../ui/Fields'
import { useToast } from '../ui/useToast'
import { getJoinLink, linkUrl } from '../lib/joinLinks'
import ObserversSection from './ObserversSection'

// People tab: who is on the trip, who can change it, and who is just following along.
// Flights and stays live on the Plan tab now (tap them there to edit).

export default function TravelersTab({
  tripId, members, travelDetails = [], sharedLegs = [], sharedAccoms = [],
  currentUser, onUpdate, readOnly = false,
}) {
  const toast = useToast()
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteMsg, setInviteMsg] = useState({ text: '', ok: false })
  const [manage, setManage] = useState(null)        // member being managed
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [busy, setBusy] = useState(false)
  const [friendProfiles, setFriendProfiles] = useState([])

  const isOwner = members.find(m => m.id === currentUser?.id)?.role === 'owner'
  const iAmTraveler = members.some(m => m.id === currentUser?.id)

  // Accepted friends not yet on this trip: quick adds for invites and observers.
  useEffect(() => {
    if (!iAmTraveler || !currentUser?.id) return
    let cancelled = false
    ;(async () => {
      try {
        const fs = await listFriendships(currentUser.id)
        const memberIds = new Set(members.map(m => m.id))
        const ids = fs.filter(f => f.status === FRIENDSHIP_STATUS.ACCEPTED)
          .map(f => otherUid(f, currentUser.id)).filter(uid => uid && !memberIds.has(uid))
        const profs = await fetchProfiles(ids)
        if (!cancelled) setFriendProfiles(profs)
      } catch { /* friends are a nicety */ }
    })()
    return () => { cancelled = true }
  }, [iAmTraveler, currentUser?.id, members])

  const allLegs = useMemo(() => normalizeLegs({ legacyDetails: travelDetails, sharedLegs, members }), [travelDetails, sharedLegs, members])
  const allAccoms = useMemo(() => normalizeAccommodations({ legacyDetails: travelDetails, sharedAccoms, members }), [travelDetails, sharedAccoms, members])

  async function addProfileToTrip(profile) {
    await addDoc(collection(db, 'trip_members'), { trip_id: tripId, user_id: profile.id, role: 'member', created_at: serverTimestamp() })
    if (currentUser?.id) ensureTripFriendship(currentUser.id, profile.id, tripId).catch(() => {})
  }

  // The trip's join link: anyone signed in who opens it can join.
  const [linkBusy, setLinkBusy] = useState(false)
  async function shareLink(reset = false) {
    setLinkBusy(true)
    try {
      const { token } = await getJoinLink(tripId, reset)
      const url = linkUrl(token)
      if (!reset && navigator.share) {
        try { await navigator.share({ title: 'Join my trip on Wander', url }); return } catch (e) { if (e?.name === 'AbortError') return }
      }
      await navigator.clipboard.writeText(url)
      toast(reset ? 'New link copied. The old one no longer works.' : 'Link copied.')
    } catch (e) { toast(e.message || 'Could not make the link.') }
    finally { setLinkBusy(false) }
  }

  async function inviteMember(e) {
    e?.preventDefault()
    if (!inviteEmail.trim()) return
    setInviting(true); setInviteMsg({ text: '', ok: false })
    try {
      const snap = await getDocs(query(collection(db, 'profiles'), where('email', '==', inviteEmail.trim().toLowerCase())))
      if (snap.empty) { setInviteMsg({ text: 'No user found with that email.', ok: false }); setInviting(false); return }
      const profile = { id: snap.docs[0].id, ...snap.docs[0].data() }
      if (members.find(m => m.id === profile.id)) { setInviteMsg({ text: `${profile.full_name} is already in this trip.`, ok: false }); setInviting(false); return }
      await addProfileToTrip(profile)
      setInviteMsg({ text: `${profile.full_name} added!`, ok: true })
      setInviteEmail(''); onUpdate()
    } catch { setInviteMsg({ text: 'Could not add them. Check your connection and try again.', ok: false }) }
    setInviting(false)
  }

  async function inviteFriend(profile) {
    setInviting(true); setInviteMsg({ text: '', ok: false })
    try { await addProfileToTrip(profile); setInviteMsg({ text: `${profile.full_name} added!`, ok: true }); onUpdate() }
    catch { setInviteMsg({ text: 'Could not add them. Try again.', ok: false }) }
    setInviting(false)
  }

  async function deleteMembership(userId) {
    const snap = await getDocs(query(collection(db, 'trip_members'), where('trip_id', '==', tripId), where('user_id', '==', userId)))
    await Promise.all(snap.docs.map(d => deleteDoc(doc(db, 'trip_members', d.id))))
  }

  async function removeMember(member) {
    setBusy(true)
    try {
      await pruneTravel({ keepIds: members.map(m => m.id).filter(id => id !== member.id), travel: { travelDetails, sharedLegs, sharedAccoms }, deleteLegacy: true })
      await deleteMembership(member.id)
      toast(`${member.full_name} removed`)
      onUpdate()
    } catch { toast('Could not remove them. Try again.') }
    setBusy(false); setConfirmRemove(null)
  }

  // Traveler to observer: drop their membership and add them as an observer.
  async function makeObserver(member) {
    setBusy(true)
    try {
      await deleteMembership(member.id)
      await addDoc(collection(db, 'trip_observers'), { trip_id: tripId, user_id: member.id, added_by: currentUser.id, created_at: serverTimestamp() })
      toast(`${member.full_name} is now an observer`)
      onUpdate()
    } catch { toast('Could not change them. Try again.') }
    setBusy(false); setManage(null)
  }

  return (
    <div>
      <div className="hx-sectHead"><h2>Travelers</h2><span className="hx-tiny">{members.length} on this trip</span></div>
      <div className="hx-ppl">
        {members.map(m => {
          const legs = legsForMember(allLegs, m.id).length
          const stays = accomsForMember(allAccoms, m.id).length
          const meta = [m.role === 'owner' ? 'Owner' : 'Traveler',
            legs ? `${legs} ${legs === 1 ? 'leg' : 'legs'}` : null, stays ? `${stays} ${stays === 1 ? 'stay' : 'stays'}` : null].filter(Boolean).join(' · ')
          const canManage = isOwner && !readOnly && m.id !== currentUser?.id && m.role !== 'owner'
          return (
            <div key={m.id} className="hx-person hx-m">
              <PersonDot person={m} />
              <div className="hx-grow">
                <b>{m.full_name}{m.id === currentUser?.id && <span className="hx-roleTag">You</span>}</b>
                <span>{meta}</span>
              </div>
              {canManage && (
                <button type="button" className="hx-nb" aria-label={`Manage ${m.full_name}`} aria-haspopup="dialog" onClick={() => setManage(m)}>
                  <DotsThree className="hx-ic" weight="bold" />
                </button>
              )}
            </div>
          )
        })}
      </div>

      {isOwner && !readOnly && (
        <section className="hx-card" style={{ marginTop: 18 }} aria-labelledby="invite-h">
          <h3 id="invite-h" className="hx-sh hx-sm" style={{ marginTop: 0 }}>Invite a traveler</h3>
          {friendProfiles.length > 0 && (
            <div>
              <p className="hx-tiny" style={{ marginTop: 10, display: 'flex', gap: 6, alignItems: 'center' }}><Sparkle className="hx-ic hx-s" weight="bold" style={{ color: 'var(--gold)' }} />From your friends</p>
              <div className="hx-chips">
                {friendProfiles.map(p => (
                  <button key={p.id} type="button" disabled={inviting} onClick={() => inviteFriend(p)}>
                    <Plus className="hx-ic hx-s" weight="bold" />{p.full_name?.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <form onSubmit={inviteMember} style={{ marginTop: 12 }} noValidate>
            <div className="hx-fld">
              <label htmlFor="invite-email">{friendProfiles.length > 0 ? 'Or add by email' : 'Add by email'}</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input id="invite-email" type="email" inputMode="email" autoComplete="off" value={inviteEmail} placeholder="friend@email.com"
                  onChange={e => { setInviteEmail(e.target.value); setInviteMsg({ text: '', ok: false }) }} />
                <button type="submit" className="hx-btn hx-pri hx-icon" disabled={inviting || !inviteEmail.trim()} aria-label="Add traveler">
                  <UserPlus className="hx-ic" weight="bold" />
                </button>
              </div>
            </div>
          </form>
          <div style={{ marginTop: 14 }}>
            <p className="hx-tiny" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><LinkSimple className="hx-ic hx-s" weight="bold" />Or send a link</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
              <button type="button" className="hx-btn hx-pri" disabled={linkBusy} onClick={() => shareLink(false)}>
                <ShareNetwork className="hx-ic" weight="bold" />Share join link
              </button>
              <button type="button" className="hx-btn hx-sec" disabled={linkBusy} onClick={() => shareLink(true)}>Make a new link</button>
            </div>
            <p className="hx-why">Anyone signed in who opens it joins as a traveler. It works for 30 days. A new link ends the old one.</p>
          </div>
          {inviteMsg.text && (
            <p className={inviteMsg.ok ? 'hx-okmsg' : 'hx-err'} role="status" style={{ marginTop: 8 }}>
              {inviteMsg.ok ? <Check className="hx-ic hx-s" weight="bold" /> : <WarningCircle className="hx-ic hx-s" weight="bold" />}{inviteMsg.text}
            </p>
          )}
        </section>
      )}

      {iAmTraveler && (
        <ObserversSection
          tripId={tripId} members={members} currentUser={currentUser}
          friends={friendProfiles} onMembersChanged={onUpdate}
          legs={allLegs} accoms={allAccoms}
        />
      )}

      {manage && !confirmRemove && (
        <Sheet title={manage.full_name} subtitle="Manage this traveler" onClose={() => setManage(null)}>
          <div className="hx-menuList" style={{ marginTop: 12 }}>
            <button type="button" className="hx-menuItem" data-focus disabled={busy} onClick={() => makeObserver(manage)}>
              <Eye className="hx-ic" weight="bold" /><span><b>Change to observer</b><span>They can follow along but not edit.</span></span>
            </button>
            <button type="button" className="hx-menuItem" style={{ color: 'var(--ember)' }} onClick={() => setConfirmRemove(manage)}>
              <UserMinus className="hx-ic" weight="bold" /><span><b>Remove from trip</b><span>Their travel and stays are removed too.</span></span>
            </button>
          </div>
        </Sheet>
      )}
      {confirmRemove && (
        <Sheet title={`Remove ${confirmRemove.full_name}?`} onClose={() => setConfirmRemove(null)}>
          <p className="hx-muted" style={{ marginTop: 12 }}>Remove {confirmRemove.full_name} from this trip? Their travel and stays will be removed too.</p>
          <div className="hx-acts">
            <button type="button" className="hx-btn hx-pri" style={{ background: 'var(--ember)' }} data-focus disabled={busy} onClick={() => removeMember(confirmRemove)}>
              <UserMinus className="hx-ic" weight="bold" />{busy ? 'Removing…' : 'Remove'}
            </button>
            <button type="button" className="hx-btn hx-sec" onClick={() => { setConfirmRemove(null); setManage(null) }}>Keep them</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
