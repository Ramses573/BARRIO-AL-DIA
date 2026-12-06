import AsyncStorage from '@react-native-async-storage/async-storage'
import { getApiBase } from './api'
import { DEV_PC_IP } from '../config'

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

const uploadAudioWithXhr = (url, fileUri) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.timeout = 30000
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.onload = () => {
      let data = {}
      try {
        data = JSON.parse(xhr.responseText || '{}')
      } catch {
        data = {}
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data })
    }
    xhr.onerror = () => reject(new Error(`Error de red (HTTP ${xhr.status || 0})`))
    xhr.ontimeout = () => reject(new Error('Tiempo de espera agotado al transcribir'))

    const normalizedUri =
      fileUri.startsWith('file://') || fileUri.startsWith('content://')
        ? fileUri
        : `file://${fileUri}`

    const formData = new FormData()
    formData.append('file', {
      uri: normalizedUri,
      name: `thor_voice_${Date.now()}.m4a`,
      type: 'audio/mp4'
    })
    xhr.send(formData)
  })

export const transcribeThorAudio = async (fileUri) => {
  if (!fileUri) return { text: '', error: 'Audio vacío' }
  const base = await getApiBase()
  const endpoints = [`${base}/assistant/transcribe`]
  const lanUrl = `http://${DEV_PC_IP}:5000/api/assistant/transcribe`
  if (!endpoints.includes(lanUrl)) {
    endpoints.push(lanUrl)
  }

  let lastErr = ''
  for (const url of endpoints) {
    try {
      const { ok, data } = await uploadAudioWithXhr(url, fileUri)
      if (ok && data?.text) {
        return { text: data.text }
      }
      if (data?.missingKey || data?.message) {
        return {
          text: '',
          missingKey: Boolean(data?.missingKey),
          error: data.message || 'No se pudo transcribir el audio.'
        }
      }
    } catch (err) {
      lastErr = err?.message || 'Error de red'
    }
  }

  return {
    text: '',
    error: `Sin conexión con el servidor de transcripción (${lastErr || 'revisa red/backend'}).`
  }
}
