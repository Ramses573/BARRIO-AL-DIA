import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiGet, apiPost, getApiBase } from './api'

const INCIDENTS_STORAGE_KEY = '@barrio_incidents_v4'

// Lista inicial en cero tras barrido completo de datos semilla
export const INITIAL_INCIDENTS = []


/**
 * Carga incidencias de AsyncStorage o API
 */
export const getIncidents = async (filters = {}) => {
  try {
    await AsyncStorage.removeItem('@barrio_incidents_cache')
  } catch {
    // Ignorar
  }

  // Intentar API
  try {
    const apiData = await apiGet('/incidents', filters)
    if (Array.isArray(apiData)) {
      await AsyncStorage.setItem(INCIDENTS_STORAGE_KEY, JSON.stringify(apiData))
      return apiData
    }
  } catch {
    // Modo offline
  }

  try {
    const raw = await AsyncStorage.getItem(INCIDENTS_STORAGE_KEY)
    let list = raw ? JSON.parse(raw) : INITIAL_INCIDENTS

    if (filters.status && filters.status !== 'todos') {
      list = list.filter(i => (i.status || '').toLowerCase() === filters.status.toLowerCase())
    }
    if (filters.category && filters.category !== 'todos') {
      list = list.filter(i => (i.category || '').toLowerCase() === filters.category.toLowerCase())
    }
    if (filters.search) {
      const q = filters.search.toLowerCase()
      list = list.filter(i =>
        (i.title && i.title.toLowerCase().includes(q)) ||
        (i.location && i.location.toLowerCase().includes(q)) ||
        (i.ticketCode && i.ticketCode.toLowerCase().includes(q))
      )
    }

    return list
  } catch {
    return INITIAL_INCIDENTS
  }
}

/**
 * Búsqueda de incidencia por código de ticket exacto
 */
export const getAllTrackableTickets = async () => {
  const all = await getIncidents()
  const map = new Map()
  all.forEach(i => map.set((i.ticketCode || String(i.id)).toUpperCase(), i))
  return Array.from(map.values())
}

export const getMyChatTickets = async (currentUser) => {
  try {
    const apiData = await apiGet('/incidents/my-tickets')
    if (Array.isArray(apiData)) {
      return apiData
    }
  } catch {
    // Modo offline
  }

  const all = await getAllTrackableTickets()
  if (currentUser?.userType === 'Official') return all
  if (!currentUser) return []
  const uName = (currentUser.username || '').trim().toLowerCase()
  const fName = (currentUser.fullName || '').trim().toLowerCase()
  return all.filter(i =>
    (i.reporterUsername && i.reporterUsername.trim().toLowerCase() === uName) ||
    (!i.reporterUsername && i.reporterName && fName && i.reporterName.trim().toLowerCase() === fName)
  )
}

export const getIncidentByTicket = async (ticketCode, currentUser = null) => {
  if (!ticketCode) return null
  const cleaned = ticketCode.trim().toUpperCase()

  // Buscar en API (el backend valida propiedad para vecinos)
  try {
    const fromApi = await apiGet(`/incidents/ticket/${encodeURIComponent(cleaned)}`)
    if (fromApi && fromApi.ticketCode) return fromApi
  } catch {
    // Modo offline o acceso denegado
  }

  // Buscar solo dentro de los tickets permitidos para el usuario
  const allowed = await getMyChatTickets(currentUser)
  return allowed.find(i =>
    (i.ticketCode && i.ticketCode.toUpperCase() === cleaned) ||
    String(i.id) === cleaned
  ) || null
}

export const uploadIncidentPhotoBase64 = async (base64, fileName = 'evidencia.jpg') => {
  if (!base64) return null
  try {
    const data = await apiPost('/incidents/upload-photo-base64', { base64, fileName }, 25000)
    return data?.photoUrl || null
  } catch {
    return null
  }
}

