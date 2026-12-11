import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { DEV_PC_IP, PUBLIC_HTTPS_URL } from '../config'

// En móvil usa el túnel HTTPS cuando está activo; en web local usa localhost:5000.
const DEFAULT_HOST = PUBLIC_HTTPS_URL || (Platform.OS === 'web'
  ? 'http://localhost:5000'
  : `http://${DEV_PC_IP}:5000`)
const CUSTOM_HOST_KEY = '@barrio_api_host'

let cachedBaseUrl = null
let isBackendReachable = true
const connectionListeners = new Set()

const notifyConnectionStatus = (reachable) => {
  if (isBackendReachable !== reachable) {
    isBackendReachable = reachable
    connectionListeners.forEach((listener) => {
      try {
        listener(reachable)
      } catch {
        // Ignorar errores en listeners
      }
    })
  }
}

export const subscribeConnectionStatus = (listener) => {
  connectionListeners.add(listener)
  listener(isBackendReachable)
  return () => connectionListeners.delete(listener)
}

export const checkBackendHealth = async () => {
  try {
    const base = await getApiBase()
    const res = await fetchWithTimeout(`${base}/health?_t=${Date.now()}`, {
      method: 'GET',
      headers: { 'Cache-Control': 'no-cache' }
    }, 4000)
    const ok = res.ok
    notifyConnectionStatus(ok)
    return ok
  } catch {
    notifyConnectionStatus(false)
    return false
  }
}

/**
 * Obtiene la URL base configurada o por defecto
 */
export const getApiBase = async () => {
  if (cachedBaseUrl) return cachedBaseUrl
  try {
    const custom = await AsyncStorage.getItem(CUSTOM_HOST_KEY)
    cachedBaseUrl = (custom || DEFAULT_HOST) + '/api'
    return cachedBaseUrl
  } catch {
    return DEFAULT_HOST + '/api'
  }
}

/**
 * Permite cambiar la IP del backend (ej. para pruebas en celular físico por Wi-Fi)
 */
export const setCustomApiHost = async (host) => {
  try {
    if (host) {
      await AsyncStorage.setItem(CUSTOM_HOST_KEY, host)
      cachedBaseUrl = host + '/api'
    } else {
      await AsyncStorage.removeItem(CUSTOM_HOST_KEY)
      cachedBaseUrl = DEFAULT_HOST + '/api'
    }
  } catch {
    // Ignorar
  }
}

/**
 * Fetch con timeout para evitar colgar la app móvil si la red falla
 */
const fetchWithTimeout = async (url, options = {}, timeoutMs = 5000) => {
  const controller = new AbortController()
  const id = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    })
    clearTimeout(id)
    return response
  } catch (err) {
    clearTimeout(id)
    throw err
  }
}

const buildAuthHeaders = async (extra = {}) => {
  const headers = { ...extra }
  try {
    const token = await AsyncStorage.getItem('@barrio_auth_token')
    if (token && !token.startsWith('vecino-token-') && !token.startsWith('official-token-')) {
      headers.Authorization = `Bearer ${token}`
    }
  } catch {
    // Ignorar si AsyncStorage no responde
  }
  return headers
}

export const apiGet = async (path, params = {}) => {
  try {
    const base = await getApiBase()
    const query = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        query.append(k, String(v))
      }
    })
    query.append('_t', String(Date.now()))
    const qs = query.toString() ? `?${query.toString()}` : ''
    const headers = await buildAuthHeaders({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache'
    })
    const res = await fetchWithTimeout(`${base}${path}${qs}`, {
      method: 'GET',
      headers
    })
    if (!res.ok) return null
    notifyConnectionStatus(true)
    return await res.json()
  } catch {
    notifyConnectionStatus(false)
    return null
  }
}

export const apiPost = async (path, body = {}, timeoutMs = 8000) => {
  try {
    const base = await getApiBase()
    const headers = await buildAuthHeaders({ 'Content-Type': 'application/json' })
    const res = await fetchWithTimeout(`${base}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    }, timeoutMs)
    if (!res.ok) return null
    notifyConnectionStatus(true)
    return await res.json()
  } catch {
    notifyConnectionStatus(false)
    return null
  }
}
