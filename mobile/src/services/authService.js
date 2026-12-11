import AsyncStorage from '@react-native-async-storage/async-storage'
import { DeviceEventEmitter } from 'react-native'
import { apiPost, getApiBase } from './api'

const TOKEN_KEY = '@barrio_auth_token'
const USER_KEY = '@barrio_active_user'
const CITIZENS_KEY = '@barrio_community_citizens'
const PENDING_VERIFY_KEY = '@barrio_pending_verification'

export const getPendingVerificationEmail = async () => {
  try {
    return await AsyncStorage.getItem(PENDING_VERIFY_KEY)
  } catch {
    return null
  }
}

export const clearPendingVerificationEmail = async () => {
  try {
    await AsyncStorage.removeItem(PENDING_VERIFY_KEY)
  } catch { /* ignore */ }
}

export const resolveAvatarUrl = async (avatarUrl) => {
  if (!avatarUrl || typeof avatarUrl !== 'string') return ''
  if (
    avatarUrl.startsWith('http://') ||
    avatarUrl.startsWith('https://') ||
    avatarUrl.startsWith('file://') ||
    avatarUrl.startsWith('data:')
  ) {
    return avatarUrl
  }
  if (avatarUrl.startsWith('/')) {
    const base = await getApiBase()
    return `${base.replace(/\/api\/?$/, '')}${avatarUrl}`
  }
  return avatarUrl
}

export const uploadAvatar = async (imageUri) => {
  if (!imageUri) return null
  try {
    const base = await getApiBase()
    const formData = new FormData()
    formData.append('file', {
      uri: imageUri,
      name: `avatar_${Date.now()}.jpg`,
      type: 'image/jpeg'
    })

    const headers = {}
    try {
      const token = await AsyncStorage.getItem(TOKEN_KEY)
      if (token && !token.startsWith('vecino-token-') && !token.startsWith('official-token-')) {
        headers.Authorization = `Bearer ${token}`
      }
    } catch {
      // Ignorar
    }

    const res = await fetch(`${base}/auth/upload-avatar`, {
      method: 'POST',
      headers,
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

export const getRegisteredCitizens = async () => {
  return []
}

export const login = async (identifier, password) => {
  const idClean = (identifier || '').trim().toLowerCase()
  const passClean = (password || '').trim()

  if (!idClean) return { success: false, error: 'Ingresa tu usuario o correo.' }
  if (!passClean) return { success: false, error: 'Ingresa tu contraseña.' }

  try {
    const base = await getApiBase()
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: idClean, password: passClean })
    })
    const res = await response.json().catch(() => ({}))

    if (response.ok && res && res.token) {
      const userObj = res.official || res.user
      await AsyncStorage.setItem(TOKEN_KEY, res.token)
      if (userObj) {
        await AsyncStorage.setItem(USER_KEY, JSON.stringify(userObj))
      }
      await clearPendingVerificationEmail()
      DeviceEventEmitter.emit('barrio:verified')
      return { success: true, user: userObj }
    }

    if (response.status === 403 && res?.requiresVerification) {
      const pendingEmail = res.email || idClean
      await AsyncStorage.setItem(PENDING_VERIFY_KEY, pendingEmail).catch(() => {})
      DeviceEventEmitter.emit('barrio:pending-verification', pendingEmail)
      return {
        success: false,
        requiresVerification: true,
        email: pendingEmail,
        error: res.message || 'Debes verificar tu correo electrónico antes de ingresar.'
      }
    }

    return { success: false, error: res?.message || 'Credenciales incorrectas.' }
  } catch {
    return { success: false, error: 'No se pudo conectar con el servidor.' }
  }
}

export const registerCitizen = async ({ fullName, username, email, phone, canton, barrio }) => {
  if (!fullName || !fullName.trim()) return { success: false, error: 'El nombre completo es obligatorio.' }
  if (!email || !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email.trim())) {
    return { success: false, error: 'Ingresa un correo electrónico con dominio válido (ej. usuario@gmail.com).' }
  }
  if (!canton || !canton.trim()) return { success: false, error: 'Selecciona tu cantón.' }

  const cleanUser = (username || fullName.toLowerCase().replace(/\s+/g, '.')).trim()

  try {
    const base = await getApiBase()
    const response = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: cleanUser,
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        phoneNumber: (phone || '').trim(),
        canton: canton.trim(),
        neighborhood: (barrio || '').trim(),
        role: 'Vecino Comunitario',
        entity: 'Comunidad Barrio al Día',
        userType: 'Citizen'
      })
    })
    const res = await response.json().catch(() => ({}))

    if (response.ok && res?.requiresVerification) {
      const pendingEmail = res.email || email.trim().toLowerCase()
      await AsyncStorage.setItem(PENDING_VERIFY_KEY, pendingEmail).catch(() => {})
      DeviceEventEmitter.emit('barrio:pending-verification', pendingEmail)
      return {
        success: true,
        requiresVerification: true,
        email: pendingEmail,
        username: res.username,
        message: res.message
      }
    }

    return { success: false, error: res?.message || 'No se pudo completar el registro en el servidor.' }
  } catch {
    return { success: false, error: 'No se pudo conectar con el servidor para registrar la cuenta.' }
  }
}

