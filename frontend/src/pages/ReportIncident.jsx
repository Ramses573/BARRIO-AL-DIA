import React, { useState, useEffect } from 'react'
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import {
  Waves,
  AlertTriangle,
  ZapOff,
  Flame,
  Construction,
  ShieldAlert,
  UploadCloud,
  ShieldCheck,
  CheckCircle2,
  MapPin,
  Calendar,
  X,
  FileText,
  Crosshair,
  Image as ImageIcon,
  RotateCcw,
  Trash2,
  Clock,
  Sparkles,
  Copy,
  Check,
  Video,
  Film
} from 'lucide-react'
import { addIncident, uploadIncidentPhoto, uploadIncidentVideo } from '../services/incidentService'
import { isAuthenticated } from '../services/authService'
import { compressImageFile } from '../utils/imageUtils'
import { inferCantonFromCoords, reverseGeocodeLocation } from '../utils/geocode'
import { useToast } from '../components/Toast'
import LocationPickerMap from '../components/LocationPickerMap'
import './ReportIncident.css'

const DRAFT_STORAGE_KEY = 'barrio_al_dia_report_draft'
const MAX_PHOTOS = 3
const MAX_DESC_LENGTH = 500

export default function ReportIncident() {
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const { addToast } = useToast()
  const [searchParams] = useSearchParams()
  const queryLat = searchParams.get('lat')
  const queryLng = searchParams.get('lng')

  const initialLocation = queryLat && queryLng
    ? `Punto marcado en Google Maps (${queryLat}, ${queryLng})`
    : ''

  const [form, setForm] = useState({
    category: 'Inundación',
    dateTime: new Date().toLocaleDateString('es-CR') + ' - ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    location: initialLocation,
    lat: queryLat || null,
    lng: queryLng || null,
    gpsAccuracy: null,
    urgency: 'Media',
    description: '',
    photos: [],
    video: null,
    isAnonymous: false,
    confirmed: true
  })

  const [isDragging, setIsDragging] = useState(false)
  const [isLocating, setIsLocating] = useState(false)
  const [success, setSuccess] = useState(false)
  const [hasDraftNotice, setHasDraftNotice] = useState(false)
  const [createdTicket, setCreatedTicket] = useState(null)
  const [copiedTicket, setCopiedTicket] = useState(false)

  const categoriesList = [
    { name: 'Inundación', IconComponent: Waves, color: '#3182ce' },
    { name: 'Accidente', IconComponent: AlertTriangle, color: '#e53e3e' },
    { name: 'Poste sin luz', IconComponent: ZapOff, color: '#805ad5' },
    { name: 'Incendio', IconComponent: Flame, color: '#dd6b20' },
    { name: 'Calles dañadas', IconComponent: Construction, color: '#d97706' },
    { name: 'Inseguridad', IconComponent: ShieldAlert, color: '#4f46e5' },
  ]

  const urgencyLevels = [
    { id: 'Baja', label: 'Baja (Preventiva)', desc: 'No genera peligro vial inmediato', color: '#10b981' },
    { id: 'Media', label: 'Media (Ordinaria)', desc: 'Afecta el paso o servicios vecinales', color: '#f59e0b' },
    { id: 'Alta', label: 'Alta (Crítica/Riesgo)', desc: 'Riesgo humano o bloqueo total de ruta', color: '#ef4444' }
  ]

  // Pre-llenar borrador asistido por Thor
  useEffect(() => {
    const draft = routerLocation.state?.thorDraft
    if (!draft) return
    setForm((prev) => ({
      ...prev,
      category: draft.category || prev.category,
      urgency: draft.priority || prev.urgency,
      location: draft.location || prev.location,
      description: draft.description || prev.description
    }))
    setHasDraftNotice(false)
    addToast('Borrador preparado por Thor listo para revisar y enviar.', 'info')
  }, [routerLocation.state, addToast])

  // Sincronizar coordenadas cuando vienen desde el mapa
  useEffect(() => {
    if (queryLat && queryLng) {
      const latNum = parseFloat(queryLat)
      const lngNum = parseFloat(queryLng)
      if (!isNaN(latNum) && !isNaN(lngNum)) {
        const cantonName = inferCantonFromCoords(latNum, lngNum)
        const formattedLoc = `Punto en ${cantonName} (${latNum.toFixed(4)}, ${lngNum.toFixed(4)})`
        setForm(prev => ({
          ...prev,
          lat: queryLat,
          lng: queryLng,
          location: formattedLoc
        }))
        setHasDraftNotice(false)
        reverseGeocodeLocation(latNum, lngNum).then((resolvedLoc) => {
          setForm(prev => (
            prev.lat === queryLat && prev.lng === queryLng && prev.location === formattedLoc
              ? { ...prev, location: resolvedLoc }
              : prev
          ))
        })
      }
    }
  }, [queryLat, queryLng])

  // Detectar y consultar borrador previo guardado
  useEffect(() => {
    // Si viene con coordenadas directas desde el mapa, respetar el punto
    if (queryLat && queryLng) return

    try {
      const savedDraft = window.localStorage.getItem(DRAFT_STORAGE_KEY)
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft)
        if (parsed && (parsed.description || parsed.location !== initialLocation)) {
          setHasDraftNotice(true)
        }
      }
    } catch {
      // Ignorar error de storage
    }
  }, [queryLat, queryLng])

  // Guardado de borrador automático al cambiar datos clave
  useEffect(() => {
    if (success) return
    const timer = setTimeout(() => {
      try {
        const draftData = {
          category: form.category,
          location: form.location,
          lat: form.lat,
          lng: form.lng,
          urgency: form.urgency,
          description: form.description,
          isAnonymous: form.isAnonymous,
          timestamp: new Date().toISOString()
        }
        window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draftData))
      } catch {
        // Fallback
      }
    }, 600)
    return () => clearTimeout(timer)
  }, [form.category, form.location, form.lat, form.lng, form.urgency, form.description, form.isAnonymous, success])

  const handleRestoreDraft = () => {
    try {
      const saved = window.localStorage.getItem(DRAFT_STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        setForm(prev => ({
          ...prev,
          category: parsed.category || prev.category,
          location: parsed.location || prev.location,
          lat: parsed.lat || prev.lat,
          lng: parsed.lng || prev.lng,
          urgency: parsed.urgency || prev.urgency,
          description: parsed.description || prev.description,
          isAnonymous: parsed.isAnonymous ?? prev.isAnonymous
        }))
        addToast('Borrador previo recuperado correctamente', 'info')
      }
    } catch {
      addToast('No se pudo restaurar el borrador', 'error')
    }
    setHasDraftNotice(false)
  }

  const handleDiscardDraft = () => {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY)
    } catch {
      // Fallback
    }
    setHasDraftNotice(false)
    addToast('Borrador descartado', 'info')
  }

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }))
  }

  const handleCategorySelect = (catName) => {
    setForm(prev => ({ ...prev, category: catName }))
  }

  // Detección de GPS en vivo
  const handleGetLiveLocation = () => {
    if (!navigator.geolocation) {
      addToast('Tu navegador o dispositivo no soporta geolocalización GPS.', 'warning')
      return
    }

    setIsLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false)
        const { latitude, longitude, accuracy } = pos.coords
        const roundedAcc = Math.round(accuracy)
        const gpsFallback = `Coordenadas GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`

        setForm(prev => ({
          ...prev,
          lat: latitude.toFixed(5),
          lng: longitude.toFixed(5),
          gpsAccuracy: roundedAcc,
          location: gpsFallback
        }))
        addToast(`GPS fijado: Precisión de ±${roundedAcc} m`, 'success')

        reverseGeocodeLocation(latitude, longitude).then((resolvedLoc) => {
          setForm(prev => (
            prev.location === gpsFallback
              ? { ...prev, location: resolvedLoc }
              : prev
          ))
        })
      },
      (err) => {
        setIsLocating(false)
        let msg = 'No se pudo acceder a tu ubicación GPS. Tocá el mapa para marcarla manualmente.'
        if (typeof window !== 'undefined' && window.isSecureContext === false) {
          msg = 'El navegador bloquea el GPS en HTTP local. Marcá el punto tocando el mapa debajo.'
        } else if (err.code === 1) {
          msg = 'Permiso de ubicación denegado. Podés marcar el punto tocando el mapa debajo.'
        } else if (err.code === 2) {
          msg = 'Señal de ubicación GPS no disponible.'
        }
        addToast(msg, 'info')
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    )
  }

  // Procesamiento de fotos múltiples
  const processFiles = (files) => {
    if (!files || files.length === 0) return

    const currentCount = form.photos.length
    const remainingSlots = MAX_PHOTOS - currentCount

    if (remainingSlots <= 0) {
      addToast(`Límite alcanzado: máximo ${MAX_PHOTOS} fotografías permitidas`, 'warning')
      return
    }

    const filesToProcess = Array.from(files).slice(0, remainingSlots)
    const validFiles = filesToProcess.filter((file) => {
      const isImgMime = (file.type || '').startsWith('image/')
      const isImgExt = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif|svg|tiff?)$/i.test(file.name || '')
      if (!isImgMime && !isImgExt) {
        addToast(`"${file.name}" no es una imagen válida`, 'warning')
        return false
      }
      return true
    })

    if (validFiles.length === 0) return

    Promise.all(validFiles.map((file) => compressImageFile(file, { maxDimension: 1280, quality: 0.78 })))
      .then((results) => {
        const newPhotos = results.map((res) => ({
          id: Date.now() + Math.random(),
          name: res.file.name,
          preview: res.previewUrl,
          file: res.file,
          sizeKb: res.sizeKb
        }))

        setForm(prev => ({
          ...prev,
          photos: [...prev.photos, ...newPhotos]
        }))
        addToast(`${newPhotos.length} ${newPhotos.length === 1 ? 'fotografía optimizada y adjuntada' : 'fotografías optimizadas y adjuntadas'} con éxito`, 'success')
      })
  }

  const handlePhotoSelect = (e) => {
    processFiles(e.target.files)
    e.target.value = '' // Reset input
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = () => {
    setIsDragging(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files)
    }
  }

  const handleRemovePhoto = (photoId) => {
    setForm(prev => ({
      ...prev,
      photos: prev.photos.filter(p => p.id !== photoId)
    }))
    addToast('Fotografía eliminada del reporte', 'info')
  }

  const handleVideoSelect = (e) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return

    const isVidMime = (file.type || '').startsWith('video/')
    const isVidExt = /\.(mp4|webm|mov|m4v|mkv|avi|3gp|wmv|flv|mpe?g|ogv)$/i.test(file.name || '')
    if (!isVidMime && !isVidExt) {
      addToast(`"${file.name}" no es un archivo de video válido.`, 'warning')
      return
    }

    const maxBytes = 25 * 1024 * 1024
    if (file.size > maxBytes) {
      addToast('El video supera los 25 MB permitidos.', 'error')
      return
    }

    const previewUrl = URL.createObjectURL(file)
    setForm(prev => ({
      ...prev,
      video: {
        name: file.name,
        preview: previewUrl,
        file,
        sizeMb: (file.size / (1024 * 1024)).toFixed(1)
      }
    }))
    addToast('Video de evidencia cargado con éxito', 'success')
    e.target.value = ''
  }

  const handleRemoveVideo = () => {
    setForm(prev => ({ ...prev, video: null }))
    addToast('Video de evidencia eliminado', 'info')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    if (!form.location || form.location.trim().length < 5) {
      addToast('La ubicación debe tener al menos 5 caracteres.', 'error')
      return
    }
    if (!form.description || form.description.trim().length < 10) {
      addToast('Describe el incidente con al menos 10 caracteres.', 'error')
      return
    }
    if (!form.confirmed) {
      addToast('Debes certificar la veracidad de la información.', 'error')
      return
    }

    const defaultLat = 9.8644 + (Math.random() - 0.5) * 0.015
    const defaultLng = -83.9194 + (Math.random() - 0.5) * 0.015

    const uploadedPhotos = await Promise.all(
      form.photos.map(async (p) => {
        if (p.file) {
          const serverUrl = await uploadIncidentPhoto(p.file)
          if (serverUrl) return { name: p.name, preview: serverUrl }
        }
        return { name: p.name, preview: p.preview }
      })
    )

    const primaryPhoto = uploadedPhotos[0] || null
    let uploadedVideoUrl = null
    if (form.video?.file) {
      uploadedVideoUrl = await uploadIncidentVideo(form.video.file)
    }

    const created = addIncident({
      title: `${form.category} reportado en ${form.location.replace(/\s*\([^)]*\)\s*$/, '').split(',')[0].trim()}`,
      category: form.category,
      location: form.location,
      lat: form.lat ? Number(form.lat) : defaultLat,
      lng: form.lng ? Number(form.lng) : defaultLng,
      description: form.description,
      date: new Date().toISOString().split('T')[0],
      photo: primaryPhoto ? primaryPhoto.preview : null,
      image: primaryPhoto ? primaryPhoto.preview : null,
      photos: uploadedPhotos,
      video: uploadedVideoUrl || (form.video ? form.video.preview : null),
      urgency: form.urgency,
      gpsAccuracy: form.gpsAccuracy,
      isAnonymous: form.isAnonymous,
      reporterName: form.isAnonymous ? null : (form.reporterName || 'Ramsés Solano Calvo'),
      status: 'Pendiente',
      priority: form.urgency
    })

    // Limpiar borrador tras envío exitoso
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY)
    } catch {
      // Fallback
    }

    setCreatedTicket(created)
    setSuccess(true)
    addToast('¡Reporte registrado exitosamente! Se generó tu código de seguimiento.', 'success')
  }

  return (
    <div className="report-page-wrapper">
      <div className="report-layout-card">

        {/* Encabezado Oficial */}
        <header className="report-pdf-header">
          <div className="pdf-logo-row">
            <span className="pdf-brand-name">Barrio<span className="pdf-brand-highlight">AlDía</span></span>
            <span className="pdf-brand-slogan">Reportá hoy, mejorá mañana.</span>
          </div>
          <h2>Formulario Oficial de Notificación de Incidentes</h2>
          <p className="pdf-header-sub">
            Formulario estandarizado para ciudadanos de Cartago, Turrialba y Tarrazú.
          </p>
        </header>

        {/* Aviso de Borrador Existente */}
        {hasDraftNotice && (
          <div className="draft-alert-banner">
            <div className="draft-alert-content">
              <Sparkles size={16} className="text-amber inline-icon" />
              <span>Detectamos un borrador sin enviar guardado en este equipo.</span>
            </div>
            <div className="draft-alert-actions">
              <button type="button" className="btn-draft-restore" onClick={handleRestoreDraft}>
                <RotateCcw size={13} className="inline-icon" /> Restaurar
              </button>
              <button type="button" className="btn-draft-discard" onClick={handleDiscardDraft}>
                <Trash2 size={13} className="inline-icon" /> Descartar
              </button>
            </div>
          </div>
        )}

        {success && createdTicket ? (
          <div className="report-success-screen">
            <div className="success-icon-badge">
              <CheckCircle2 size={54} className="text-green" />
            </div>
            <h3>¡Reporte Notificado con Éxito!</h3>
            <p className="success-sub">Tu reporte fue registrado en el sistema cantonal y notificado a la cuadrilla correspondiente.</p>

            <div className="citizen-ticket-box">
              <span className="ticket-box-label">CÓDIGO ÚNICO DE SEGUIMIENTO (TICKET):</span>
              <div className="ticket-box-code-row">
                <span className="ticket-box-code">{createdTicket.ticketCode || `TKT-CART-${createdTicket.id}`}</span>
                <button
                  type="button"
                  className="btn-copy-ticket"
                  onClick={() => {
                    const code = createdTicket.ticketCode || `TKT-CART-${createdTicket.id}`
                    navigator.clipboard.writeText(code)
                    setCopiedTicket(true)
                    addToast('Código copiado al portapapeles', 'info')
                    setTimeout(() => setCopiedTicket(false), 2000)
                  }}
                  title="Copiar código de seguimiento"
                >
                  {copiedTicket ? <Check size={16} className="text-green" /> : <Copy size={16} />}
                  <span>{copiedTicket ? '¡Copiado!' : 'Copiar'}</span>
                </button>
              </div>
              <p className="ticket-box-hint">
                Guardá este código para consultar el avance, estado de cuadrilla y fotografías de resolución municipal.
              </p>
            </div>

            <div className="report-success-summary">
              <div className="summary-item">
                <span className="sum-label">Categoría:</span>
                <span className="sum-val">{createdTicket.category}</span>
              </div>
              <div className="summary-item">
                <span className="sum-label">Ubicación:</span>
                <span className="sum-val">{createdTicket.location}</span>
              </div>
              <div className="summary-item">
                <span className="sum-label">Prioridad:</span>
                <span className="sum-val">{createdTicket.priority}</span>
              </div>
            </div>

            <div className="success-actions-buttons">
              <button
                type="button"
                className="btn-success-new"
                onClick={() => {
                  setSuccess(false)
                  setCreatedTicket(null)
                  setForm({
                    category: 'Inundación',
                    dateTime: new Date().toLocaleDateString('es-CR') + ' - ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    location: initialLocation,
                    lat: null,
                    lng: null,
                    gpsAccuracy: null,
                    urgency: 'Media',
                    description: '',
                    photos: [],
                    isAnonymous: false,
                    confirmed: false
                  })
                }}
              >
                Reportar otro incidente
              </button>

              <button
                type="button"
                className="btn-success-track"
                onClick={() => navigate(`/track?code=${createdTicket.ticketCode || createdTicket.id}`)}
              >
                Consultar Estado de este Ticket
              </button>

              {isAuthenticated() ? (
                <button
                  type="button"
                  className="btn-success-view-list"
                  onClick={() => navigate('/incidents')}
                >
                  Ver en Lista de Incidentes
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-success-view-list"
                  onClick={() => navigate('/login')}
                >
                  Ir al Portal Principal
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="report-two-columns">
            {/* Columna Izquierda: Formulario */}
            <form onSubmit={handleSubmit} className="report-form-column">

              {/* 1. Selector Visual de Categorías */}
              <div className="form-category-section">
                <label className="section-label">1. Selecciona el Tipo de Incidente *</label>
                <div className="categories-card-grid">
                  {categoriesList.map(cat => {
                    const Icon = cat.IconComponent
                    const isSelected = form.category === cat.name
                    return (
                      <button
                        type="button"
                        key={cat.name}
                        className={`cat-tile-btn ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleCategorySelect(cat.name)}
                        style={{
                          borderColor: isSelected ? cat.color : '',
                          backgroundColor: isSelected ? `${cat.color}15` : ''
                        }}
                      >
                        <span className="cat-tile-icon" style={{ color: cat.color }}>
                          <Icon size={20} />
                        </span>
                        <span className="cat-tile-name">{cat.name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="form-fields-stack">
                {/* Nivel de Urgencia Ciudadana */}
                <div className="pdf-input-group">
                  <label className="urgency-group-label">
                    <Clock size={14} className="inline-icon text-blue" /> Nivel de Urgencia Percibida *
                  </label>
                  <div className="urgency-selector-row">
                    {urgencyLevels.map(lvl => (
                      <button
                        type="button"
                        key={lvl.id}
                        className={`urgency-tile ${form.urgency === lvl.id ? 'active' : ''}`}
                        onClick={() => setForm(prev => ({ ...prev, urgency: lvl.id }))}
                        style={{
                          borderColor: form.urgency === lvl.id ? lvl.color : '',
                          backgroundColor: form.urgency === lvl.id ? `${lvl.color}12` : ''
                        }}
                      >
                        <span className="urgency-pill-dot" style={{ backgroundColor: lvl.color }}></span>
                        <div className="urgency-text-block">
                          <strong>{lvl.label}</strong>
                          <small>{lvl.desc}</small>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Fecha y Hora */}
                <div className="pdf-input-group">
                  <label>Fecha y hora del reporte</label>
                  <input
                    type="text"
                    name="dateTime"
                    value={form.dateTime}
                    onChange={handleChange}
                    required
                  />
                </div>

                {/* 2. Ubicación con GPS y Precisión */}
                <div className="pdf-input-group">
                  <div className="input-label-row">
                    <label>2. Ubicación del incidente *</label>
                    <button
                      type="button"
                      className={`btn-detect-gps ${isLocating ? 'loading' : ''}`}
                      onClick={handleGetLiveLocation}
                      disabled={isLocating}
                      title="Obtener coordenadas GPS en vivo con el sensor de este dispositivo"
                    >
                      <Crosshair size={13} className={`inline-icon ${isLocating ? 'icon-spin' : ''}`} />
                      {isLocating ? 'Detectando GPS...' : 'Usar mi GPS'}
                    </button>
                  </div>

                  {form.lat && form.lng && (
                    <div className="gps-accuracy-badge">
                      <span className="badge-pin-icon"><MapPin size={12} /></span>
                      <span>Coordenadas fijadas: <strong>{Number(form.lat).toFixed(4)}, {Number(form.lng).toFixed(4)}</strong></span>
                      {form.gpsAccuracy && (
                        <span className="accuracy-pill">±{form.gpsAccuracy} m precisión</span>
                      )}
                    </div>
                  )}

                  <input
                    type="text"
                    name="location"
                    value={form.location}
                    onChange={handleChange}                    required
                  />

                  <LocationPickerMap
                    lat={form.lat}
                    lng={form.lng}
                    onSelectLocation={({ lat: pickedLat, lng: pickedLng, location: pickedLocation }) => {
                      setForm(prev => ({
                        ...prev,
                        lat: pickedLat,
                        lng: pickedLng,
                        gpsAccuracy: null,
                        location: pickedLocation
                      }))
                    }}
                  />
                </div>

                {/* 3. Descripción con contador */}
                <div className="pdf-input-group">
                  <div className="input-label-row">
                    <label>3. Descripción breve de la situación *</label>
                    <span className={`char-counter ${form.description.length > 450 ? 'near-limit' : ''}`}>
                      {form.description.length} / {MAX_DESC_LENGTH} caracteres
                    </span>
                  </div>
                  <textarea
                    name="description"
                    rows="3"
                    maxLength={MAX_DESC_LENGTH}
                    value={form.description}
                    onChange={handleChange}                    required
                  />
                </div>

                {/* 4. Fotografías Múltiples con Drag & Drop (Hasta 3) */}
                <div className="pdf-input-group">
                  <div className="input-label-row">
                    <label>4. Evidencia fotográfica de apoyo (hasta {MAX_PHOTOS} fotos)</label>
                    <span className="photos-counter-tag">
                      {form.photos.length} de {MAX_PHOTOS} cargadas
                    </span>
                  </div>

                  {form.photos.length < MAX_PHOTOS && (
                    <div
                      className={`dropzone-box ${isDragging ? 'dragging' : ''}`}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                    >
                      <label className="dropzone-label">
                        <UploadCloud size={30} className="dropzone-icon text-blue" />
                        <strong>Arrastra una o varias fotos o haz clic para explorar</strong>
                        <span className="dropzone-hint">Formatos JPG, PNG o WebP (JPG de hasta 5 MB)</span>
                        <input
                          type="file"
                          accept="image/*,.heic,.heif,.avif,.bmp,.tif,.tiff,.svg"
                          multiple
                          style={{ display: 'none' }}
                          onChange={handlePhotoSelect}
                        />
                      </label>
                    </div>
                  )}

                  {/* Galería de miniaturas adjuntas */}
                  {form.photos.length > 0 && (
                    <div className="photos-gallery-grid">
                      {form.photos.map((p, idx) => (
                        <div key={p.id} className="photo-card-item">
                          <img src={p.preview} alt={`Evidencia #${idx + 1}`} />
                          <div className="photo-card-overlay">
                            <span className="photo-badge-idx">#{idx + 1}</span>
                            <span className="photo-card-name" title={p.name}>{p.name}</span>
                            <span className="photo-card-size">{p.sizeKb} KB</span>
                            <button
                              type="button"
                              className="btn-trash-photo"
                              onClick={() => handleRemovePhoto(p.id)}
                              title="Eliminar esta fotografía"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5. Video de Evidencia (Opcional) */}
                <div className="pdf-input-group">
                  <div className="input-label-row">
                    <label>
                      <Film size={15} className="inline-icon text-blue" /> Video de evidencia (opcional)
                    </label>
                  </div>

                  {!form.video ? (
                    <div className="video-attach-simple">
                      <label className="btn-attach-video-label">
                        <Video size={16} className="inline-icon text-blue" />
                        <span>Adjuntar video de evidencia (MP4, WebM o MOV)</span>
                        <input
                          type="file"
                          accept="video/*,.mkv,.avi,.3gp,.wmv,.flv,.mpeg,.mpg,.ogv"
                          style={{ display: 'none' }}
                          onChange={handleVideoSelect}
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="video-attached-card">
                      <video
                        src={form.video.preview}
                        controls
                        playsInline
                        className="attached-video-preview"
                      />
                      <div className="video-attached-footer">
                        <span className="video-attached-name">📹 {form.video.name} ({form.video.sizeMb} MB)</span>
                        <button
                          type="button"
                          className="btn-remove-attached-video"
                          onClick={handleRemoveVideo}
                        >
                          <Trash2 size={13} /> Quitar video
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Modo Anónimo Protegido */}
                <div className="anon-card-toggle">
                  <div className="anon-toggle-info">
                    <input
                      type="checkbox"
                      id="isAnonymous"
                      name="isAnonymous"
                      checked={form.isAnonymous}
                      onChange={handleChange}
                    />
                    <label htmlFor="isAnonymous">
                      <strong>Reporte Anónimo (Protección de Identidad)</strong>
                      <span>Oculta tu nombre de usuario para reportes de seguridad ciudadana o venta de drogas.</span>
                    </label>
                  </div>
                  <span className="anon-shield-icon">
                    <ShieldCheck size={24} className="text-blue" />
                  </span>
                </div>

                {/* Checkbox de confirmación */}
                <div className="pdf-checkbox-row">
                  <input
                    type="checkbox"
                    id="confirmed"
                    name="confirmed"
                    checked={form.confirmed}
                    onChange={handleChange}
                    required
                  />
                  <label htmlFor="confirmed">
                    Certifico que la información provista es fidedigna y refleja un suceso real en mi comunidad.
                  </label>
                </div>

                {/* Botón de envío */}
                <button type="submit" className="btn-submit-pdf">
                  Enviar Notificación de Incidente
                </button>
              </div>
            </form>

            {/* Columna Derecha: Previsualización en Vivo */}
            <aside className="report-preview-column">
              <div className="preview-sticky-box">
                <span className="preview-badge">
                  <FileText size={12} className="inline-icon" /> Previsualización en Vivo
                </span>
                <div className="preview-header-meta">
                  <h3>{form.category}</h3>
                  <span
                    className="preview-urgency-chip"
                    style={{
                      backgroundColor:
                        form.urgency === 'Alta' ? '#fee2e2' :
                        form.urgency === 'Media' ? '#fef3c7' : '#dcfce7',
                      color:
                        form.urgency === 'Alta' ? '#dc2626' :
                        form.urgency === 'Media' ? '#d97706' : '#15803d'
                    }}
                  >
                    Urgencia: {form.urgency}
                  </span>
                </div>

                <div className="preview-metadata">
                  <div className="preview-meta-row">
                    <Calendar size={13} className="inline-icon" /> <strong>Fecha/Hora:</strong>
                    <span>{form.dateTime}</span>
                  </div>
                  <div className="preview-meta-row">
                    <MapPin size={13} className="inline-icon" /> <strong>Lugar:</strong>
                    <span>{form.location}</span>
                  </div>
                  {form.lat && form.lng && (
                    <div className="preview-meta-row">
                      <Crosshair size={13} className="inline-icon" /> <strong>GPS:</strong>
                      <span>{Number(form.lat).toFixed(4)}, {Number(form.lng).toFixed(4)} {form.gpsAccuracy ? `(±${form.gpsAccuracy}m)` : ''}</span>
                    </div>
                  )}
                  <div className="preview-meta-row">
                    <ShieldCheck size={13} className="inline-icon" /> <strong>Modalidad:</strong>
                    <span>{form.isAnonymous ? 'Anónimo (Protegido)' : 'Público'}</span>
                  </div>
                </div>

                <div className="preview-desc-box">
                  <strong>Detalle provisto:</strong>
                  <p>{form.description}</p>
                </div>

                {/* Galería en previsualización */}
                {form.photos.length > 0 && (
                  <div className="preview-thumbnail-box">
                    <strong>Evidencia adjunta ({form.photos.length} de {MAX_PHOTOS}):</strong>
                    <div className="preview-photos-strip">
                      {form.photos.map((p, idx) => (
                        <div key={p.id} className="preview-photo-thumb">
                          <img src={p.preview} alt={`Foto #${idx + 1}`} />
                          <span>#{idx + 1}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="preview-dispatch-info">
                  <strong>Despacho Institucional:</strong>
                  <p>Al confirmar, este reporte se transmitirá a la Municipalidad y al panel de control de cuadrillas de la zona.</p>
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
