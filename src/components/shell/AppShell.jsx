import { useNavigate, useLocation } from 'react-router-dom'
import { Compass, AirplaneTilt, UsersThree, UserCircle, CaretLeft } from '@phosphor-icons/react'
import { useAuth } from '../../contexts/useAuth'
import { usePendingCount } from '../../lib/usePendingCount'
import { initialOf } from '../../ui/people'

const NAV = [
  { id: 'trips', label: 'Trips', path: '/', Icon: Compass },
  { id: 'flights', label: 'Flights', path: '/flights', Icon: AirplaneTilt },
  { id: 'friends', label: 'Friends', path: '/friends', Icon: UsersThree },
  { id: 'account', label: 'Account', path: '/account', Icon: UserCircle },
]
function NavIcon({ icon, ...rest }) {
  const Icon = icon
  return <Icon {...rest} />
}
const activeOf = p => (p.startsWith('/flights') ? 'flights' : p.startsWith('/friends') ? 'friends' : p.startsWith('/account') ? 'account' : 'trips')
const isTop = p => p === '/' || p.startsWith('/flights') || p.startsWith('/friends') || p.startsWith('/account')
const isTrip = p => /^\/trips\/[^/]+/.test(p) && !p.startsWith('/trips/upcoming')
// Pages that have not been redesigned yet keep their own padding.
const isNew = p => p === '/' || isTrip(p)

export default function AppShell({ children }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const pending = usePendingCount()
  const active = activeOf(pathname)
  const top = isTop(pathname)
  const name = user?.full_name || user?.user_metadata?.full_name || user?.email || ''

  return (
    <>
      <header className="hx-top" data-trip={isTrip(pathname) ? '' : undefined}>
        {/* Inside Hive: Hive's 44px button goes here and Hive drops its own bar (hive-chrome.js). */}
        <span data-hive-slot hidden style={{ color: 'var(--ink2)' }} />
        {isTrip(pathname) && (
          <button type="button" className="hx-tbtn hx-mobOnly" onClick={() => navigate('/')}>
            <CaretLeft className="hx-ic hx-s" weight="bold" />Trips
          </button>
        )}
        <span className="hx-brand">Wander</span>
        <nav className="hx-navlinks" aria-label="Primary">
          {NAV.map(({ id, label, path, Icon }) => (
            <button key={id} type="button" onClick={() => navigate(path)} aria-current={active === id ? 'page' : undefined}>
              <NavIcon icon={Icon} className="hx-ic hx-s" weight="bold" />{label}
              {id === 'friends' && pending > 0 && <span className="hx-badge" aria-label={`${pending} requests`}>{pending}</span>}
            </button>
          ))}
        </nav>
        <span className="hx-sp" />
        <button type="button" className="hx-avatar" onClick={() => navigate('/account')} aria-label={`Signed in as ${name}. Open account`}>
          {initialOf(name)}
        </button>
      </header>

      <main className={`hx-app ${isNew(pathname) ? '' : 'hx-legacy'}`}>
        {children}
        <p className="hx-foot">
          Something not right? <a href="https://ticketbooth.netlify.app/" target="_blank" rel="noopener noreferrer">Report a bug or request a feature</a>
        </p>
      </main>

      {top && (
        <nav className="hx-tabbar" aria-label="Primary">
          {NAV.map(({ id, label, path, Icon }) => (
            <button key={id} type="button" onClick={() => navigate(path)} aria-current={active === id ? 'page' : undefined}>
              <NavIcon icon={Icon} className="hx-ic" weight={active === id ? 'fill' : 'bold'} />{label}
              {id === 'friends' && pending > 0 && <span className="hx-badge" aria-label={`${pending} requests`}>{pending}</span>}
            </button>
          ))}
        </nav>
      )}
    </>
  )
}
