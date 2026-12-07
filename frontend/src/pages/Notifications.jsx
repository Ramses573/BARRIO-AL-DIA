import React, { useState, useEffect } from 'react'
import {
  Bell,
  BellRing,
  AlertTriangle,
  MapPin,
  Clock,
  Trash2,
  Send,
  ShieldAlert,
  Info,
  CheckCircle2,
  Sliders,
  Volume2
} from 'lucide-react'
import {
  getNotifications,
  addNotification,
  dismissNotification,
  wipeNotifications,
  fetchNotificationsFromApi
} from '../services/notificationService'
import { subscribeToHubEvent } from '../utils/signalRHelper'
import { useToast } from '../components/Toast'
import { isOfficialUser } from '../services/authService'
import './Notifications.css'

const RISK_FILTERS = ['Todas', 'RIESGO ALTO', 'RIESGO MEDIO', 'RIESGO BAJO']

export default function Notifications() {
  const { addToast } = useToast()
  const isOfficial = isOfficialUser()
  const [notifications, setNotifications] = useState(getNotifications())
  const [riskFilter, setRiskFilter] = useState('Todas')
  const [showPreferences, setShowPreferences] = useState(false)

  // Formulario de emisión en vivo
  const [title, setTitle] = useState('')
  const [location, setLocation] = useState('')
  const [category, setCategory] = useState('Inundación')
  const [riskLevel, setRiskLevel] = useState('RIESGO MEDIO')
  const [description, setDescription] = useState('')
  const [recommendation, setRecommendation] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [preferences, setPreferences] = useState(() => {
    try {
      const stored = localStorage.getItem('barrio_alert_preferences')
      if (stored) return JSON.parse(stored)
    } catch {
      // Fallback
    }
    return {
      soundEnabled: true,
      onlyHighRisk: false
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('barrio_alert_preferences', JSON.stringify(preferences))
    } catch {
      // Fallback
    }
  }, [preferences])

  useEffect(() => {
    const loadAlerts = () => {
      fetchNotificationsFromApi()
        .then((data) => {
          if (Array.isArray(data)) {
            setNotifications(data)
          }
        })
        .catch(() => {})
    }

    loadAlerts()
    const unsubscribe = subscribeToHubEvent('NotificationsUpdated', loadAlerts)
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe()
    }
  }, [])

  const playPushAlertSound = () => {
    if (!preferences.soundEnabled) return
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (AudioContext) {
        const ctx = new AudioContext()
        const now = ctx.currentTime
        const osc1 = ctx.createOscillator()
        const gain1 = ctx.createGain()
        osc1.type = 'sine'
        osc1.frequency.setValueAtTime(800, now)
        gain1.gain.setValueAtTime(0.16, now)
        gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.14)
        osc1.connect(gain1)
        gain1.connect(ctx.destination)
        osc1.start(now)
        osc1.stop(now + 0.14)

        const osc2 = ctx.createOscillator()
        const gain2 = ctx.createGain()
        osc2.type = 'sine'
        osc2.frequency.setValueAtTime(1060, now + 0.12)
        gain2.gain.setValueAtTime(0.2, now + 0.12)
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.36)
        osc2.connect(gain2)
        gain2.connect(ctx.destination)
        osc2.start(now + 0.12)
        osc2.stop(now + 0.36)
      }
    } catch {
      // Fallback
    }
  }

  const handleEmitAlert = async (e) => {
    e.preventDefault()
    if (title.trim().length < 4) {
      addToast('El título de la alerta debe tener al menos 4 caracteres.', 'warning')
      return
    }
    if (location.trim().length < 3) {
      addToast('La ubicación debe tener al menos 3 caracteres.', 'warning')
      return
    }

    setSubmitting(true)
    const created = addNotification({
      title: title.trim(),
      category,
      location: location.trim(),
      riskLevel,
      description: description.trim() || 'Alerta preventiva emitida por la municipalidad.',
      recommendation: recommendation.trim() || 'Transitar con precaución y seguir indicaciones oficiales.'
    })

    setNotifications((prev) => [created, ...prev])
    setTitle('')
    setLocation('')
    setDescription('')
    setRecommendation('')
    setSubmitting(false)

    playPushAlertSound()
    addToast('Alerta comunitaria publicada en tiempo real (Web y Móvil).', 'success')
  }

  const handleDismiss = (id) => {
    const updated = dismissNotification(id)
    setNotifications(updated)
    addToast('Alerta descartada.', 'info')
  }

  const handleWipeAll = async () => {
    await wipeNotifications()
    setNotifications([])
    addToast('Todas las alertas activas fueron limpiadas.', 'info')
  }

  const getRiskMeta = (level) => {
    const upper = (level || '').toUpperCase()
    if (upper.includes('ALTO')) return { cls: 'risk-high', icon: ShieldAlert }
    if (upper.includes('BAJO')) return { cls: 'risk-low', icon: CheckCircle2 }
    return { cls: 'risk-medium', icon: AlertTriangle }
  }

  const filtered = notifications.filter((item) => {
    if (riskFilter === 'Todas') return true
    return (item.riskLevel || '').toUpperCase() === riskFilter
  })

  return (
    <div className="alerts-page-wrapper">
      <header className="alerts-header">
        <div className="alerts-header-left">
          <div className="alerts-live-pill">
            <span className="alerts-live-dot" />
            <span>DESPACHO EN VIVO</span>
            <span className="alerts-live-dot" />
            <span>SIGNALR</span>
          </div>
          <h1>Centro de Alertas Comunitarias</h1>
          <p>
            Emite avisos preventivos oficiales que llegan al instante a la aplicación web y móvil de los vecinos.
          </p>
        </div>

        <div className="alerts-header-actions">
          <button
            type="button"
            className="btn-alert-secondary"
            onClick={() => {
              playPushAlertSound()
              addToast('Sonido de alerta verificado.', 'info')
            }}
          >
            <Volume2 size={15} /> Probar Sonido
          </button>
          <button
            type="button"
            className={`btn-alert-secondary ${showPreferences ? 'active' : ''}`}
            onClick={() => setShowPreferences((prev) => !prev)}
          >
            <Sliders size={15} /> Preferencias
          </button>
          {notifications.length > 0 && (
            <button
              type="button"
              className="btn-alert-danger"
              onClick={handleWipeAll}
            >
              <Trash2 size={15} /> Limpiar Todas
            </button>
          )}
        </div>
      </header>

      {showPreferences && (
        <div className="alerts-prefs-bar">
          <label className="alerts-pref-toggle">
            <input
              type="checkbox"
              checked={preferences.soundEnabled}
              onChange={(e) => setPreferences((p) => ({ ...p, soundEnabled: e.target.checked }))}
            />
            <span>Reproducir sonido al emitir o recibir alerta</span>
          </label>
          <label className="alerts-pref-toggle">
            <input
              type="checkbox"
              checked={preferences.onlyHighRisk}
              onChange={(e) => {
                const checked = e.target.checked
                setPreferences((p) => ({ ...p, onlyHighRisk: checked }))
                setRiskFilter(checked ? 'RIESGO ALTO' : 'Todas')
              }}
            />
            <span>Mostrar solo alertas de riesgo alto</span>
          </label>
        </div>
      )}

      <div className="alerts-main-grid" style={!isOfficial ? { gridTemplateColumns: '1fr' } : undefined}>
        {/* Formulario para emitir nueva alerta (solo administradores) */}
        {isOfficial && (
        <section className="alerts-composer-card">
          <div className="alerts-card-title">
            <BellRing size={18} className="text-blue" />
            <h2>Emitir Nueva Alerta</h2>
          </div>

          <form onSubmit={handleEmitAlert} className="alerts-form">
            <div className="alerts-field">
              <label htmlFor="alert-title">Título de la alerta *</label>
              <input
                id="alert-title"
                type="text"                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="alerts-field">
              <label htmlFor="alert-location">Cantón / Ubicación exacta *</label>
              <input
                id="alert-location"
                type="text"                value={location}
                onChange={(e) => setLocation(e.target.value)}
                required
              />
            </div>

            <div className="alerts-field-row">
              <div className="alerts-field">
                <label htmlFor="alert-cat">Categoría</label>
                <select
                  id="alert-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="Inundación">Inundación</option>
                  <option value="Accidente">Accidente</option>
                  <option value="Calles dañadas">Calles dañadas</option>
                  <option value="Poste sin luz">Poste sin luz</option>
                  <option value="Incendio">Incendio</option>
                  <option value="Inseguridad">Inseguridad</option>
                </select>
              </div>

              <div className="alerts-field">
                <label htmlFor="alert-risk">Nivel de riesgo</label>
                <select
                  id="alert-risk"
                  value={riskLevel}
                  onChange={(e) => setRiskLevel(e.target.value)}
                >
                  <option value="RIESGO ALTO">RIESGO ALTO</option>
                  <option value="RIESGO MEDIO">RIESGO MEDIO</option>
                  <option value="RIESGO BAJO">RIESGO BAJO</option>
                </select>
              </div>
            </div>

            <div className="alerts-field">
              <label htmlFor="alert-desc">Descripción</label>
              <textarea
                id="alert-desc"
                rows={3}                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="alerts-field">
              <label htmlFor="alert-rec">Recomendación oficial</label>
              <input
                id="alert-rec"
                type="text"                value={recommendation}
                onChange={(e) => setRecommendation(e.target.value)}
              />
            </div>

            <button type="submit" className="btn-emit-alert" disabled={submitting}>
              <Send size={15} />
              <span>{submitting ? 'Publicando...' : 'Publicar Alerta en Vivo'}</span>
            </button>
          </form>
        </section>
        )}

        {/* Lista en vivo de alertas emitidas */}
        <section className="alerts-feed-card">
          <div className="alerts-feed-header">
            <div className="alerts-card-title">
              <Bell size={18} className="text-blue" />
              <h2>Alertas Activas ({filtered.length})</h2>
            </div>

            <div className="alerts-filter-pills">
              {RISK_FILTERS.map((rf) => (
                <button
                  key={rf}
                  type="button"
                  className={`alerts-filter-pill ${riskFilter === rf ? 'active' : ''}`}
                  onClick={() => setRiskFilter(rf)}
                >
                  {rf === 'Todas' ? 'Todas' : rf.replace('RIESGO ', '')}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="alerts-empty-state">
              <Info size={34} />
              <h3>No hay alertas activas</h3>
              <p>
                Cuando publiques una alerta desde el formulario, aparecerá aquí y en la pestaña Alertas de la app móvil al instante.
              </p>
            </div>
          ) : (
            <div className="alerts-list">
              {filtered.map((item) => {
                const risk = getRiskMeta(item.riskLevel)
                const RiskIcon = risk.icon
                return (
                  <article key={item.id} className="alert-item-card">
                    <div className="alert-item-top">
                      <span className={`alert-risk-badge ${risk.cls}`}>
                        <RiskIcon size={13} />
                        {item.riskLevel || 'RIESGO MEDIO'}
                      </span>
                      <span className="alert-category-tag">{item.category || 'Comunal'}</span>
                      <span className="alert-time">
                        <Clock size={12} /> {item.time || item.date || 'Reciente'}
                      </span>
                      {isOfficial && (
                        <button
                          type="button"
                          className="btn-dismiss-alert"
                          onClick={() => handleDismiss(item.id)}
                          title="Descartar alerta"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    <h3>{item.title}</h3>

                    <div className="alert-location-row">
                      <MapPin size={14} />
                      <span>{item.location}</span>
                    </div>

                    {item.description && <p className="alert-desc">{item.description}</p>}

                    {item.recommendation && (
                      <div className="alert-rec-box">
                        <strong>Recomendación:</strong> {item.recommendation}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
