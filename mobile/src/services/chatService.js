import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiGet, apiPost, getApiBase } from './api'

const CHAT_STORAGE_PREFIX = '@barrio_chat_v4_ticket_'

export const resolveAudioUrl = async (content) => {
  if (!content || typeof content !== 'string') return ''
  if (
    content.startsWith('http://') ||
    content.startsWith('https://') ||
    content.startsWith('file://') ||
    content.startsWith('data:')
  ) {
    return content
  }
  if (content.startsWith('/')) {
    const base = await getApiBase()
    const origin = base.replace(/\/api\/?$/, '')
    return `${origin}${content}`
  }
  return content
}

export const uploadChatAudio = async (fileUri, ticketCode, durationSeconds) => {
  if (!fileUri) return null
  const code = (ticketCode || 'GENERAL').trim().toUpperCase()
  try {
    const base = await getApiBase()
    const formData = new FormData()
    formData.append('file', {
      uri: fileUri,
      name: `audio_${Date.now()}.m4a`,
      type: 'audio/mp4'
    })
    formData.append('ticketCode', code)
    formData.append('durationSeconds', String(durationSeconds || 1))

    const headers = {}
    try {
      const token = await AsyncStorage.getItem('@barrio_auth_token')
      if (token && !token.startsWith('vecino-token-') && !token.startsWith('official-token-')) {
        headers.Authorization = `Bearer ${token}`
      }
    } catch {
      // Ignorar si AsyncStorage no responde
    }

    const res = await fetch(`${base}/chat/upload-audio`, {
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

export const uploadChatMedia = async (fileUri, ticketCode, mediaKind = 'Photo') => {
  if (!fileUri) return null
  const code = (ticketCode || 'GENERAL').trim().toUpperCase()
  const base = await getApiBase()
  const isVideo = mediaKind === 'Video'
  const extMatch = fileUri.split('?')[0].match(/\.([a-zA-Z0-9]+)$/)
  const ext = extMatch ? extMatch[1].toLowerCase() : (isVideo ? 'mp4' : 'jpg')
  const mime = isVideo ? `video/${ext === 'mov' ? 'quicktime' : 'mp4'}` : `image/${ext === 'png' ? 'png' : 'jpeg'}`

  const formData = new FormData()
  formData.append('file', {
    uri: fileUri,
    name: `chat_${Date.now()}.${ext}`,
    type: mime
  })
  formData.append('ticketCode', code)

  const headers = {}
  try {
    const token = await AsyncStorage.getItem('@barrio_auth_token')
    if (token && !token.startsWith('vecino-token-') && !token.startsWith('official-token-')) {
      headers.Authorization = `Bearer ${token}`
    }
  } catch { /* ignore */ }

  const res = await fetch(`${base}/chat/upload-media`, {
    method: 'POST',
    headers,
    body: formData
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.message || 'No se pudo subir el archivo adjunto.')
  }

  return await res.json()
}

const INITIAL_DEMO_MESSAGES = {}

const cleanLegacyMobileChat = async () => {
  try {
    const keys = await AsyncStorage.getAllKeys()
    const legacy = keys.filter(k => k.startsWith('@barrio_chat_ticket_'))
    if (legacy.length > 0) {
      await AsyncStorage.multiRemove(legacy)
    }
  } catch {
    // Ignorar
  }
}

export const getMessagesByTicket = async (ticketCode) => {
  await cleanLegacyMobileChat()
  const code = (ticketCode || 'GENERAL').trim().toUpperCase()

  // 1. Intentar backend .NET 9
  try {
    const apiMessages = await apiGet(`/chat/ticket/${encodeURIComponent(code)}`)
    if (Array.isArray(apiMessages)) {
      await AsyncStorage.setItem(`${CHAT_STORAGE_PREFIX}${code}`, JSON.stringify(apiMessages))
      return apiMessages
    }
  } catch {
    // Modo offline
  }

  // 2. Fallback local
  try {
    const stored = await AsyncStorage.getItem(`${CHAT_STORAGE_PREFIX}${code}`)
    if (stored) {
      return JSON.parse(stored)
    }
    return INITIAL_DEMO_MESSAGES[code] || []
  } catch {
    return []
  }
}

export const sendChatMessage = async (msgData) => {
  const code = (msgData.ticketCode || 'GENERAL').trim().toUpperCase()

  const payload = {
    ticketCode: code,
    senderName: msgData.senderName || 'Vecino Comunitario',
    senderRole: msgData.senderRole || 'Ciudadano',
    messageType: msgData.messageType || 'Text',
    content: msgData.content || '',
    audioDurationSeconds: msgData.audioDurationSeconds || 0
  }

  let finalMsg = null

  // Intentar envío a backend .NET 9 con reintento rápido (300ms)
  try {
    let apiResult = await apiPost('/chat/send', payload)
    if (!apiResult) {
      await new Promise(r => setTimeout(r, 300))
      apiResult = await apiPost('/chat/send', payload)
    }
    if (apiResult && apiResult.id) {
      finalMsg = apiResult
    }
  } catch {
    // Modo offline
  }

  if (!finalMsg) {
    finalMsg = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      ...payload,
      audioUri: msgData.audioUri || null,
      sentAt: new Date().toISOString(),
      isRead: false,
      isLocalPending: true
    }
  }

  try {
    const current = await getMessagesByTicket(code)
    if (!current.some(m => m.id === finalMsg.id)) {
      const updated = [...current, finalMsg]
      await AsyncStorage.setItem(`${CHAT_STORAGE_PREFIX}${code}`, JSON.stringify(updated))
    }
  } catch {
    // Fallback
  }

  return finalMsg
}

export const markMessagesAsRead = async (ticketCode, readerName = '') => {
  const code = (ticketCode || 'GENERAL').trim().toUpperCase()
  try {
    await apiPost('/chat/mark-read', {
      ticketCode: code,
      readerName: readerName || ''
    })
  } catch {
    // Silencioso en modo offline
  }
}
