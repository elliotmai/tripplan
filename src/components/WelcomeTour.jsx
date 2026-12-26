import { useState } from 'react'
import { useAuth } from '../contexts/useAuth'
import { Compass, AirplaneTilt, CalendarDots, Suitcase, ChatsCircle, Eye } from '@phosphor-icons/react'
import Sheet from '../ui/Sheet'
import { Button } from '../ui/Fields'

// A short, swipe-through tour of the main features, shown once to brand-new
// accounts. signUp() writes `intro_seen: false` on the profile; finishing or
// skipping flips it to true. Accounts made before this existed have no field,
// so they never see it.
const STEPS = [
  {
    Icon: Compass,
    title: name => `Welcome to Wander${name ? `, ${name}` : ''}`,
    body: 'Plan trips together with the people you’re traveling with. Everyone sees the same plan, and it stays up to date.',
  },
  {
    Icon: AirplaneTilt,
    title: () => 'Start a trip',
    body: 'Give it a destination and dates, then invite your travel mates by email or from your Friends. Everyone on a trip can add to it.',
  },
  {
    Icon: CalendarDots,
    title: () => 'Build the itinerary',
    body: 'The Plan tab lists your whole trip, with the next thing highlighted. Tap a day on the date strip to jump to it. Tap the plus to add an event, a flight or a stay, and pick who is going.',
  },
  {
    Icon: Suitcase,
    title: () => 'Share your travel',
    body: 'Add flights, trains and stays right on the Plan tab. One booking can cover several people. During the trip, the Flights page tracks flights live.',
  },
  {
    Icon: ChatsCircle,
    title: () => 'Decide together',
    body: 'Use Ideas to suggest plans and turn them into polls, and Photos for the trip’s albums. Under More you can find dates that suit everyone, and a history of every change, with undo.',
  },
  {
    Icon: Eye,
    title: () => 'Keep others in the loop',
    body: 'Add family or friends as observers and choose exactly what they see. Add a trip to your calendar app so it stays in sync.',
  },
]

export default function WelcomeTour() {
  const { user, updatePreferences } = useAuth()
  const [step, setStep] = useState(0)
  const [closed, setClosed] = useState(false)

  if (closed || user?.intro_seen !== false) return null

  const s = STEPS[step]
  const last = step === STEPS.length - 1
  const firstName = (user.full_name || user.user_metadata?.full_name || '').split(' ')[0]

  function finish() {
    setClosed(true)
    updatePreferences({ intro_seen: true }).catch(() => { })
  }

  return (
    <Sheet title={s.title(firstName)} onClose={finish}>
      <div key={step} className="hx-tourStep">
        <s.Icon className="hx-tourIco" weight="duotone" />
        <p className="hx-sub">{s.body}</p>
      </div>

      <div className="hx-tourDots" role="group" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
        {STEPS.map((_, i) => (
          <button key={i} type="button" onClick={() => setStep(i)} aria-label={`Step ${i + 1}`} aria-current={i === step ? 'step' : undefined}
            className="hx-dotBtn"><i className={i === step ? 'hx-on' : ''} /></button>
        ))}
      </div>

      <div className="hx-acts">
        {step > 0 && <Button kind="sec" onClick={() => setStep(step - 1)}>Back</Button>}
        {!last && <Button kind="sec" onClick={finish}>Skip</Button>}
        <Button onClick={last ? finish : () => setStep(step + 1)} data-focus>{last ? 'Start planning' : 'Next'}</Button>
      </div>
    </Sheet>
  )
}
