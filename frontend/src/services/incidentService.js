/**
 * Servicio de datos de Incidentes conectado con .NET 9 Web API y SQL Server
 * con fallback inteligente a localStorage para resiliencia offline.
 */

import { getAuthHeaders, getCurrentOfficial, isOfficialUser } from './authService'

const API_BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL)
  ? import.meta.env.VITE_API_URL
  : (typeof window !== 'undefined' && (window.location?.protocol === 'https:' || window.location?.port === '3000') ? '/api' : 'http://localhost:5000/api')

const STORAGE_KEY = 'barrio_al_dia_incidents_v3'

// Lista inicial en cero para permitir pruebas limpias de flujo extremo a extremo
const initialIncidents = []

const loadInitial = () => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      // Limpiar versiones anteriores con datos quemados
      window.localStorage.removeItem('barrio_al_dia_incidents')
      window.localStorage.removeItem('barrio_al_dia_incidents_v2')
      window.localStorage.removeItem('barrio_incident_votes')
      window.localStorage.removeItem('barrio_user_voted_ids')

      const stored = window.localStorage.getItem(STORAGE_KEY)
      if (stored) {
        return JSON.parse(stored)
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialIncidents))
    } catch {
      // Fallback
    }
  }
  return [...initialIncidents]
}

let memoryIncidents = loadInitial()

const saveIncidents = (items) => {
  memoryIncidents = items
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Fallback
    }
  }
}

/**
 * Consulta sincrónica con caché local
 */
export const getIncidents = () => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY)
      if (stored) {
        memoryIncidents = JSON.parse(stored)
      }
    } catch {
      // Fallback
    }
  }
  return [...memoryIncidents]
}

export const CANTON_SEED_TICKETS = []

export const getAllTrackableTickets = () => {
  const local = getIncidents()
  const map = new Map()
  local.forEach(t => map.set((t.ticketCode || String(t.id)).toUpperCase(), t))
  return Array.from(map.values())
}

export const fetchMyChatTickets = async () => {
  try {
    const res = await fetch(`${API_BASE}/incidents/my-tickets`, {
      headers: { ...getAuthHeaders() }
    })
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data)) return data
    }
  } catch {
    // Fallback offline
  }

  const all = getAllTrackableTickets()
  if (isOfficialUser()) return all
  const user = getCurrentOfficial()
  if (!user) return []
  const uName = (user.username || '').trim().toLowerCase()
  const fName = (user.fullName || '').trim().toLowerCase()
  return all.filter(t =>
    (t.reporterUsername && t.reporterUsername.trim().toLowerCase() === uName) ||
    (!t.reporterUsername && t.reporterName && fName && t.reporterName.trim().toLowerCase() === fName)
  )
}

export const getIncidentById = (id) => {
  return getAllTrackableTickets().find(item => item.id === Number(id))
}

export const resolveIncidentPhotoUrl = (url) => {
  if (!url || typeof url !== 'string') return null
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('blob:')) {
    return url
  }
  const clean = url.startsWith('/') ? url : `/${url}`
  const apiOrigin = API_BASE.replace(/\/api\/?$/, '')
  return apiOrigin ? `${apiOrigin}${clean}` : clean
}

