import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { useAuth } from './contexts/useAuth'
import AutoSyncWatcher from './components/AutoSyncWatcher'
import AuthPage from './pages/AuthPage'
import TripsPage from './pages/TripsPage'
import TripDetailPage from './pages/TripDetailPage'
import JoinPage from './pages/JoinPage'
import AccountPage from './pages/AccountPage'
import FriendsPage from './pages/FriendsPage'
import FlightsPage from './pages/FlightsPage'
import UpcomingTripPage from './pages/UpcomingTripPage'
import WhatsNew from './components/WhatsNew'
import WelcomeTour from './components/WelcomeTour'
import AppShell from './components/shell/AppShell'
import { ToastProvider } from './ui/Toast'
import { SlowLoad } from './ui/SlowLoad'

// A join link opened while signed out: remember it through sign-up (the
// confirmation email and Google both come back to "/"), then carry on to it.
const PENDING_JOIN = 'wander.pendingJoin'

function AppRoutes() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (loading) return
    const here = window.location.pathname
    if (!user && /^\/join\/[\w-]+$/.test(here)) localStorage.setItem(PENDING_JOIN, here)
    if (user && here === '/') {
      const pending = localStorage.getItem(PENDING_JOIN)
      if (pending) { localStorage.removeItem(PENDING_JOIN); navigate(pending, { replace: true }) }
    }
  }, [user, loading, navigate])

  if (loading) return (
    <div className="hx-loading" role="status" aria-live="polite">
      <div className="hx-brandBig">Wander</div>
      <p>Getting your trips ready…</p>
      <SlowLoad />
    </div>
  )

  if (!user) return (
    <>
      <AuthPage />
      <p className="hx-foot" style={{ margin: '0 auto', padding: '0 18px 18px', textAlign: 'center', border: 0, maxWidth: 440 }}>
        <a href="https://ticketbooth.netlify.app/" target="_blank" rel="noopener noreferrer">Report a bug or request a feature</a>
      </p>
    </>
  )

  return (
    <>
    <WelcomeTour />
    <AutoSyncWatcher />
    <AppShell>
    <Routes>
      <Route path="/" element={<TripsPage />} />
      <Route path="/trips/upcoming" element={<UpcomingTripPage />} />
      <Route path="/join/:token" element={<JoinPage />} />
      <Route path="/trips/:id" element={<TripDetailPage />} />
      <Route path="/flights" element={<FlightsPage />} />
      <Route path="/friends" element={<FriendsPage />} />
      <Route path="/account" element={<AccountPage />} />
      
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
    </AppShell>
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
          <WhatsNew />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}