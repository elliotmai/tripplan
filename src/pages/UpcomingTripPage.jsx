import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { collection, query, where, getDocs, doc, getDoc } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { MagnifyingGlass, WarningCircle } from '@phosphor-icons/react'

/**
 * DROP-IN FOR THE WANDER (tripplan) PROJECT — copy to src/pages/.
 *
 * Resolves a link from Our Den:
 *   /trips/upcoming?members=alice@x.com,bob@y.com
 * → the couple's soonest upcoming trip they're BOTH on, then redirects to it.
 *
 * Secure: only a signed-in member of the link can use it (no key needed, because
 * Wander does the lookup with its own auth + data). Matches Wander's schema —
 * profiles.email, trip_members.{user_id,trip_id}, trips.start_date.
 */
export default function UpcomingTripPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [status, setStatus] = useState('resolving') // resolving | forbidden | none | error

  useEffect(() => {
    if (user?.id) resolve()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  async function resolve() {
    try {
      const emails = (params.get('members') || '')
        .split(',')
        .map(e => e.trim().toLowerCase())
        .filter(Boolean)
      const me = (user.email || '').toLowerCase()

      // Only someone named in the link may follow it.
      if (emails.length < 2 || !emails.includes(me)) return setStatus('forbidden')

      // email → uid (use our own id for self; look the partner up by email).
      const uids = []
      for (const email of emails) {
        if (email === me) { uids.push(user.id); continue }
        const snap = await getDocs(query(collection(db, 'profiles'), where('email', '==', email)))
        if (snap.empty) return setStatus('none')
        uids.push(snap.docs[0].id)
      }

      // Each member's trip ids, then the intersection.
      const sets = []
      for (const uid of uids) {
        const snap = await getDocs(query(collection(db, 'trip_members'), where('user_id', '==', uid)))
        sets.push(new Set(snap.docs.map(d => d.data().trip_id)))
      }
      const shared = [...sets[0]].filter(id => sets.every(s => s.has(id)))
      if (!shared.length) return setStatus('none')

      // Load shared trips, keep upcoming, pick the soonest.
      const today = new Date().toISOString().slice(0, 10)
      const trips = []
      for (const id of shared) {
        const s = await getDoc(doc(db, 'trips', id))
        const t = s.exists() ? s.data() : null
        if (t?.start_date && t.start_date >= today) trips.push({ id, start_date: t.start_date })
      }
      if (!trips.length) return setStatus('none')

      trips.sort((a, b) => a.start_date.localeCompare(b.start_date))
      navigate(`/trips/${trips[0].id}`, { replace: true })
    } catch (e) {
      console.error('upcoming resolve failed', e)
      setStatus('error')
    }
  }

  const message = {
    resolving: 'Finding your next trip together…',
    forbidden: "This link isn't for your account.",
    none: "No upcoming trips you're both on yet.",
    error: 'Something went wrong finding your trip.',
  }[status]

  return (
    <div className="hx-empty" role="status" aria-live="polite">
      {status === 'resolving'
        ? <MagnifyingGlass className="hx-fmBig" weight="duotone" />
        : <WarningCircle className="hx-fmBig" weight="duotone" />}
      <h2>{status === 'resolving' ? 'One moment' : 'Nothing to open'}</h2>
      <p>{message}</p>
      {status !== 'resolving' && (
        <button type="button" className="hx-btn hx-pri" onClick={() => navigate('/')}>Go to your trips</button>
      )}
    </div>
  )
}
