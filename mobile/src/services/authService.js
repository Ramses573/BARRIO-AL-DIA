import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiPost, getApiBase } from './api'

const TOKEN_KEY = '@barrio_auth_token'
const USER_KEY = '@barrio_active_user'
const CITIZENS_KEY = '@barrio_community_citizens'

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
    const res = await apiPost('/auth/login', { username: idClean, password: passClean })
    const userObj = res?.official || res?.user
    if (res && res.token && userObj) {
      await AsyncStorage.setItem(TOKEN_KEY, res.token)
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(userObj))
      return { success: true, user: userObj }
    }
    return { success: false, error: 'Credenciales incorrectas.' }
  } catch {
    return { success: false, error: 'No se pudo conectar con el servidor.' }
  }
}

export const registerCitizen = async ({ fullName, username, email, phone, canton, barrio, password }) => {
  if (!fullName || !fullName.trim()) return { success: false, error: 'El nombre completo es obligatorio.' }
  if (!email || !email.trim() || !email.includes('@')) return { success: false, error: 'Ingresa un correo electrónico válido.' }
  if (!canton || !canton.trim()) return { success: false, error: 'Selecciona tu cantón.' }
  if (!password || !password.trim()) return { success: false, error: 'La contraseña es requerida.' }

  const cleanUser = (username || fullName.toLowerCase().replace(/\s+/g, '.')).trim()
  const cleanPass = password.trim()

  try {
    const res = await apiPost('/auth/register', {
      username: cleanUser,
      password: cleanPass,
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      phoneNumber: (phone || '').trim(),
      canton: canton.trim(),
      neighborhood: (barrio || '').trim(),
      role: 'Vecino Comunitario',
      entity: 'Comunidad Barrio al Día',
      userType: 'Citizen'
    })

    const userObj = res?.official || res?.user
    if (res && res.token && userObj) {
      await AsyncStorage.setItem(TOKEN_KEY, res.token)
      await AsyncStorage.setItem(USER_KEY, JSON.stringify(userObj))
      return { success: true, user: userObj }
    }
    return { success: false, error: 'No se pudo completar el registro en el servidor.' }
  } catch {
    return { success: false, error: 'No se pudo conectar con el servidor para registrar la cuenta.' }
  }
}

export const logout = async () => {
  try {
    await AsyncStorage.removeItem(TOKEN_KEY)
    await AsyncStorage.removeItem(USER_KEY)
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
      userType: merged.userType || (merged.badgeNumber ? 'Official' : 'Citizen')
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
      return { success: true, user: finalUser }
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
