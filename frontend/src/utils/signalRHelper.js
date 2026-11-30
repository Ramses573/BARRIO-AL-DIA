import * as signalR from '@microsoft/signalr'

/**
 * Resuelve la URL del Hub de SignalR respetando entornos Vite, HTTPS y red local.
 */
export const getSignalRHubUrl = () => {
  const envApi = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL
  if (envApi) {
    return `${envApi.replace(/\/api\/?$/, '')}/chatHub`
  }
  if (typeof window !== 'undefined' && (window.location?.protocol === 'https:' || window.location?.port === '3000')) {
    return '/chatHub'
  }
  if (
    typeof window !== 'undefined' &&
    window.location?.hostname &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return `http://${window.location.hostname}:5000/chatHub`
  }
  return 'http://localhost:5000/chatHub'
}

/**
 * Se suscribe a un evento del Hub de SignalR y retorna la función de limpieza.
 */
export const subscribeToHubEvent = (eventName, handler) => {
  let connection = null
  try {
    connection = new signalR.HubConnectionBuilder()
      .withUrl(getSignalRHubUrl())
      .withAutomaticReconnect([0, 1000, 2000, 5000])
      .build()

    connection.on(eventName, handler)
    connection.start().catch(() => {})
  } catch {
    // Silencioso en modo offline
  }

  return () => {
    if (connection) {
      connection.stop().catch(() => {})
    }
  }
}