export const verifyEmail = async (email, code) => {
  try {
    const base = await getApiBase()
    const response = await fetch(`${base}/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), code: code.trim() })
    })
    const res = await response.json().catch(() => ({}))
    if (response.ok) {
      await clearPendingVerificationEmail()
      DeviceEventEmitter.emit('barrio:verified')
      return { success: true, ...res }
    }
    return { success: false, error: res?.message || 'Código inválido o expirado.' }
  } catch {
    return { success: false, error: 'No se pudo conectar con el servidor.' }
  }
}

export const changePassword = async (currentPassword, newPassword) => {
  try {
    const base = await getApiBase()
    const token = await AsyncStorage.getItem(TOKEN_KEY)
    const response = await fetch(`${base}/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ currentPassword, newPassword })
    })
    const res = await response.json().catch(() => ({}))
    if (response.ok && res?.official) {
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(res.official))
      return { success: true, user: res.official, message: res.message }
    }
    return { success: false, error: res?.message || 'No se pudo cambiar la contraseña.' }
  } catch {
    return { success: false, error: 'No se pudo conectar con el servidor.' }
  }
}

export const forgotPassword = async (email) => {
  try {
    const base = await getApiBase()
    const response = await fetch(`${base}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim() })
    })
    const res = await response.json().catch(() => ({}))
    if (response.ok) {
      await clearPendingVerificationEmail()
      DeviceEventEmitter.emit('barrio:verified')
      return { success: true, ...res }
    }
    return { success: false, error: res?.message || 'No se pudo enviar el código de recuperación.' }
  } catch {
    return { success: false, error: 'No se pudo conectar con el servidor.' }
  }
}

export const resetPassword = async (email, code, newPassword) => {
  try {
    const base = await getApiBase()
    const response = await fetch(`${base}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), code: code.trim(), newPassword })
    })
    const res = await response.json().catch(() => ({}))
    if (response.ok) {
      await clearPendingVerificationEmail()
      DeviceEventEmitter.emit('barrio:verified')
      return { success: true, ...res }
    }
    return { success: false, error: res?.message || 'El código es incorrecto o ha expirado.' }
  } catch {
    return { success: false, error: 'No se pudo conectar con el servidor.' }
  }
}

export const logout = async () => {
  try {
    await AsyncStorage.removeItem(TOKEN_KEY)
    await AsyncStorage.removeItem(USER_KEY)
    DeviceEventEmitter.emit('barrio:replay-intro')
  } catch {
    // Ignorar
  }
}

export const getCurrentUser = async () => {
  try {
    const stored = await AsyncStorage.getItem(USER_KEY)
    return stored ? JSON.parse(stored) : null
  } catch {
    return null
  }
}

export const updateUserProfile = async (profileData) => {
  const current = await getCurrentUser()
  const merged = {
    ...(current || {}),
    ...profileData
  }

  try {
    const base = await getApiBase()
    const payload = {
      id: merged.id,
      username: merged.username,
      fullName: merged.fullName,
      role: merged.role,
      entity: merged.entity,
      email: merged.email,
      badgeNumber: merged.badgeNumber,
      avatarUrl: merged.avatarUrl || '',
      phoneNumber: merged.phoneNumber || merged.phone || '',
      canton: merged.canton || 'Cartago',
      district: merged.district || '',
      neighborhood: merged.neighborhood || merged.barrio || '',
      bio: merged.bio || '',
      workSchedule: merged.workSchedule || '',
      emergencyContact: merged.emergencyContact || '',
      userType: merged.userType || 'Citizen'
    }

    const headers = { 'Content-Type': 'application/json' }
    try {
      const token = await AsyncStorage.getItem(TOKEN_KEY)
      if (token && !token.startsWith('vecino-token-') && !token.startsWith('official-token-')) {
        headers.Authorization = `Bearer ${token}`
      }
    } catch {
      // Ignorar
    }

    const res = await fetch(`${base}/auth/profile`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload)
    })

    if (res.ok) {
      const apiUser = await res.json()
      const finalUser = {
        ...merged,
        ...apiUser,
        phone: apiUser.phoneNumber || merged.phone,
        barrio: apiUser.neighborhood || merged.barrio
      }
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(finalUser))
      await syncCitizenList(finalUser)
      if (apiUser.requiresEmailVerification && apiUser.email) {
        await setPendingVerificationEmail(apiUser.email)
      }
      return { success: true, user: finalUser }
    }

    if (res.status >= 400 && res.status < 500) {
      const err = await res.json().catch(() => ({}))
      return { success: false, error: err.message || 'No se pudo actualizar el perfil.' }
    }
  } catch {
    // Fallback offline
  }

  try {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(merged))
    return { success: true, user: merged }
  } catch {
    return { success: false, error: 'No se pudo actualizar el perfil.' }
  }
}

export const getCurrentOfficial = getCurrentUser

export const isAuthenticated = async () => {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY)
    return !!token
  } catch {
    return false
  }
}
