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

const Home = lazy(() => import('./pages/Home'))
const ReportIncident = lazy(() => import('./pages/ReportIncident'))
const Incidents = lazy(() => import('./pages/Incidents'))
const IncidentDetail = lazy(() => import('./pages/IncidentDetail'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Map = lazy(() => import('./pages/Map'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const Login = lazy(() => import('./pages/Login'))
const VerifyAccount = lazy(() => import('./pages/VerifyAccount'))
const ChangePassword = lazy(() => import('./pages/ChangePassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const TrackIncident = lazy(() => import('./pages/TrackIncident'))
const NewsFeed = lazy(() => import('./pages/NewsFeed'))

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
        <Footer />
        <ThorAssistantWidget />
        <CommunityChatWidget />
      </Router>
    </ToastProvider>
  )
}