export const uploadIncidentPhoto = async (uri) => {
  if (!uri) return null
  try {
    const base = await getApiBase()
    const token = await AsyncStorage.getItem('@barrio_auth_token')
    const formData = new FormData()
    let fileName = uri.split('?')[0].split('/').pop() || `evidencia_${Date.now()}.jpg`
    if (!/\.(jpe?g|png|webp|heic|heif)$/i.test(fileName)) {
      fileName = `${fileName}.jpg`
    }
    const ext = fileName.split('.').pop()?.toLowerCase() || 'jpg'
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
    formData.append('file', { uri, name: fileName, type: mime })

    const headers = {}
    if (token && !token.startsWith('vecino-token-') && !token.startsWith('official-token-')) {
      headers.Authorization = `Bearer ${token}`
    }

    const res = await fetch(`${base}/incidents/upload-photo`, {
      method: 'POST',
      headers,
      body: formData
    })
    if (res.ok) {
      const data = await res.json()
      return data.photoUrl || null
    }
  } catch {
    // Fallback offline
  }
  return null
}

export const uploadIncidentVideo = async (uri) => {
  if (!uri) return null
  try {
    const base = await getApiBase()
    const token = await AsyncStorage.getItem('@barrio_auth_token')
    const formData = new FormData()
    const fileName = uri.split('/').pop() || `evidencia_${Date.now()}.mp4`
    const ext = fileName.split('.').pop()?.toLowerCase() || 'mp4'
    const mime = ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : 'video/mp4'
    formData.append('file', { uri, name: fileName, type: mime })

    const headers = {}
    if (token && !token.startsWith('vecino-token-') && !token.startsWith('official-token-')) {
      headers.Authorization = `Bearer ${token}`
    }

    const res = await fetch(`${base}/incidents/upload-video`, {
      method: 'POST',
      headers,
      body: formData
    })
    if (res.ok) {
      const data = await res.json()
      return data.videoUrl || null
    }
  } catch {
    // Fallback offline
  }
  return null
}

/**
 * Registro de nueva incidencia ciudadana
 */
export const addIncident = async (newIncident) => {
  const all = await getIncidents()

  const loc = (newIncident.location || '').toLowerCase()
  const prefix = loc.includes('turrialba') ? 'TURR' :
                 (loc.includes('tarrazu') || loc.includes('tarrazú')) ? 'TARZ' : 'CART'
  const randNum = Math.floor(1000 + Math.random() * 9000)
  const ticketCode = newIncident.ticketCode || `TKT-${prefix}-${randNum}`

  const createdItem = {
    id: all.length ? Math.max(...all.map(i => i.id || 0)) + 1 : 1,
    ticketCode,
    date: new Date().toISOString().split('T')[0],
    status: 'Pendiente',
    priority: newIncident.urgency || 'Media',
    urgency: newIncident.urgency || 'Media',
    reporterName: newIncident.isAnonymous ? null : (newIncident.reporterName || 'Ramsés Solano Calvo'),
    timeline: [
      {
        stage: 'Recibido',
        date: new Date().toISOString().replace('T', ' ').substring(0, 16),
        note: 'Reporte ingresado formalmente desde la App Móvil'
      }
    ],
    ...newIncident
  }

  const updated = [createdItem, ...all]
  await AsyncStorage.setItem(INCIDENTS_STORAGE_KEY, JSON.stringify(updated))

  // Intentar sincronizar en segundo plano con el backend .NET 9
  try {
    await apiPost('/incidents', {
      title: createdItem.title,
      category: createdItem.category,
      location: createdItem.location,
      lat: createdItem.lat,
      lng: createdItem.lng,
      description: createdItem.description,
      priority: createdItem.priority,
      isAnonymous: createdItem.isAnonymous,
      gpsAccuracy: createdItem.gpsAccuracy,
      reporterName: createdItem.isAnonymous ? null : createdItem.reporterName,
      ticketCode: createdItem.ticketCode,
      photo: typeof createdItem.photo === 'string' && !createdItem.photo.startsWith('file://') ? createdItem.photo : null,
      photos: Array.isArray(createdItem.photos)
        ? createdItem.photos.filter(p => p?.preview && !String(p.preview).startsWith('file://'))
        : [],
      video: createdItem.video ? (typeof createdItem.video === 'string' ? createdItem.video : (createdItem.video.uri || createdItem.video.name)) : null
    })
  } catch {
    // Se sincronizará en la próxima reconexión
  }

  return createdItem
}
