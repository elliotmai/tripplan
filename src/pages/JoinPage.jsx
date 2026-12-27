import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import { AirplaneTilt, WarningCircle } from '@phosphor-icons/react'
import { previewJoin, joinTrip } from '../lib/joinLinks'
import { Button } from '../ui/Fields'

// Opened from a trip's join link. Shows which trip, and one button to join.
export default function JoinPage() {
  const { token } = useParams()
  const navigate = useNavigate()
  const [trip, setTrip] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    previewJoin(token).then(t => live && setTrip(t)).catch(e => live && setError(e.message))
    return () => { live = false }
  }, [token])

  async function join() {
    setBusy(true); setError('')
    try {
      const { trip_id } = await joinTrip(token)
      navigate(`/trips/${trip_id}`, { replace: true })
    } catch (e) { setError(e.message); setBusy(false) }
  }

  const dates = trip?.start_date && trip?.end_date
    ? `${format(parseISO(trip.start_date), 'MMM d')} to ${format(parseISO(trip.end_date), 'MMM d, yyyy')}`
    : null

  return (
    <main className="hx-card" style={{ maxWidth: 440, margin: '48px auto', textAlign: 'center' }}>
      <AirplaneTilt className="hx-ic" weight="bold" style={{ fontSize: 36 }} aria-hidden="true" />
      {!trip && !error && <p role="status">Opening the invite…</p>}
      {trip && (
        <>
          <p className="hx-tiny">You are invited to</p>
          <h1 style={{ margin: '4px 0' }}>{trip.name}</h1>
          <p>{[trip.destination, dates].filter(Boolean).join(' · ')}</p>
          <p className="hx-tiny">{trip.travelers} {trip.travelers === 1 ? 'traveler' : 'travelers'} so far</p>
          <div style={{ marginTop: 18 }}><Button onClick={join} disabled={busy} data-focus>{busy ? 'Joining…' : 'Join this trip'}</Button></div>
        </>
      )}
      {error && (
        <p className="hx-err" role="alert" style={{ marginTop: 12 }}>
          <WarningCircle className="hx-ic hx-s" weight="bold" />{error}
        </p>
      )}
      {error && <Button kind="sec" onClick={() => navigate('/')}>Go to my trips</Button>}
    </main>
  )
}
