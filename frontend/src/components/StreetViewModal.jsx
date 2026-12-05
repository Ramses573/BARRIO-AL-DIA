import React from 'react'
import { X, ExternalLink, MapPin } from 'lucide-react'
import './StreetViewModal.css'

export default function StreetViewModal({ lat, lng, label = 'Vista Street View 360°', onClose }) {
  if (lat == null || lng == null) return null

  const numLat = Number(lat).toFixed(5)
  const numLng = Number(lng).toFixed(5)
  const embedUrl = `https://maps.google.com/maps?q=${numLat},${numLng}&layer=c&cbll=${numLat},${numLng}&cbp=12,0,0,0,0&output=svembed`
  const externalUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${numLat},${numLng}`

  return (
    <div className="sv-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={label}>
      <div className="sv-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="sv-modal-header">
          <div className="sv-modal-title-wrap">
            <strong>🚶 {label}</strong>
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

        <div className="sv-iframe-wrap">
          <iframe
            title={`Street View ${numLat}, ${numLng}`}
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
