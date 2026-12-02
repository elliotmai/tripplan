import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, query, where, onSnapshot } from '../lib/store'
import { Compass, User, Users, Plane } from 'lucide-react'
import { db } from '../lib/firebase'
import { useAuth } from '../contexts/useAuth'
import { FRIENDSHIP_STATUS } from '../lib/friends'

export default function BottomNav({ active }) {
  const navigate = useNavigate()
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

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around px-8 pt-2.5"
      style={{
        background: 'rgba(10,9,8,0.95)',
        backdropFilter: 'blur(20px)',
        borderTop: '1px solid rgba(212,184,122,0.08)',
        // Room under the labels for the footer link that sits in this band
        // (9px text and 4px under it), then the home indicator when installed.
        paddingBottom: 'calc(1.3rem + var(--safe-bottom))',
      }}>
      {/* Inside Hive: Hive's button is the first tab and Hive drops its own bar (hive-chrome.js, loaded in index.html). */}
      <span data-hive-slot="tab" hidden style={{ color: '#5a5248' }} />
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
  )
}

function NavItem({ icon, label, active, onClick, badge }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center gap-1 transition-all"
      style={{ color: active ? '#d4b87a' : '#5a5248' }}>
      <div className="relative">
        {icon}
        {badge > 0 && (
          <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full text-[10px] font-semibold flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, #d4b87a 0%, #c19a4e 100%)',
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