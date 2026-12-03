import AsyncStorage from '@react-native-async-storage/async-storage'
import { getApiBase } from './api'

const TOKEN_KEY = '@barrio_auth_token'
const THOR_HISTORY_PREFIX = '@barrio_thor_history_'

export const getThorHistoryKey = (user) => {
  const suffix = user?.id || user?.username || 'guest'
  return `${THOR_HISTORY_PREFIX}${suffix}`
}

export const loadThorHistory = async (user) => {
  try {
    const raw = await AsyncStorage.getItem(getThorHistoryKey(user))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null
  } catch {
    return null
  }
}

export const saveThorHistory = async (user, messages) => {
  try {
    await AsyncStorage.setItem(getThorHistoryKey(user), JSON.stringify((messages || []).slice(-20)))
  } catch {
    // ignore storage errors
  }
}

export const clearThorHistory = async (user) => {
  try {
    await AsyncStorage.removeItem(getThorHistoryKey(user))
  } catch {
    // ignore storage errors
  }
}

export const askThorAssistant = async (message, history = [], user = null) => {
  try {
    const base = await getApiBase()
    const headers = { 'Content-Type': 'application/json' }
    try {
      const token = await AsyncStorage.getItem(TOKEN_KEY)
      if (token && !token.startsWith('vecino-token-') && !token.startsWith('official-token-')) {
        headers.Authorization = `Bearer ${token}`
      }
    } catch {
      // ignore
    }

    const res = await fetch(`${base}/assistant/ask`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        message,
        history: history.slice(-6).map((m) => ({
          role: m.role,
          content: m.content || m.text || ''
        })),
        userName: user?.fullName || user?.username || '',
        userCanton: user?.canton || ''
      })
    })
    if (res.ok) {
      return await res.json()
    }
  } catch {
    // Fallback offline
  }
  return {
    reply: '¡Hola, soy Thor! Ahora mismo no tengo conexión con el servidor, pero puedes revisar tus datos en caché o intentar en unos segundos.',
    source: 'offline',
    botName: 'Thor',
    actions: []
  }
}
