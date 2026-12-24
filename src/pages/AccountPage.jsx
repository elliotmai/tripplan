import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, query, where, getDocs, getDoc, doc } from '../lib/store'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { format, parseISO } from 'date-fns'
import { SignOut, Trash, CaretRight, WarningCircle, Check } from '@phosphor-icons/react'
import ConnectedApps from '../components/ConnectedApps'
import PhoneNotifications from '../components/PhoneNotifications'
import AutoCalendarSync from '../components/AutoCalendarSync'
import BringTripsOver from '../components/BringTripsOver'
import Sheet from '../ui/Sheet'
import { Button, TextField, Seg } from '../ui/Fields'
import { personColor, initialOf } from '../ui/people'

function Stat({ value, label }) {
  return (
    <div className="hx-stat">
      <b>{value}</b>
      <span>{label}</span>
    </div>
  )
}

// ─── delete confirmation sheet ────────────────────────────────────────────────
function DeleteModal({ onConfirm, onClose, loading }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  async function handleConfirm() {
    if (!password) { setError('Please enter your password.'); return }
    setError('')
    try {
      await onConfirm(password)
    } catch (e) {
      setError(e.message?.replace('Firebase: ', '').replace(/ \(auth\/.*\)\.?/, '') || 'Incorrect password.')
    }
  }

  return (
    <Sheet title="Delete account" subtitle="This cannot be undone" onClose={onClose}>
      <p className="hx-banner hx-err2" style={{ borderRadius: 14, marginTop: 14, alignItems: 'flex-start' }}>
        <WarningCircle className="hx-ic" weight="bold" style={{ flex: 'none', marginTop: 2 }} />
        <span>
          Your account, profile, and travel details will be permanently deleted.
          Trips you own will remain but you'll be removed as a member.
        </span>
      </p>
      <form onSubmit={e => { e.preventDefault(); handleConfirm() }}>
        <TextField
          label="Confirm with your password"
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="••••••••"
          autoComplete="current-password"
          error={error}
          data-focus
        />
        <div className="hx-acts">
          <Button kind="sec" onClick={onClose} style={{ flex: '0 1 auto', minWidth: 110 }}>Cancel</Button>
          <Button type="submit" disabled={loading || !password} className="hx-danger" style={{ flex: '1 1 200px' }}>{loading ? 'Deleting…' : 'Delete my account'}</Button>
        </div>
      </form>
    </Sheet>
  )
}

