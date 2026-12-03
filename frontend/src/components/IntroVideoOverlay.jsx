import React, { useEffect, useRef, useState } from 'react'
import './IntroVideoOverlay.css'

const INTRO_SEEN_KEY = 'barrio_intro_seen'

export default function IntroVideoOverlay() {
  const [visible, setVisible] = useState(() => {
    try {
      return sessionStorage.getItem(INTRO_SEEN_KEY) !== '1'
    } catch {
      return true
    }
  })
  const [closing, setClosing] = useState(false)
  const finishedRef = useRef(false)

  const handleFinish = () => {
    if (finishedRef.current) return
    finishedRef.current = true
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, '1')
    } catch {
      // ignore storage errors
    }
    setClosing(true)
    setTimeout(() => setVisible(false), 320)
  }

  useEffect(() => {
    if (!visible) return undefined
    const timer = setTimeout(handleFinish, 14000)
    return () => clearTimeout(timer)
  }, [visible])

  if (!visible) return null

  return (
    <div
      className={`intro-video-overlay${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-label="Video de bienvenida BarrioAlDía"
    >
      <video
        className="intro-video-player"
        src="/intro.mp4"
        autoPlay
        muted
        playsInline
        onEnded={handleFinish}
        onError={handleFinish}
      />
      <button type="button" className="intro-skip-btn" onClick={handleFinish}>
        Saltar intro
      </button>
    </div>
  )
}
