import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Send, X, Sparkles, Mic, MicOff, Volume2, Trash2, ArrowUpRight, Minus, Maximize2 } from 'lucide-react'
import { getApiBase } from '../services/chatService'
import { getCurrentOfficial, getAuthHeaders } from '../services/authService'
import './ThorAssistantWidget.css'

const QUICK_PROMPTS = [
  '¿Hay alertas activas?',
  'Últimas noticias',
  'Mis reportes',
  '¿Cómo reporto un problema?'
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

const POS_STORAGE_KEY = 'barrio_thor_pos'
const MIN_STORAGE_KEY = 'barrio_thor_minimized'

export default function ThorAssistantWidget() {
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const [isMinimized, setIsMinimized] = useState(() => {
    try {
      return localStorage.getItem(MIN_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [position, setPosition] = useState(() => {
    try {
      const raw = localStorage.getItem(POS_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') return parsed
      }
    } catch {
      // ignore
    }
    return null
  })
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
  const rootRef = useRef(null)
  const dragStateRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 })
  const endRef = useRef(null)
  const recognitionRef = useRef(null)
  const barkAudioRef = useRef(null)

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

  useEffect(() => {
    try {
      localStorage.setItem(MIN_STORAGE_KEY, String(isMinimized))
    } catch {
      // ignore
    }
  }, [isMinimized])

  useEffect(() => {
    const handlePointerMove = (e) => {
      const st = dragStateRef.current
      if (!st.active) return
      const dx = e.clientX - st.startX
      const dy = e.clientY - st.startY
      if (Math.hypot(dx, dy) > 5) {
        st.moved = true
      }
      if (!st.moved) return
      const elWidth = rootRef.current?.offsetWidth || 112
      const elHeight = rootRef.current?.offsetHeight || 112
      const nextX = Math.max(8, Math.min(window.innerWidth - elWidth - 8, st.origX + dx))
      const nextY = Math.max(8, Math.min(window.innerHeight - elHeight - 8, st.origY + dy))
      setPosition({ x: nextX, y: nextY })
    }

    const handlePointerUp = () => {
      const st = dragStateRef.current
      if (!st.active) return
      st.active = false
      if (st.moved) {
        setPosition((curr) => {
          if (curr) {
            try {
              localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(curr))
            } catch {
              // ignore
            }
          }
          return curr
        })
      }
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }
  }, [])

  const startDrag = (e) => {
    if (e.button !== undefined && e.button !== 0) return
    if (e.target.closest('button[data-no-drag="true"]')) return
    const rect = rootRef.current?.getBoundingClientRect()
    if (!rect) return
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top
    }
  }

  const playThorBark = () => {
    if (typeof window === 'undefined') return
    try {
      if (!barkAudioRef.current) {
        barkAudioRef.current = new window.Audio('/thor-bark.wav')
      }
      barkAudioRef.current.currentTime = 0
      barkAudioRef.current.volume = 0.85
      barkAudioRef.current.play().catch(() => {})
    } catch {
      // ignore audio playback errors
    }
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
        playThorBark()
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

  const rootStyle = !isMinimized && position
    ? { left: `${position.x}px`, top: `${position.y}px`, right: 'auto', bottom: 'auto' }
    : undefined

  const openLeft = typeof window !== 'undefined' && position ? position.x > window.innerWidth / 2 : true
  const openUp = typeof window !== 'undefined' && position ? position.y > window.innerHeight / 2 : true
  const windowAlignClass = `${openLeft ? 'open-left' : 'open-right'} ${openUp ? 'open-up' : 'open-down'}`

  return (
    <div ref={rootRef} className={`thor-widget-root${isMinimized ? ' is-minimized' : ''}`} style={rootStyle}>
      {isOpen && !isMinimized && (
        <div className={`thor-window ${windowAlignClass}`} role="dialog" aria-label="Asistente Virtual Thor">
          <div className="thor-header thor-draggable" onPointerDown={startDrag} title="Arrastra para mover">
            <div className="thor-header-info">
              <img src="/thor-bot.jpg" alt="Thor" className="thor-avatar-sm" />
              <div>
                <strong>Thor • Asistente BarrioAlDía</strong>
                <span><Sparkles size={11} /> Arrastra para mover</span>
              </div>
            </div>
            <div className="thor-header-actions">
              <button
                type="button"
                data-no-drag="true"
                className="thor-close-btn"
                onClick={clearHistory}
                title="Limpiar historial"
                aria-label="Limpiar historial"
              >
                <Trash2 size={15} />
              </button>
              <button
                type="button"
                data-no-drag="true"
                className="thor-close-btn"
                onClick={() => {
                  setIsOpen(false)
                  setIsMinimized(true)
                }}
                title="Minimizar asistente"
                aria-label="Minimizar asistente Thor"
              >
                <Minus size={16} />
              </button>
              <button
                type="button"
                data-no-drag="true"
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
                  {m.role === 'assistant' && (
                    <button
                      type="button"
                      className="thor-speak-btn"
                      onClick={playThorBark}
                      title="Ladrido de Thor (¡Guau!)"
                      aria-label="Reproducir ladrido de Thor"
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
              placeholder={listening ? 'Escuchando...' : ''}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" disabled={loading || !input.trim()} aria-label="Enviar">
              <Send size={16} />
            </button>
          </form>
        </div>
      )}

      {isMinimized ? (
        <div className="thor-minimized-pill">
          <button
            type="button"
            className="thor-min-restore-btn"
            onClick={() => {
              setIsMinimized(false)
              setIsOpen(true)
            }}
            title="Restaurar asistente Thor"
          >
            <img src="/thor-bot.jpg" alt="Thor" className="thor-min-avatar" />
            <span className="thor-min-label">Thor</span>
            <Maximize2 size={13} />
          </button>
        </div>
      ) : (
        <div className="thor-fab-wrap">
          <button
            type="button"
            data-no-drag="true"
            className="thor-fab-min-btn"
            onClick={() => {
              setIsOpen(false)
              setIsMinimized(true)
            }}
            title="Minimizar Thor"
            aria-label="Minimizar asistente Thor"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="thor-fab-btn thor-draggable"
            onPointerDown={startDrag}
            onClick={() => {
              if (dragStateRef.current.moved) return
              setIsOpen((prev) => !prev)
            }}
            title="¡Hola, soy Thor! Clic para abrir o arrastra para mover"
            aria-label="Abrir chat con Thor"
          >
            <img src="/thor-mascot.png" alt="Thor Asistente" className="thor-fab-img" draggable={false} />
            <span className="thor-fab-badge">Thor</span>
          </button>
        </div>
      )}
    </div>
  )
}
