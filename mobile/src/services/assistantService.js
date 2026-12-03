import { getApiBase } from './api'

export const askThorAssistant = async (message, history = []) => {
  try {
    const base = await getApiBase()
    const res = await fetch(`${base}/assistant/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history: history.slice(-6).map((m) => ({ role: m.role, content: m.content }))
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
    botName: 'Thor'
  }
}
