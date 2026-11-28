import React, { Suspense, lazy } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom"
import { ToastProvider } from './components/Toast'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import OfflineSyncBanner from './components/OfflineSyncBanner'
import CommunityChatWidget from './components/CommunityChatWidget'
import { isAuthenticated } from './services/authService'
import './App.css'

const Home = lazy(() => import('./pages/Home'))
const ReportIncident = lazy(() => import('./pages/ReportIncident'))
const Incidents = lazy(() => import('./pages/Incidents'))
const IncidentDetail = lazy(() => import('./pages/IncidentDetail'))
const Notifications = lazy(() => import('./pages/Notifications'))
const Map = lazy(() => import('./pages/Map'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const Login = lazy(() => import('./pages/Login'))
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

function ProtectedRoute({ children }) {
  const isAuth = isAuthenticated()
  const location = useLocation()

  if (!isAuth) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return children
}

export default function App() {
  return (
    <ToastProvider>
      <Router>
        <Navbar />
        <OfflineSyncBanner />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/map" element={<Map />} />
            <Route path="/report" element={<ReportIncident />} />
            <Route path="/incidents" element={<Incidents />} />
            <Route path="/incidents/:id" element={<IncidentDetail />} />
            <Route path="/track" element={<TrackIncident />} />
            <Route path="/track/:code" element={<TrackIncident />} />
            <Route path="/noticias" element={<NewsFeed />} />
            <Route path="/" element={<ProtectedRoute><Home /></ProtectedRoute>} />
            <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute><AdminDashboard /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/map" replace />} />
          </Routes>
        </Suspense>
        <Footer />
        <CommunityChatWidget />
      </Router>
    </ToastProvider>
  )
}
