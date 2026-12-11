import React, { useEffect, useRef, useState } from 'react'
import { isAuthenticated } from '../services/authService'
import './IntroVideoOverlay.css'

const INTRO_SEEN_KEY = 'barrio_intro_seen'

export default function IntroVideoOverlay() {
  const [visible, setVisible] = useState(() => {
    try {
      if (!isAuthenticated()) return true
      return sessionStorage.getItem(INTRO_SEEN_KEY) !== '1'
    } catch {
      return true
    }
  })
  const [closing, setClosing] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [fitMode, setFitMode] = useState('contain')
  const videoRef = useRef(null)
  const bgVideoRef = useRef(null)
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
    const timer = setTimeout(handleFinish, 15000)

    const video = videoRef.current
    if (video) {
      video.volume = 1
      video.muted = false
      video.play().then(() => {
        setIsMuted(false)
        bgVideoRef.current?.play().catch(() => {})
      }).catch(() => {
        // Si el navegador bloquea autoplay con sonido, inicia en silencio y ofrece activar audio
        video.muted = true
        setIsMuted(true)
        video.play().catch(() => {})
        bgVideoRef.current?.play().catch(() => {})
      })
    }

    return () => clearTimeout(timer)
  }, [visible])

  useEffect(() => {
    const handleReplay = () => {
      finishedRef.current = false
      setClosing(false)
      setVisible(true)
    }
    window.addEventListener('barrio:replay-intro', handleReplay)
    return () => window.removeEventListener('barrio:replay-intro', handleReplay)
  }, [])

  const handleLoadedMetadata = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return

    const videoAspect = video.videoWidth / video.videoHeight
    const screenAspect = window.innerWidth / window.innerHeight
    const ratioDiff = Math.max(videoAspect / screenAspect, screenAspect / videoAspect)
    setFitMode(ratioDiff <= 1.35 ? 'cover' : 'contain')
  }

  const handleUnmute = (e) => {
    e.stopPropagation()
    const video = videoRef.current
    if (!video) return
    video.muted = false
    video.volume = 1
    video.play().catch(() => {})
    setIsMuted(false)
  }

  if (!visible) return null

  return (
    <div
      className={`intro-video-overlay${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-label="Video de bienvenida BarrioAlDía"
      onClick={isMuted ? handleUnmute : undefined}
    >
      {fitMode === 'contain' && (
        <video
          ref={bgVideoRef}
          className="intro-video-backdrop"
          src="/intro.mp4"
          autoPlay
          muted
          playsInline
          aria-hidden="true"
        />
      )}

      <video
        ref={videoRef}
        className={`intro-video-player intro-video-player--${fitMode}`}
        src="/intro.mp4"
        autoPlay
        playsInline
        preload="auto"
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleFinish}
        onError={handleFinish}
      />

      <div className="intro-video-controls">
        {isMuted && (
          <button type="button" className="intro-sound-btn" onClick={handleUnmute}>
            🔊 Activar sonido
          </button>
        )}
        <button
          type="button"
          className="intro-skip-btn"
          onClick={(e) => {
            e.stopPropagation()
            handleFinish()
          }}
        >
          Saltar intro
        </button>
      </div>
    </div>
  )
}
