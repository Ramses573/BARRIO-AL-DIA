import React, { useState } from 'react'
import { X, ExternalLink, MapPin } from 'lucide-react'
import './StreetViewModal.css'

export default function StreetViewModal({ lat, lng, label = 'Vista Street View 360°', onClose }) {
  const [mode, setMode] = useState('streetview') // 'streetview' | 'satellite'
  if (lat == null || lng == null) return null

  const numLat = Number(lat).toFixed(5)
  const numLng = Number(lng).toFixed(5)
  const streetViewUrl = `https://maps.google.com/maps?q=${numLat},${numLng}&layer=c&cbll=${numLat},${numLng}&cbp=12,0,0,0,0&output=svembed`
  const satelliteUrl = `https://maps.google.com/maps?q=${numLat},${numLng}&t=k&z=19&output=embed`
  const embedUrl = mode === 'satellite' ? satelliteUrl : streetViewUrl
  const externalUrl = mode === 'satellite'
    ? `https://www.google.com/maps/@${numLat},${numLng},19z/data=!3m1!1e3`
    : `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${numLat},${numLng}`

  return (
    <div className="sv-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={label}>
      <div className="sv-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="sv-modal-header">
          <div className="sv-modal-title-wrap">
            <strong>{mode === 'satellite' ? `🛰️ ${label}` : `🚶 ${label}`}</strong>
            <span>
              <MapPin size={12} /> {numLat}, {numLng}
            </span>
          </div>
          <div className="sv-modal-actions">
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="sv-ext-link"
              title="Abrir en Google Maps completo"
            >
              <ExternalLink size={14} /> Abrir aparte
            </a>
            <button type="button" className="sv-close-btn" onClick={onClose} aria-label="Cerrar Street View">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="sv-mode-bar">
          <div className="sv-mode-tabs">
            <button
              type="button"
              className={`sv-mode-btn${mode === 'streetview' ? ' active' : ''}`}
              onClick={() => setMode('streetview')}
            >
              🚶 Street View 360°
            </button>
            <button
              type="button"
              className={`sv-mode-btn${mode === 'satellite' ? ' active' : ''}`}
              onClick={() => setMode('satellite')}
            >
              🛰️ Vista Satélite
            </button>
          </div>
          <span className="sv-mode-hint">
            {mode === 'streetview'
              ? 'Algunas calles internas o rurales no tienen Street View de Google. Si aparece en negro, usá Vista Satélite o Abrir aparte.'
              : 'Vista aérea satelital de alta resolución en las coordenadas exactas.'}
          </span>
        </div>

        <div className="sv-iframe-wrap">
          <iframe
            key={mode}
            title={`${mode} ${numLat}, ${numLng}`}
            src={embedUrl}
            className="sv-iframe"
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </div>
    </div>
  )
}
