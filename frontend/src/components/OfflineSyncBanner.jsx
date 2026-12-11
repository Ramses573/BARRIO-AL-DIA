import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import * as signalR from '@microsoft/signalr'
import {
  WifiOff,
  Wifi,
  Download,
  Bell,
  CheckCircle2,
  X,
  Smartphone
} from 'lucide-react'
import { useToast } from './Toast'
import { getSignalRHubUrl } from '../utils/signalRHelper'
import { getCurrentOfficial, isOfficialUser } from '../services/authService'
import './OfflineSyncBanner.css'

export default function OfflineSyncBanner() {
  const navigate = useNavigate()
  const { addToast } = useToast()
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const [showReconnected, setShowReconnected] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [canInstall, setCanInstall] = useState(false)
  const [dismissedInstall, setDismissedInstall] = useState(() => {
    try { return window.sessionStorage.getItem('barrio_pwa_dismissed') === '1' } catch { return false }
  })
  const [notifEnabled, setNotifEnabled] = useState(
    () => typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted'
  )

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      setShowReconnected(true)
      addToast('Conexión a internet restablecida. Sincronización activa.', 'success')
      const timer = setTimeout(() => setShowReconnected(false), 4000)
      // Conectar eventos en vivo de SignalR a notificaciones de escritorio cuando el permiso esté activo
  useEffect(() => {
    if (!notifEnabled || typeof window === 'undefined' || !('Notification' in window)) return
    if (Notification.permission !== 'granted') return

    let connection = null
    let lastAlertAt = 0
    const sendDesktopNotif = (title, body, onClickAction) => {
      const now = Date.now()
      if (now - lastAlertAt < 3500) return
      lastAlertAt = now
      try {
        const notif = new Notification(title, { body, icon: '/favicon.svg' })
        if (typeof onClickAction === 'function') {
          notif.onclick = () => {
            try { window.focus() } catch { /* noop */ }
            notif.close()
            onClickAction()
          }
        }
      } catch {
        // Ignorar si el navegador bloquea en este contexto
      }
    }

    try {
      connection = new signalR.HubConnectionBuilder()
        .withUrl(getSignalRHubUrl())
        .withAutomaticReconnect([0, 2000, 5000])
        .build()

      connection.on('IncidentsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Incidentes',
          'Se registró o actualizó un reporte comunitario.',
          () => navigate('/incidents')
        )
      })

      connection.on('NotificationsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Alerta Cantonal',
          'Hay una nueva alerta municipal o emergencia activa.',
          () => navigate('/notifications')
        )
      })

      connection.on('NewsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Boletín Cantonal',
          'Se publicó un nuevo comunicado municipal.',
          () => navigate('/noticias')
        )
      })

      connection.on('ReceiveMessage', (msg) => {
        if (!msg) return
        const code = String(msg.ticketCode || 'GENERAL').toUpperCase()
        if (code === 'ADMIN-ONLY' && !isOfficialUser()) return
        const current = getCurrentOfficial()
        const myName = current?.fullName || current?.username
        if (myName && msg.senderName === myName) return
        const preview = msg.messageType === 'Text' ? msg.content : `[${msg.messageType}]`
        sendDesktopNotif(
          `Nuevo mensaje en ${code}`,
          `${msg.senderName || 'Usuario'}: ${preview}`,
          () => window.dispatchEvent(new CustomEvent('barrio:open-chat', { detail: { ticketCode: code } }))
        )
      })

      connection.start().catch(() => {})
    } catch {
      // Silencioso en modo offline
    }

    return () => {
      if (connection) {
        connection.stop().catch(() => {})
      }
    }
  }, [notifEnabled, navigate])

  return () => clearTimeout(timer)
    }

    const handleOffline = () => {
      setIsOnline(false)
      setShowReconnected(false)
      addToast('Sin conexión a internet. Modo sin conexión activado.', 'warning')
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    // Captura del evento de instalación PWA
    const handleBeforeInstall = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
      setCanInstall(true)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)

    // Conectar eventos en vivo de SignalR a notificaciones de escritorio cuando el permiso esté activo
  useEffect(() => {
    if (!notifEnabled || typeof window === 'undefined' || !('Notification' in window)) return
    if (Notification.permission !== 'granted') return

    let connection = null
    let lastAlertAt = 0
    const sendDesktopNotif = (title, body, onClickAction) => {
      const now = Date.now()
      if (now - lastAlertAt < 3500) return
      lastAlertAt = now
      try {
        const notif = new Notification(title, { body, icon: '/favicon.svg' })
        if (typeof onClickAction === 'function') {
          notif.onclick = () => {
            try { window.focus() } catch { /* noop */ }
            notif.close()
            onClickAction()
          }
        }
      } catch {
        // Ignorar si el navegador bloquea en este contexto
      }
    }

    try {
      connection = new signalR.HubConnectionBuilder()
        .withUrl(getSignalRHubUrl())
        .withAutomaticReconnect([0, 2000, 5000])
        .build()

      connection.on('IncidentsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Incidentes',
          'Se registró o actualizó un reporte comunitario.',
          () => navigate('/incidents')
        )
      })

      connection.on('NotificationsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Alerta Cantonal',
          'Hay una nueva alerta municipal o emergencia activa.',
          () => navigate('/notifications')
        )
      })

      connection.on('NewsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Boletín Cantonal',
          'Se publicó un nuevo comunicado municipal.',
          () => navigate('/noticias')
        )
      })

      connection.on('ReceiveMessage', (msg) => {
        if (!msg) return
        const code = String(msg.ticketCode || 'GENERAL').toUpperCase()
        if (code === 'ADMIN-ONLY' && !isOfficialUser()) return
        const current = getCurrentOfficial()
        const myName = current?.fullName || current?.username
        if (myName && msg.senderName === myName) return
        const preview = msg.messageType === 'Text' ? msg.content : `[${msg.messageType}]`
        sendDesktopNotif(
          `Nuevo mensaje en ${code}`,
          `${msg.senderName || 'Usuario'}: ${preview}`,
          () => window.dispatchEvent(new CustomEvent('barrio:open-chat', { detail: { ticketCode: code } }))
        )
      })

      connection.start().catch(() => {})
    } catch {
      // Silencioso en modo offline
    }

    return () => {
      if (connection) {
        connection.stop().catch(() => {})
      }
    }
  }, [notifEnabled, navigate])

  return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
    }
  }, [addToast])

  const handleInstallClick = async () => {
    if (!deferredPrompt) return

    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice

    if (outcome === 'accepted') {
      addToast('¡Barrio al Día instalado correctamente como App!', 'success')
    }
    setDeferredPrompt(null)
    setCanInstall(false)
  }

  const handleRequestNotifications = async () => {
    if (!('Notification' in window)) {
      addToast('Tu navegador no soporta notificaciones de escritorio.', 'info')
      return
    }

    try {
      const permission = await Notification.requestPermission()
      if (permission === 'granted') {
        setNotifEnabled(true)
        addToast('¡Notificaciones activadas! Recibirás avisos de cuadrillas.', 'success')
        new Notification('Barrio al Día • Notificaciones Activas', {
          body: 'Recibirás avisos en tiempo real cuando tu ticket sea atendido.',
          icon: '/favicon.svg'
        })
      } else {
        addToast('Permiso de notificaciones denegado.', 'info')
      }
    } catch {
      addToast('No se pudieron activar las notificaciones.', 'error')
    }
  }

  // Conectar eventos en vivo de SignalR a notificaciones de escritorio cuando el permiso esté activo
  useEffect(() => {
    if (!notifEnabled || typeof window === 'undefined' || !('Notification' in window)) return
    if (Notification.permission !== 'granted') return

    let connection = null
    let lastAlertAt = 0
    const sendDesktopNotif = (title, body, onClickAction) => {
      const now = Date.now()
      if (now - lastAlertAt < 3500) return
      lastAlertAt = now
      try {
        const notif = new Notification(title, { body, icon: '/favicon.svg' })
        if (typeof onClickAction === 'function') {
          notif.onclick = () => {
            try { window.focus() } catch { /* noop */ }
            notif.close()
            onClickAction()
          }
        }
      } catch {
        // Ignorar si el navegador bloquea en este contexto
      }
    }

    try {
      connection = new signalR.HubConnectionBuilder()
        .withUrl(getSignalRHubUrl())
        .withAutomaticReconnect([0, 2000, 5000])
        .build()

      connection.on('IncidentsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Incidentes',
          'Se registró o actualizó un reporte comunitario.',
          () => navigate('/incidents')
        )
      })

      connection.on('NotificationsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Alerta Cantonal',
          'Hay una nueva alerta municipal o emergencia activa.',
          () => navigate('/notifications')
        )
      })

      connection.on('NewsUpdated', () => {
        sendDesktopNotif(
          'Barrio al Día • Boletín Cantonal',
          'Se publicó un nuevo comunicado municipal.',
          () => navigate('/noticias')
        )
      })

      connection.on('ReceiveMessage', (msg) => {
        if (!msg) return
        const code = String(msg.ticketCode || 'GENERAL').toUpperCase()
        if (code === 'ADMIN-ONLY' && !isOfficialUser()) return
        const current = getCurrentOfficial()
        const myName = current?.fullName || current?.username
        if (myName && msg.senderName === myName) return
        const preview = msg.messageType === 'Text' ? msg.content : `[${msg.messageType}]`
        sendDesktopNotif(
          `Nuevo mensaje en ${code}`,
          `${msg.senderName || 'Usuario'}: ${preview}`,
          () => window.dispatchEvent(new CustomEvent('barrio:open-chat', { detail: { ticketCode: code } }))
        )
      })

      connection.start().catch(() => {})
    } catch {
      // Silencioso en modo offline
    }

    return () => {
      if (connection) {
        connection.stop().catch(() => {})
      }
    }
  }, [notifEnabled, navigate])

  return (
    <>
      {/* Banner de Modo Sin Conexión */}
      {!isOnline && (
        <aside className="network-banner network-offline" role="status" aria-live="polite">
          <div className="network-banner-content">
            <WifiOff size={16} className="network-icon" />
            <div className="network-text">
              <strong>Modo Sin Conexión Activado:</strong>
              <span> Podés seguir reportando y consultando; los datos se guardan localmente y se enviarán al volver la red.</span>
            </div>
          </div>
        </aside>
      )}

      {/* Banner de Reconexión Exitosa */}
      {showReconnected && isOnline && (
        <aside className="network-banner network-online" role="status" aria-live="polite">
          <div className="network-banner-content">
            <Wifi size={16} className="network-icon" />
            <div className="network-text">
              <strong>¡Conexión Restablecida!</strong>
              <span> Los datos locales han sido sincronizados con la API .NET 9.</span>
            </div>
          </div>
          <button
            type="button"
            className="btn-close-banner"
            onClick={() => setShowReconnected(false)}
            aria-label="Cerrar aviso"
          >
            <X size={14} />
          </button>
        </aside>
      )}

      {/* Prompt Flotante de Instalación PWA */}
      {canInstall && !dismissedInstall && (
        <aside className="pwa-install-pill" role="complementary" aria-label="Instalar aplicación">
          <div className="pwa-install-info">
            <Smartphone size={16} className="text-blue" />
            <div className="pwa-install-text">
              <strong>Instalar Barrio al Día</strong>
              <small>Uso rápido en celular o PC sin navegador</small>
            </div>
          </div>
          <div className="pwa-install-actions">
            <button
              type="button"
              className="btn-pwa-notify"
              onClick={handleRequestNotifications}
              title="Activar notificaciones web de cuadrillas"
            >
              <Bell size={13} />
            </button>
            <button
              type="button"
              className="btn-pwa-install"
              onClick={handleInstallClick}
              title="Instalar como aplicación nativa"
            >
              <Download size={13} /> Instalar
            </button>
            <button
              type="button"
              className="btn-pwa-dismiss"
              onClick={() => {
                setDismissedInstall(true)
                try { window.sessionStorage.setItem('barrio_pwa_dismissed', '1') } catch { /* noop */ }
              }}
              aria-label="Cerrar sugerencia de instalación"
            >
              <X size={14} />
            </button>
          </div>
        </aside>
      )}
    </>
  )
}
