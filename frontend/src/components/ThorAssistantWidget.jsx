import React, { useState, useRef, useEffect } from 'react'
import { Send, X, Sparkles } from 'lucide-react'
import { getApiBase } from '../services/chatService'
import './ThorAssistantWidget.css'

const QUICK_PROMPTS = [
  '¿Hay alertas activas?',
  'Últimas noticias',
  '¿Cómo reporto un problema?'
]

export default function ThorAssistantWidget() {
  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      content: '¡Hola! Soy Thor 🐶🔍, tu perro guardián para ayudarte en lo que necesites. Pregúntame por alertas activas, noticias del cantón, cómo reportar o un código de ticket (ej. TKT-CART-1234).'
    }
  ])
  const endRef = useRef(null)

  useEffect(() => {
    if (isOpen && endRef.current) {
      endRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, isOpen])

  const sendQuestion = async (text) => {
    const clean = (text || '').trim()
    if (!clean || loading) return

    const userMsg = { id: `u-${Date.now()}`, role: 'user', content: clean }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setInput('')
    setLoading(true)

    try {
      const res = await fetch(`${getApiBase()}/assistant/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content }))
        })
      })

      if (res.ok) {
        const data = await res.json()
        setMessages((prev) => [
          ...prev,
          { id: `b-${Date.now()}`, role: 'assistant', content: data.reply || '¡Aquí estoy para ayudarte!' }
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
            <button
              type="button"
              className="thor-close-btn"
              onClick={() => setIsOpen(false)}
              aria-label="Cerrar asistente Thor"
            >
              <X size={17} />
            </button>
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
                  {m.content}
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
            <input
              type="text"
              placeholder="Pregúntale a Thor..."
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
