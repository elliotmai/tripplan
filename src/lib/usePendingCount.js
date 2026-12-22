import { useEffect, useState } from 'react'
import { collection, query, where, onSnapshot } from './store'
import { db } from './firebase'
import { useAuth } from '../contexts/useAuth'
import { FRIENDSHIP_STATUS } from './friends'

// Incoming friend requests, live: the badge on the Friends tab.
export function usePendingCount() {
  const { user } = useAuth()
  const [pendingCount, setPendingCount] = useState(0)
  useEffect(() => {
    if (!user?.id) return undefined
    const q = query(
      collection(db, 'friendships'),
      where('users', 'array-contains', user.id),
      where('status', '==', FRIENDSHIP_STATUS.PENDING),
    )
    return onSnapshot(q, snap => {
      setPendingCount(snap.docs.filter(d => d.data().requester_id !== user.id).length)
    }, () => setPendingCount(0))
  }, [user?.id])
  return pendingCount
}

