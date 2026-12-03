import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Send, X, Sparkles, Mic, MicOff, Volume2, Trash2, ArrowUpRight } from 'lucide-react'
import { getApiBase } from '../services/chatService'
import { getCurrentOfficial, getAuthHeaders } from '../services/authService'
import './ThorAssistantWidget.css'

const QUICK_PROMPTS = [
  '¿Hay alertas activas?',
  'Últimas noticias',
  'Mis reportes',
  'Hay un hueco en San Nicolás'
]

const WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content: '¡Hola! Soy Thor 🐶🔍, tu perro guardián para ayudarte en lo que necesites. Pregúntame por alertas activas, tus reportes, noticias del cantón, un código TKT o cuéntame un problema para pre-llenar tu reporte.'
}

function getStorageKey() {
  const user = getCurrentOfficial()
  const suffix = user?.id || user?.username || 'guest'
  return `barrio_thor_history_${suffix}`
}

export default function ThorAssistantWidget() {
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [listening, setListening] = useState(false)
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(getStorageKey())
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) return parsed
      }
    } catch {
      // ignore storage errors
    }
    return [WELCOME_MESSAGE]
  })
  const endRef = useRef(null)
  const recognitionRef = useRef(null)

  const speechSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)

  useEffect(() => {
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify(messages.slice(-20)))
    } catch {
      // ignore storage errors
    }
  }, [messages])

  useEffect(() => {
    if (isOpen && endRef.current) {
      endRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, isOpen])

  const speakText = (text) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text.replace(/[^\p{L}\p{N}\s.,:;!?¡¿\-()]/gu, ''))
    utter.lang = 'es-CR'
    utter.rate = 1.02
    window.speechSynthesis.speak(utter)
  }

  const toggleDictation = () => {
    if (!speechSupported) return
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    const rec = new SpeechRec()
    rec.lang = 'es-CR'
    rec.interimResults = false
    rec.maxAlternatives = 1

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)

    recognitionRef.current = rec
    setListening(true)
    rec.start()
  }

  const clearHistory = () => {
    setMessages([WELCOME_MESSAGE])
    try {
      localStorage.removeItem(getStorageKey())
    } catch {
      // ignore
    }
  }

  const handleActionClick = (action, reportDraft) => {
    if (!action?.route) return
    setIsOpen(false)
    if (action.route === '/report' && reportDraft) {
      navigate('/report', { state: { thorDraft: reportDraft } })
      return
    }
    navigate(action.route)
  }

  const sendQuestion = async (text) => {
    const clean = (text || '').trim()
    if (!clean || loading) return

    const userMsg = { id: `u-${Date.now()}`, role: 'user', content: clean }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setInput('')
    setLoading(true)

    try {
      const user = getCurrentOfficial()
      const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() }

      const res = await fetch(`${getApiBase()}/assistant/ask`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: clean,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          userName: user?.fullName || user?.username || '',
          userCanton: user?.canton || ''
        })
      })

      if (res.ok) {
        const data = await res.json()
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: 'assistant',
            content: data.reply || '¡Aquí estoy para ayudarte!',
            actions: Array.isArray(data.actions) ? data.actions : [],
            reportDraft: data.reportDraft || null
          }
        ])
      } else {
        setMessages((prev) => [
          ...prev,
          { id: `b-${Date.now()}`, role: 'assistant', content: 'No pude consultar al servidor en este momento. Intenta de nuevo.' }
        ])
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `b-${Date.now()}`, role: 'assistant', content: 'Parece que no hay conexión con el servidor ahora mismo.' }
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="thor-widget-root">
      {isOpen && (
        <div className="thor-window" role="dialog" aria-label="Asistente Virtual Thor">
          <div className="thor-header">
            <div className="thor-header-info">
              <img src="/thor-bot.jpg" alt="Thor" className="thor-avatar-sm" />
              <div>
                <strong>Thor • Asistente BarrioAlDía</strong>
                <span><Sparkles size={11} /> En línea para ayudarte</span>
              </div>
            </div>
            <div className="thor-header-actions">
              <button
                type="button"
                className="thor-close-btn"
                onClick={clearHistory}
                title="Limpiar historial"
                aria-label="Limpiar historial"
              >
                <Trash2 size={15} />
              </button>
              <button
                type="button"
                className="thor-close-btn"
                onClick={() => setIsOpen(false)}
                aria-label="Cerrar asistente Thor"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          <div className="thor-quick-chips">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                className="thor-chip-btn"
                onClick={() => sendQuestion(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <div className="thor-messages">
            {messages.map((m) => (
              <div key={m.id} className={`thor-msg ${m.role === 'user' ? 'user' : 'bot'}`}>
                {m.role === 'assistant' && (
                  <img src="/thor-bot.jpg" alt="Thor" className="thor-msg-avatar" />
                )}
                <div className="thor-msg-bubble">
                  <div>{m.content}</div>
                  {m.role === 'assistant' && Array.isArray(m.actions) && m.actions.length > 0 && (
                    <div className="thor-actions-row">
                      {m.actions.map((act) => (
                        <button
                          key={`${m.id}-${act.label}`}
                          type="button"
                          className="thor-action-btn"
                          onClick={() => handleActionClick(act, m.reportDraft)}
                        >
                          <span>{act.label}</span>
                          <ArrowUpRight size={13} />
                        </button>
                      ))}
                    </div>
                  )}
                  {m.role === 'assistant' && typeof window !== 'undefined' && 'speechSynthesis' in window && (
                    <button
                      type="button"
                      className="thor-speak-btn"
                      onClick={() => speakText(m.content)}
                      title="Escuchar respuesta"
                      aria-label="Escuchar respuesta de Thor"
                    >
                      <Volume2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="thor-msg bot">
                <img src="/thor-bot.jpg" alt="Thor" className="thor-msg-avatar" />
                <div className="thor-msg-bubble">Thor está buscando...</div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            className="thor-input-row"
            onSubmit={(e) => {
              e.preventDefault()
              sendQuestion(input)
            }}
          >
            {speechSupported && (
              <button
                type="button"
                className={`thor-mic-btn${listening ? ' is-listening' : ''}`}
                onClick={toggleDictation}
                title={listening ? 'Detener dictado' : 'Hablar con Thor'}
                aria-label="Dictar por voz"
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            )}
            <input
              type="text"
              placeholder={listening ? 'Escuchando...' : 'Pregúntale a Thor...'}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" disabled={loading || !input.trim()} aria-label="Enviar">
              <Send size={16} />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        className="thor-fab-btn"
        onClick={() => setIsOpen((prev) => !prev)}
        title="¡Hola, soy Thor! Tu asistente virtual"
        aria-label="Abrir chat con Thor"
      >
        <img src="/thor-mascot.png" alt="Thor Asistente" className="thor-fab-img" />
        <span className="thor-fab-badge">Thor</span>
      </button>
    </div>
  )
}
