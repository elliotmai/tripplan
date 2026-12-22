import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { useAuth } from './contexts/useAuth'
import AutoSyncWatcher from './components/AutoSyncWatcher'
import AuthPage from './pages/AuthPage'
import TripsPage from './pages/TripsPage'
import TripDetailPage from './pages/TripDetailPage'
import AccountPage from './pages/AccountPage'
import FriendsPage from './pages/FriendsPage'
import FlightsPage from './pages/FlightsPage'
import UpcomingTripPage from './pages/UpcomingTripPage'
import WhatsNew from './components/WhatsNew'
import WelcomeTour from './components/WelcomeTour'
import AppShell from './components/shell/AppShell'
import { ToastProvider } from './ui/Toast'

function AppRoutes() {
  const { user, loading } = useAuth()

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0908' }}>
      <div style={{ color: '#D9B65A', fontFamily: 'Cormorant Garamond, serif', fontSize: '2.5rem', fontStyle: 'italic', fontWeight: 500 }}>
        wander
      </div>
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