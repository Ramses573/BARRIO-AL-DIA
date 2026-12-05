import React, { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ShieldCheck, Sparkles } from 'lucide-react'
import { getCurrentOfficial, isAuthenticated, mustChangePassword } from '../services/authService'
import './WelcomeModal.css'

const WELCOME_PENDING_KEY = 'barrio_welcome_pending'
const AUTO_CLOSE_SECONDS = 5

export default function WelcomeModal() {
  const location = useLocation()
  const [visible, setVisible] = useState(false)
  const [user, setUser] = useState(null)
  const [secondsLeft, setSecondsLeft] = useState(AUTO_CLOSE_SECONDS)

  useEffect(() => {
    try {
      const pending = sessionStorage.getItem(WELCOME_PENDING_KEY) === '1'
      if (pending && isAuthenticated() && !mustChangePassword()) {
        sessionStorage.removeItem(WELCOME_PENDING_KEY)
        setUser(getCurrentOfficial())
        setSecondsLeft(AUTO_CLOSE_SECONDS)
        setVisible(true)
      }
    } catch {
      // ignore storage errors
    }
  }, [location.pathname])

  useEffect(() => {
    if (!visible) return undefined
    if (secondsLeft <= 0) {
      setVisible(false)
      return undefined
    }
    const timer = setTimeout(() => setSecondsLeft((prev) => prev - 1), 1000)
    return () => clearTimeout(timer)
  }, [visible, secondsLeft])

  if (!visible) return null

  const roleText = (user?.role || '').toLowerCase()
  const isAdmin =
    user?.userType === 'Official' ||
    roleText.includes('admin') ||
    roleText.includes('municipal') ||
    roleText.includes('inspector')

  const progressPct = Math.max(0, Math.round((secondsLeft / AUTO_CLOSE_SECONDS) * 100))

  return (
    <div className="welcome-modal-backdrop" role="dialog" aria-modal="true" aria-label="Bienvenida">
      <div className="welcome-modal-card">
        <div className="welcome-modal-badge">
          {isAdmin ? <ShieldCheck size={14} /> : <Sparkles size={14} />}
          <span>{isAdmin ? 'Panel Administrativo' : 'Comunidad BarrioAlDía'}</span>
        </div>

        <img src="/thor-mascot.png" alt="Thor, tu perro guardián" className="welcome-modal-logo" />

        <h2 className="welcome-modal-title">
          {isAdmin ? '¡Bienvenido, Administrador!' : '¡Bienvenido a BarrioAlDía!'}
        </h2>

        {user?.fullName && (
          <p className="welcome-modal-name">{user.fullName}</p>
        )}

        <p className="welcome-modal-desc">
          {isAdmin
            ? `¡Hola! Soy Thor 🐶🔍. Ya tengo todo listo${user?.entity ? ` en ${user.entity}` : ''} para que gestiones incidentes, emitas alertas en vivo y supervises tu cantón.`
            : '¡Hola! Soy Thor 🐶🔍, tu perro guardián. Ya puedes reportar incidentes con GPS, ver el mapa en tiempo real y recibir alertas de tu comunidad.'}
        </p>

        <div className="welcome-modal-progress-track" aria-hidden="true">
          <div className="welcome-modal-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <p className="welcome-modal-timer">
          Se cerrará automáticamente en {secondsLeft}s
        </p>

        <button
          type="button"
          className="welcome-modal-btn"
          onClick={() => setVisible(false)}
        >
          Listo
        </button>
      </div>
    </div>
  )
}