export const uploadIncidentPhoto = async (file) => {
  if (!file) return null
  try {
    const formData = new FormData()
    formData.append('file', file, file.name || 'evidencia.jpg')
    const res = await fetch(`${API_BASE}/incidents/upload-photo`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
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

export const uploadIncidentVideo = async (file) => {
  if (!file) return null
  try {
    const formData = new FormData()
    formData.append('file', file, file.name || 'evidencia.mp4')
    const res = await fetch(`${API_BASE}/incidents/upload-video`, {
      method: 'POST',
      headers: { ...getAuthHeaders() },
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

export const voteIncidentOnApi = async (id, increment = true) => {
  try {
    const res = await fetch(`${API_BASE}/incidents/${id}/vote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify({ increment })
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      return { success: true, votes: data.votes, message: data.message }
    }
    return { success: false, message: data.message || 'No se pudo registrar el respaldo.' }
  } catch {
    return { success: false, offline: true }
  }
}

export const getIncidentByTicketCode = (code) => {
  if (!code) return null
  const cleaned = code.trim().toUpperCase()
  return getAllTrackableTickets().find(item =>
    (item.ticketCode && item.ticketCode.toUpperCase() === cleaned) ||
    String(item.id) === cleaned
  ) || null
}

/**
 * Consulta asincrónica directa a la API de .NET 9 (con sincronización a caché)
 */
export const fetchIncidentsFromApi = async (filters = {}) => {
  try {
    const query = new URLSearchParams()
    if (filters.search) query.append('search', filters.search)
    if (filters.category) query.append('category', filters.category)
    if (filters.status) query.append('status', filters.status)
    if (filters.canton) query.append('canton', filters.canton)
    if (filters.sortBy) query.append('sortBy', filters.sortBy)

    const url = `${API_BASE}/incidents${query.toString() ? '?' + query.toString() : ''}`
    const res = await fetch(url)
    if (res.ok) {
      const data = await res.json()
      saveIncidents(data)
      return data
    }
  } catch {
    // Servidor .NET apagado: retorno transparente de caché
  }
  return getIncidents()
}

export const fetchIncidentByIdFromApi = async (id) => {
  try {
    const res = await fetch(`${API_BASE}/incidents/${id}`)
    if (res.ok) {
      return await res.json()
    }
  } catch {
    // Fallback
  }
  return getIncidentById(id)
}

/**
 * Registro de nuevo reporte (guarda en local y sincroniza en backend)
 */
export const addIncident = (newIncident) => {
  const current = getIncidents()
  const defaultLat = 9.8644 + (Math.random() - 0.5) * 0.02
  const defaultLng = -83.9194 + (Math.random() - 0.5) * 0.02

  const loc = (newIncident.location || '').toLowerCase()
  const latNum = Number(newIncident.lat) || 0
  const lngNum = Number(newIncident.lng) || 0

  let cantonPrefix = 'CART'
  if (loc.includes('turrialba') || (lngNum > -83.85 && latNum > 9.8)) {
    cantonPrefix = 'TURR'
  } else if (loc.includes('tarrazu') || loc.includes('tarrazú') || (latNum < 9.75 && lngNum < -83.95)) {
    cantonPrefix = 'TARZ'
  }
  const randomSuffix = Math.floor(1000 + Math.random() * 9000)
  const ticketCode = newIncident.ticketCode || `TKT-${cantonPrefix}-${randomSuffix}`

  const item = {
    id: current.length ? Math.max(...current.map(i => i.id)) + 1 : 1,
    ticketCode,
    date: newIncident.date || new Date().toISOString().split('T')[0],
    lat: newIncident.lat ? Number(newIncident.lat) : defaultLat,
    lng: newIncident.lng ? Number(newIncident.lng) : defaultLng,
    status: newIncident.status || 'Pendiente',
    priority: newIncident.priority || 'Media',
    reporterName: newIncident.isAnonymous ? null : (newIncident.reporterName || 'Ramsés Solano Calvo'),
    ...newIncident
  }
  const updated = [item, ...current]
  saveIncidents(updated)

  // Enviar a la API .NET en segundo plano
  try {
    fetch(`${API_BASE}/incidents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        title: item.title,
        category: item.category,
        location: item.location,
        lat: item.lat,
        lng: item.lng,
        description: item.description,
        priority: item.priority,
        isAnonymous: item.isAnonymous,
        gpsAccuracy: item.gpsAccuracy,
        reporterName: item.isAnonymous ? null : item.reporterName,
        ticketCode: item.ticketCode,
        video: item.video ? (typeof item.video === 'string' ? item.video : (item.video.preview || item.video.name)) : null,
        photo: item.photo,
        photos: item.photos
      })
    }).catch(() => {})
  } catch {
    // Ignorar si no hay red
  }

  return item
}

/**
 * Actualización de estado y bitácora técnica
 */
export const updateIncidentStatus = (id, newStatus, institutionalNote = '') => {
  const current = getIncidents()
  const numericId = Number(id)
  let updatedItem = null

  const updated = current.map(item => {
    if (item.id === numericId) {
      if (item.status === 'Resuelto' && newStatus !== 'Resuelto') {
        updatedItem = item
        return item
      }
      const history = item.statusHistory || []
      const newHistoryEntry = {
        status: newStatus,
        date: new Date().toISOString(),
        note: institutionalNote
      }
      updatedItem = {
        ...item,
        status: newStatus,
        institutionalNote: institutionalNote || item.institutionalNote || '',
        statusHistory: [...history, newHistoryEntry],
        lastUpdated: new Date().toISOString()
      }
      return updatedItem
    }
    return item
  })

  saveIncidents(updated)

  // Sincronizar con API .NET en segundo plano
  try {
    fetch(`${API_BASE}/incidents/${numericId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify({
        status: newStatus,
        institutionalNote: institutionalNote
      })
    }).catch(() => {})
  } catch {
    // Ignorar si offline
  }

  return updatedItem
}

/**
 * Respaldo Comunitario (+1 / -1)
 */
export const voteIncidentApi = async (id, increment = true) => {
  try {
    const res = await fetch(`${API_BASE}/incidents/${id}/vote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ increment })
    })
    if (res.ok) {
      return await res.json()
    }
  } catch {
    // Fallback
  }
  return null
}

/**
 * Agregar observación vecinal
 */
export const addCommentApi = async (id, commentData) => {
  try {
    const res = await fetch(`${API_BASE}/incidents/${id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(commentData)
    })
    if (res.ok) {
      return await res.json()
    }
  } catch {
    // Fallback
  }
  return null
}

export const wipeIncidents = async () => {
  saveIncidents([])
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(STORAGE_KEY)
      window.localStorage.removeItem('barrio_incident_votes')
      window.localStorage.removeItem('barrio_user_voted_ids')
      window.localStorage.removeItem('barrio_al_dia_notifications_v3')
      window.localStorage.removeItem('barrio_al_dia_notifications')
    } catch {
      // Fallback
    }
  }
  try {
    const res = await fetch(`${API_BASE}/incidents/wipe`, {
      method: 'POST',
      headers: getAuthHeaders()
    })
    if (res.ok) {
      return await res.json()
    }
  } catch {
    // Modo offline
  }
  return { success: true, message: 'Incidentes locales limpiados exitosamente.' }
}

export const getCategories = () => {
  return [
    { id: 'accidente', name: 'Accidente', color: '#e53e3e' },
    { id: 'inundacion', name: 'Inundación', color: '#3182ce' },
    { id: 'incendio', name: 'Incendio', color: '#dd6b20' },
    { id: 'poste', name: 'Poste sin luz', color: '#805ad5' },
    { id: 'calles', name: 'Calles dañadas', color: '#d97706' },
    { id: 'inseguridad', name: 'Inseguridad', color: '#4f46e5' }
  ]
}
