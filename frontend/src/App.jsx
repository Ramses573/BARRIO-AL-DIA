import React, { Suspense, lazy } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom"
import { ToastProvider } from './components/Toast'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import OfflineSyncBanner from './components/OfflineSyncBanner'
import CommunityChatWidget from './components/CommunityChatWidget'
import ThorAssistantWidget from './components/ThorAssistantWidget'
import IntroVideoOverlay from './components/IntroVideoOverlay'
import WelcomeModal from './components/WelcomeModal'
import { isAuthenticated, isOfficialUser, mustChangePassword } from './services/authService'
import './App.css'

const RELOAD_FLAG = 'barrio_chunk_reload'

function lazyWithRetry(importer) {
  return lazy(async () => {
    try {
      const mod = await importer()
      try { window.sessionStorage.removeItem(RELOAD_FLAG) } catch { /* noop */ }
      return mod
    } catch (err) {
      let alreadyReloaded = false
      try { alreadyReloaded = window.sessionStorage.getItem(RELOAD_FLAG) === '1' } catch { /* noop */ }
      if (!alreadyReloaded) {
        try { window.sessionStorage.setItem(RELOAD_FLAG, '1') } catch { /* noop */ }
        window.location.reload()
        return new Promise(() => {})
      }
      throw err
    }
  })
}

class RouteErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="route-loading-fallback" role="alert">
          <p style={{ margin: 0, fontWeight: 700 }}>Hubo una actualización reciente de la página.</p>
          <button
            type="button"
            onClick={() => {
              try { window.sessionStorage.removeItem(RELOAD_FLAG) } catch { /* noop */ }
              window.location.reload()
            }}
            style={{
              marginTop: '0.75rem',
              background: '#0284c7',
              color: '#ffffff',
              border: 'none',
              borderRadius: '10px',
              padding: '0.6rem 1.2rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Recargar ahora
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

const Home = lazyWithRetry(() => import('./pages/Home'))
const ReportIncident = lazyWithRetry(() => import('./pages/ReportIncident'))
const Incidents = lazyWithRetry(() => import('./pages/Incidents'))
const IncidentDetail = lazyWithRetry(() => import('./pages/IncidentDetail'))
const Notifications = lazyWithRetry(() => import('./pages/Notifications'))
const Map = lazyWithRetry(() => import('./pages/Map'))
const AdminDashboard = lazyWithRetry(() => import('./pages/AdminDashboard'))
const Login = lazyWithRetry(() => import('./pages/Login'))
const VerifyAccount = lazyWithRetry(() => import('./pages/VerifyAccount'))
const ChangePassword = lazyWithRetry(() => import('./pages/ChangePassword'))
const ResetPassword = lazyWithRetry(() => import('./pages/ResetPassword'))
const TrackIncident = lazyWithRetry(() => import('./pages/TrackIncident'))
const NewsFeed = lazyWithRetry(() => import('./pages/NewsFeed'))

function RouteFallback() {
  return (
    <div className="route-loading-fallback" role="status" aria-live="polite">
      <div className="route-loading-spinner" />
      <span>Cargando vista...</span>
    </div>
  )
}

function ProtectedRoute({ children, allowTempPassword = false, officialOnly = false }) {
  const isAuth = isAuthenticated()
  const location = useLocation()

  if (!isAuth) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (!allowTempPassword && mustChangePassword()) {
    return <Navigate to="/change-password" replace />
  }

  if (officialOnly && !isOfficialUser()) {
    return <Navigate to="/" replace />
  }

  return children
}

export default function App() {
  return (
    <ToastProvider>
      <IntroVideoOverlay />
      <Router>
        <Navbar />
        <OfflineSyncBanner />
        <WelcomeModal />
        <RouteErrorBoundary>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/verify" element={<VerifyAccount />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/change-password" element={<ProtectedRoute allowTempPassword><ChangePassword /></ProtectedRoute>} />
              <Route path="/map" element={<ProtectedRoute><Map /></ProtectedRoute>} />
              <Route path="/report" element={<ProtectedRoute><ReportIncident /></ProtectedRoute>} />
              <Route path="/incidents" element={<ProtectedRoute><Incidents /></ProtectedRoute>} />
              <Route path="/incidents/:id" element={<ProtectedRoute><IncidentDetail /></ProtectedRoute>} />
              <Route path="/track" element={<ProtectedRoute><TrackIncident /></ProtectedRoute>} />
              <Route path="/track/:code" element={<ProtectedRoute><TrackIncident /></ProtectedRoute>} />
              <Route path="/noticias" element={<ProtectedRoute><NewsFeed /></ProtectedRoute>} />
              <Route path="/" element={<ProtectedRoute><Home /></ProtectedRoute>} />
              <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
              <Route path="/admin" element={<ProtectedRoute officialOnly><AdminDashboard /></ProtectedRoute>} />
              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
        <Footer />
        <ThorAssistantWidget />
        <CommunityChatWidget />
      </Router>
    </ToastProvider>
  )
}
