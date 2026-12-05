import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { collection, query, where, onSnapshot } from '../lib/store'
import { Compass, User, Users, Plane } from 'lucide-react'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { FRIENDSHIP_STATUS } from '../lib/friends'

// Incoming friend requests, live: the Friends badge on the tabs and the rail.
function usePendingCount() {
  const { user } = useAuth()
  const [pendingCount, setPendingCount] = useState(0)

  // Live-update the badge whenever incoming requests appear or get accepted.
  useEffect(() => {
    if (!user?.id) return
    const q = query(
      collection(db, 'friendships'),
      where('users', 'array-contains', user.id),
      where('status', '==', FRIENDSHIP_STATUS.PENDING),
    )
    return onSnapshot(q, snap => {
      const incoming = snap.docs.filter(d => d.data().requester_id !== user.id)
      setPendingCount(incoming.length)
    }, () => setPendingCount(0))
  }, [user?.id])
  return pendingCount
}

const TABS = [
  { id: 'trips', label: 'Trips', path: '/', icon: Compass },
  { id: 'flights', label: 'Flights', path: '/flights', icon: Plane },
  { id: 'friends', label: 'Friends', path: '/friends', icon: Users },
  { id: 'account', label: 'Account', path: '/account', icon: User },
]

const tabFor = (pathname) =>
  pathname.startsWith('/flights') ? 'flights'
    : pathname.startsWith('/friends') ? 'friends'
      : pathname.startsWith('/account') ? 'account' : 'trips'

/**
 * Laptops and landscape tablets (lg, 1024px+): a side rail on every signed-in
 * screen, trips included, in place of the bottom tabs.
 */
export function SideRail() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const pendingCount = usePendingCount()
  const active = tabFor(pathname)
  return (
    <nav className="wander-rail hidden lg:flex" aria-label="Primary">
      <p className="wander-rail-brand font-display text-3xl font-light italic px-3 pb-6" style={{ color: '#f2ede6' }}>wander</p>
      {/* Inside Hive: Hive's button leads the rail and Hive drops its own bar (hive-chrome.js, loaded in index.html). */}
      <span data-hive-slot hidden className="wander-rail-slot" style={{ color: '#8a8070' }} />
      {TABS.map(({ id, label, path, icon }) => {
        const Icon = icon
        return (
          <button key={id} onClick={() => navigate(path)} aria-current={active === id ? 'page' : undefined}
            className={`wander-rail-link${active === id ? ' active' : ''}`}>
            <Icon size={18} />
            <span className="flex-1 text-left">{label}</span>
            {id === 'friends' && pendingCount > 0 && <span className="wander-rail-badge">{pendingCount > 9 ? '9+' : pendingCount}</span>}
          </button>
        )
      })}
    </nav>
  )
}

export default function BottomNav({ active }) {
  const navigate = useNavigate()
  const pendingCount = usePendingCount()
  // Lets index.css make room for the top bar below, on the screens that show it.
  useEffect(() => {
    document.documentElement.classList.add('wander-has-bar')
    return () => document.documentElement.classList.remove('wander-has-bar')
  }, [])

  return (
    <>
    {/* Inside Hive on a phone: a slim top bar, Hive's button at its left (index.css shows it only then). */}
    <header className="wander-hive-bar">
      <span data-hive-slot hidden style={{ color: '#a39a8c' }} />
      <span className="font-display text-2xl font-light italic" style={{ color: '#f2ede6' }}>wander</span>
    </header>
    <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around px-8 pt-2.5 lg:hidden"
      style={{
        background: 'rgba(10,9,8,0.95)',
        backdropFilter: 'blur(20px)',
        borderTop: '1px solid rgba(108,195,201,0.08)',
        // Room under the labels for the footer link that sits in this band
        // (9px text and 4px under it), then the home indicator when installed.
        paddingBottom: 'calc(1.3rem + var(--safe-bottom))',
      }}>
      <NavItem
        icon={<Compass size={20} />}
        label="Trips"
        active={active === 'trips'}
        onClick={() => navigate('/')}
      />
      <NavItem
        icon={<Plane size={20} />}
        label="Flights"
        active={active === 'flights'}
        onClick={() => navigate('/flights')}
      />
      <NavItem
        icon={<Users size={20} />}
        label="Friends"
        active={active === 'friends'}
        badge={pendingCount}
        onClick={() => navigate('/friends')}
      />
      <NavItem
        icon={<User size={20} />}
        label="Account"
        active={active === 'account'}
        onClick={() => navigate('/account')}
      />
    </div>
    </>
  )
}

function NavItem({ icon, label, active, onClick, badge }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center gap-1 transition-all"
      style={{ color: active ? '#6cc3c9' : '#5a5248' }}>
      <div className="relative">
        {icon}
        {badge > 0 && (
          <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full text-[10px] font-semibold flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, #6cc3c9 0%, #3fa3ad 100%)',
              color: '#0a0908',
              boxShadow: '0 0 0 2px rgba(10,9,8,0.95)',
              lineHeight: 1,
            }}>
            {badge > 9 ? '9+' : badge}
          </span>
        )}
      </div>
      <span className="text-xs tracking-wider">{label}</span>
    </button>
  )
}