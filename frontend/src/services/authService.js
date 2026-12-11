/**
 * Servicio de Autenticación Institucional para Funcionarios Municipales
 * Integrado con .NET 9 Web API (JWT) y fallback offline
 */

const API_BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL)
  ? import.meta.env.VITE_API_URL
  : (typeof window !== 'undefined' && (window.location?.protocol === 'https:' || window.location?.port === '3000') ? '/api' : 'http://localhost:5000/api')

const TOKEN_KEY = 'barrio_auth_token'
const OFFICIAL_KEY = 'barrio_active_official'

const getSessionStore = () => {
  if (typeof window === 'undefined') return null
  if (window.sessionStorage) {
    if (window.localStorage) {
      window.localStorage.removeItem(TOKEN_KEY)
      window.localStorage.removeItem(OFFICIAL_KEY)
    }
    return window.sessionStorage
  }
  return window.localStorage || null
}

export const login = async (username, password) => {
  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    })

    if (res.ok) {
      const data = await res.json()
      const store = getSessionStore()
      if (store) {
        store.setItem(TOKEN_KEY, data.token)
        store.setItem(OFFICIAL_KEY, JSON.stringify(data.official))
      }
      return { success: true, official: data.official, token: data.token }
    }

    const err = await res.json().catch(() => ({}))
    return {
      success: false,
      requiresVerification: !!err.requiresVerification,
      email: err.email || '',
      message: err.message || 'Credenciales inválidas.'
    }
  } catch {
    return { success: false, message: 'No se pudo conectar con el servidor de autenticación.' }
  }
}

export const register = async (officialData) => {
  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(officialData)
    })

    if (res.ok) {
      const data = await res.json()
      return {
        success: true,
        requiresVerification: !!data.requiresVerification,
        email: data.email,
        username: data.username,
        emailSent: data.emailSent,
        message: data.message
      }
    }

    const err = await res.json().catch(() => ({}))
    return { success: false, message: err.message || 'Error al registrar usuario.' }
  } catch {
    return { success: false, message: 'No se pudo conectar con el servidor de registro.' }
  }
}

export const verifyEmail = async (email, code) => {
  try {
    const res = await fetch(`${API_BASE}/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code })
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      return { success: true, ...data }
    }
    return { success: false, message: data.message || 'Código inválido o expirado.' }
  } catch {
    return { success: false, message: 'No se pudo conectar con el servidor.' }
  }
}

export const changePassword = async (currentPassword, newPassword) => {
  try {
    const res = await fetch(`${API_BASE}/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify({ currentPassword, newPassword })
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.official) {
      const store = getSessionStore()
      if (store) {
        store.setItem(OFFICIAL_KEY, JSON.stringify(data.official))
      }
      return { success: true, official: data.official, message: data.message }
    }
    return { success: false, message: data.message || 'No se pudo cambiar la contraseña.' }
  } catch {
    return { success: false, message: 'No se pudo conectar con el servidor.' }
  }
}

export const mustChangePassword = () => {
  return !!getCurrentOfficial()?.mustChangePassword
}

export const forgotPassword = async (email) => {
  try {
    const res = await fetch(`${API_BASE}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      return { success: true, ...data }
    }
    return { success: false, message: data.message || 'No se pudo enviar el código de recuperación.' }
  } catch {
    return { success: false, message: 'No se pudo conectar con el servidor.' }
  }
}

export const resetPassword = async (email, code, newPassword) => {
  try {
    const res = await fetch(`${API_BASE}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code, newPassword })
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      return { success: true, ...data }
    }
    return { success: false, message: data.message || 'Código inválido o expirado.' }
  } catch {
    return { success: false, message: 'No se pudo conectar con el servidor.' }
  }
}

export const getApiOrigin = () => {
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '')
  }
  if (typeof window !== 'undefined' && (window.location?.protocol === 'https:' || window.location?.port === '3000')) {
    return ''
  }
  if (typeof window !== 'undefined' && window.location && window.location.hostname && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return `http://${window.location.hostname}:5000`
  }
  return 'http://localhost:5000'
}

export const resolveAvatarUrl = (avatarUrl) => {
  if (!avatarUrl || typeof avatarUrl !== 'string') return ''
  if (avatarUrl.startsWith('http://') || avatarUrl.startsWith('https://') || avatarUrl.startsWith('data:') || avatarUrl.startsWith('blob:')) {
    return avatarUrl
  }
  if (avatarUrl.startsWith('/')) {
    return `${getApiOrigin()}${avatarUrl}`
  }
  return avatarUrl
}

export const uploadAvatar = async (file) => {
  if (!file) return null
  try {
    const formData = new FormData()
    formData.append('file', file)
    const res = await fetch(`${getApiOrigin()}/api/auth/upload-avatar`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData
    })
    if (res.ok) {
      return await res.json()
    }
  } catch {
    // Fallback offline
  }
  return null
}

export const updateOfficialProfile = async (profileData) => {
  try {
    const res = await fetch(`${API_BASE}/auth/profile`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders()
      },
      body: JSON.stringify(profileData)
    })

    if (res.ok) {
      const data = await res.json()
      const store = getSessionStore()
      if (store) {
        store.setItem(OFFICIAL_KEY, JSON.stringify(data))
      }
      return { success: true, official: data }
    }

    if (res.status >= 400 && res.status < 500) {
      const err = await res.json().catch(() => ({}))
      return { success: false, message: err.message || 'No se pudo actualizar el perfil.' }
    }
  } catch {
    // Fallback offline
  }

  // Fallback offline / local
  const current = getCurrentOfficial()
  const updated = {
    ...current,
    ...profileData,
    fullName: profileData.fullName || current.fullName,
    role: profileData.role || current.role,
    entity: profileData.entity || current.entity,
    email: profileData.email || current.email,
    badgeNumber: profileData.badgeNumber || current.badgeNumber
  }

  const store = getSessionStore()
  if (store) {
    store.setItem(OFFICIAL_KEY, JSON.stringify(updated))
  }

  return { success: true, official: updated }
}

export const logout = () => {
  const store = getSessionStore()
  if (store) {
    store.removeItem(TOKEN_KEY)
    store.removeItem(OFFICIAL_KEY)
  }
  try {
    sessionStorage.removeItem('barrio_intro_seen')
    window.dispatchEvent(new CustomEvent('barrio:replay-intro'))
  } catch {
    // ignore
  }
}

export const getCurrentOfficial = () => {
  const store = getSessionStore()
  if (store) {
    const stored = store.getItem(OFFICIAL_KEY)
    if (stored) {
      try {
        return JSON.parse(stored)
      } catch {
        return null
      }
    }
  }
  return null
}

export const getToken = () => {
  const store = getSessionStore()
  if (store) {
    return store.getItem(TOKEN_KEY)
  }
  return null
}

export const getAuthHeaders = () => {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export const isAuthenticated = () => {
  return !!getToken()
}

export const isOfficialUser = () => {
  if (!isAuthenticated()) return false
  const u = getCurrentOfficial()
  return u?.userType === 'Official'
}