// ─── main page ────────────────────────────────────────────────────────────────
export default function AccountPage() {
  const { user, signOut, updateProfileData, updatePreferences, deleteAccount } = useAuth()
  const navigate = useNavigate()

  const [form, setForm] = useState({
    full_name: '',
    home_airport: '',
    home_city: '',
  })
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [stats, setStats] = useState(null)
  const [recentTrips, setRecentTrips] = useState([])
  const [showDelete, setShowDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Seed form from user profile, once per signed-in user
  const [seededFor, setSeededFor] = useState(null)
  if (user && seededFor !== user.id) {
    setSeededFor(user.id)
    setForm({
      full_name: user.full_name || user.user_metadata?.full_name || '',
      home_airport: user.home_airport || '',
      home_city: user.home_city || '',
    })
  }

  // Load travel stats
  useEffect(() => {
    ;(async () => {
      if (!user?.id) return

      // 1. All trips this user is a member of
      const myMemSnap = await getDocs(
        query(collection(db, 'trip_members'), where('user_id', '==', user.id))
      )
      const myMemberships = myMemSnap.docs.map(d => d.data())
      const tripIds = myMemberships.map(m => m.trip_id)

      if (!tripIds.length) {
        setStats({ trips: 0, upcoming: 0, partners: 0, topPartners: [] })
        return
      }

      // 2. Fetch trip docs
      const tripDocs = await Promise.all(tripIds.map(id => getDoc(doc(db, 'trips', id))))
      const trips = tripDocs.filter(d => d.exists()).map(d => ({ id: d.id, ...d.data() }))

      const today = new Date().toISOString().slice(0, 10)
      const upcoming = trips.filter(t => t.start_date && t.start_date >= today)
      const past = trips.filter(t => t.end_date && t.end_date < today)

      // 3. Find all co-members across all trips
      const allMemberSnaps = await Promise.all(
        tripIds.map(tid =>
          getDocs(query(collection(db, 'trip_members'), where('trip_id', '==', tid)))
        )
      )

      // Count how many shared trips each partner has with current user
      const partnerCount = {} // userId → count
      allMemberSnaps.forEach(snap => {
        snap.docs.forEach(d => {
          const uid = d.data().user_id
          if (uid === user.id) return
          partnerCount[uid] = (partnerCount[uid] || 0) + 1
        })
      })

      const partnerIds = Object.keys(partnerCount)

      // 4. Fetch profiles for top partners (sorted by shared trip count)
      const sortedPartnerIds = partnerIds
        .sort((a, b) => partnerCount[b] - partnerCount[a])
        .slice(0, 3)

      const topPartnerProfiles = await Promise.all(
        sortedPartnerIds.map(async uid => {
          const snap = await getDoc(doc(db, 'profiles', uid))
          const profile = snap.exists() ? snap.data() : { full_name: 'Unknown' }
          return { ...profile, id: uid, sharedTrips: partnerCount[uid] }
        })
      )

      // 5. Recent trips for the list
      const sorted = [
        ...upcoming.sort((a, b) => (a.start_date || '').localeCompare(b.start_date || '')),
        ...past.sort((a, b) => (b.end_date || '').localeCompare(a.end_date || '')).slice(0, 3),
      ]
      setRecentTrips(sorted.slice(0, 5))

      setStats({
        trips: trips.length,
        upcoming: upcoming.length,
        partners: partnerIds.length,
        topPartners: topPartnerProfiles,
      })
    })()
  }, [user?.id])


  function handleChange(field, value) {
    setForm(p => ({ ...p, [field]: value }))
    setDirty(true)
    setSaved(false); setSaveError('')
  }

  async function handleSave() {
    setSaving(true); setSaveError('')
    try {
      await updateProfileData(form)
      setDirty(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (e) {
      console.error(e)
      setSaveError('Could not save your profile. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(password) {
    setDeleting(true)
    await deleteAccount(password) // throws on wrong password
    setDeleting(false)
    // Auth state change will redirect to login automatically
  }

  const name = form.full_name || 'Traveler'
  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="hx-pageW hx-acct">
      <h1 className="hx-pageTitle">Account</h1>

      <div className="hx-person" style={{ marginTop: 6 }}>
        <span className="hx-pdot" style={{ background: personColor(user?.id), width: 52, height: 52, fontSize: 20 }} aria-hidden="true">{initialOf(name)}</span>
        <div className="hx-grow">
          <b style={{ fontSize: 'var(--h-xs)' }}>{name}</b>
          <span>{user?.email}</span>
          {user?.created_at?.seconds && (
            <span style={{ color: 'var(--ink3)' }}>Member since {format(new Date(user.created_at.seconds * 1000), 'MMMM yyyy')}</span>
          )}
        </div>
      </div>

      {stats ? (
        <>
          <div className="hx-statGrid">
            <Stat value={stats.trips} label="Total trips" />
            <Stat value={stats.upcoming} label="Upcoming" />
            <Stat value={stats.partners} label="Travel partners" />
            <Stat value={stats.topPartners.length > 0 ? stats.topPartners[0].full_name?.split(' ')[0] : '—'} label="Top partner" />
          </div>

          <h2 className="hx-sh">Top travel partners</h2>
          {stats.topPartners.length > 0 ? (
            <div className="hx-card">
              {stats.topPartners.map((partner, i) => (
                <div key={partner.id} className="hx-person" style={{ minHeight: 60 }}>
                  <span className="hx-pdot" style={{ background: personColor(partner.id) }} aria-hidden="true">{initialOf(partner.full_name)}</span>
                  <div className="hx-grow">
                    <b>{partner.full_name}</b>
                    <span>{partner.sharedTrips} trip{partner.sharedTrips !== 1 ? 's' : ''} together</span>
                  </div>
                  {i === 0 && <span className="hx-chip">Top</span>}
                </div>
              ))}
            </div>
          ) : (
            <p className="hx-sub">Take a trip together to see them here.</p>
          )}
        </>
      ) : (
        <div className="hx-statGrid" aria-busy="true">
          {[1, 2, 3, 4].map(i => <div key={i} className="hx-skel" style={{ height: 82 }} />)}
        </div>
      )}

      {recentTrips.length > 0 && (
        <>
          <h2 className="hx-sh">Recent trips</h2>
          <div className="hx-card" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {recentTrips.map(trip => {
              const isPast = trip.end_date && trip.end_date < today
              const isActive = trip.start_date <= today && trip.end_date >= today
              return (
                <button key={trip.id} type="button" className="hx-menuItem" onClick={() => navigate(`/trips/${trip.id}`)}>
                  <span style={{ fontSize: 22 }} aria-hidden="true">{trip.cover_emoji || '✈️'}</span>
                  <span style={{ minWidth: 0 }}>
                    <b style={{ color: isPast ? 'var(--ink2)' : 'var(--ink)' }}>{trip.name}</b>
                    <span>{trip.destination}{trip.start_date && ` · ${format(parseISO(trip.start_date), 'MMM d')}`}</span>
                  </span>
                  {isActive && <span className="hx-chip" style={{ marginLeft: 'auto' }}>Now</span>}
                  <CaretRight className="hx-ic hx-s hx-go" weight="bold" style={isActive ? { marginLeft: 0 } : undefined} />
                </button>
              )
            })}
          </div>
        </>
      )}

      <h2 className="hx-sh">Profile</h2>
      <form className="hx-card" onSubmit={e => { e.preventDefault(); if (dirty && !saving) handleSave() }}>
        <TextField label="Full name" value={form.full_name} placeholder="Your name" autoComplete="name"
          onChange={e => handleChange('full_name', e.target.value)} />
        <TextField label="Home city" value={form.home_city} placeholder="e.g. London, New York" autoComplete="address-level2"
          onChange={e => handleChange('home_city', e.target.value)} />
        <TextField label="Home airport (IATA code)" value={form.home_airport} placeholder="e.g. LHR, JFK, LAX" autoCapitalize="characters"
          onChange={e => handleChange('home_airport', e.target.value.toUpperCase().slice(0, 4))} />
        {saveError && <p className="hx-err" role="alert"><WarningCircle className="hx-ic hx-s" weight="bold" />{saveError}</p>}
        <div style={{ marginTop: 18 }}>
          <Button type="submit" size="big" disabled={!dirty || saving}
            kind={dirty || saving ? 'pri' : 'sec'}
            icon={saved ? <Check className="hx-ic" weight="bold" /> : undefined}>
            {saving ? 'Saving…' : saved ? 'Saved' : 'Save changes'}
          </Button>
        </div>
      </form>

      <h2 className="hx-sh">Preferences</h2>
      <div className="hx-card">
        <div className="hx-prefRow">
          <span>Temperature</span>
          <Seg label="Temperature" value={user?.temp_unit || 'C'}
            options={[{ value: 'C', label: '°C' }, { value: 'F', label: '°F' }]}
            onChange={v => updatePreferences({ temp_unit: v })} />
        </div>
        <div className="hx-prefRow">
          <span>Time format</span>
          <Seg label="Time format" value={user?.time_format || '12'}
            options={[{ value: '12', label: '12-hour' }, { value: '24', label: '24-hour' }]}
            onChange={v => updatePreferences({ time_format: v })} />
        </div>
        <p className="hx-why">Changes save as soon as you tap.</p>
      </div>

      <h2 className="hx-sh">Calendar</h2>
      <div className="hx-card"><PhoneNotifications /></div>
      <div className="hx-card"><AutoCalendarSync /></div>

      <h2 className="hx-sh">Connected apps</h2>
      <div className="hx-card"><ConnectedApps userId={user?.id} /></div>

      <h2 className="hx-sh">Account</h2>
      <div className="hx-card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        <BringTripsOver />
        <button type="button" className="hx-menuItem" onClick={signOut}>
          <SignOut className="hx-ic" weight="bold" />
          <span><b>Sign out</b></span>
        </button>
        <button type="button" className="hx-menuItem" onClick={() => setShowDelete(true)}>
          <Trash className="hx-ic" weight="bold" style={{ color: 'var(--ember)' }} />
          <span><b style={{ color: 'var(--ember)' }}>Delete account</b></span>
        </button>
      </div>

      <p className="hx-sub" style={{ textAlign: 'center', marginTop: 24, fontSize: 'var(--t-xs)', color: 'var(--ink3)' }}>Wander · v1.0</p>

      {showDelete && (
        <DeleteModal
          loading={deleting}
          onConfirm={handleDelete}
          onClose={() => setShowDelete(false)}
        />
      )}
    </div>
  )
}
