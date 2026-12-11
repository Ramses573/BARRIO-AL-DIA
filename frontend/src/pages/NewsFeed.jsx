import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import * as signalR from '@microsoft/signalr'
import {
  Newspaper,
  AlertTriangle,
  MapPin,
  Calendar,
  Building2,
  Filter,
  CheckCircle2,
  Flame,
  Droplets,
  Construction,
  Zap,
  Radio,
  PlusCircle,
  X,
  Navigation,
  Trash2,
  Check,
  ExternalLink,
  Globe,
  Megaphone
} from 'lucide-react'
import {
  fetchNewsFromApi,
  getNews,
  createNews,
  deleteNews,
  fetchPendingNews,
  approveNews,
  fetchExternalNews,
  reactToNews
} from '../services/newsService'
import { isAuthenticated, isOfficialUser, getCurrentOfficial } from '../services/authService'
import { resolveIncidentPhotoUrl } from '../services/incidentService'
import { useToast } from '../components/Toast'
import './NewsFeed.css'

const REACTION_OPTIONS = [
  { type: 'useful', emoji: '👍', label: 'Útil' },
  { type: 'affects', emoji: '⚠️', label: 'Me afecta' },
  { type: 'thanks', emoji: '🙏', label: 'Gracias' }
]

export default function NewsFeed() {
  const navigate = useNavigate()
  const { addToast } = useToast()
  const isAuth = isAuthenticated()
  const isAdmin = isOfficialUser()
  const currentUser = isAuth ? getCurrentOfficial() : null

  const handleReaction = async (e, articleId, reactionType) => {
    e.stopPropagation()
    if (!isAuth) {
      addToast('Inicia sesión para reaccionar a las noticias.', 'info')
      return
    }
    if (isAdmin) {
      addToast('Solo los vecinos pueden reaccionar; como administrador visualizas el conteo ciudadano.', 'info')
      return
    }
    try {
      const res = await reactToNews(articleId, reactionType)
      setNews(prev => prev.map(n => n.id === articleId
        ? { ...n, reactions: res.reactions, userReaction: res.userReaction }
        : n))
      setSelectedArticle(prev => (prev && prev.id === articleId
        ? { ...prev, reactions: res.reactions, userReaction: res.userReaction }
        : prev))
    } catch (err) {
      addToast(err?.message || 'No se pudo guardar tu reacción.', 'error')
    }
  }
  const [news, setNews] = useState(getNews())
  const [pendingNews, setPendingNews] = useState([])
  const [externalNews, setExternalNews] = useState([])
  const [feedTab, setFeedTab] = useState('cantonal') // 'cantonal' | 'prensa'
  const [loadingExternal, setLoadingExternal] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [selectedCanton, setSelectedCanton] = useState('todos')
  const [selectedCategory, setSelectedCategory] = useState('todos')
  const [urgentOnly, setUrgentOnly] = useState(false)
  const [selectedArticle, setSelectedArticle] = useState(null)

  // Modal de publicación (solo administradores)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [creatingNews, setCreatingNews] = useState(false)
  const [createError, setCreateError] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newCanton, setNewCanton] = useState('Cartago')
  const [newCategory, setNewCategory] = useState('Comunitario')
  const [newSummary, setNewSummary] = useState('')
  const [newContent, setNewContent] = useState('')
  const [newOfficialLink, setNewOfficialLink] = useState('')
  const [newIsUrgent, setNewIsUrgent] = useState(false)

  const loadNews = useCallback(async () => {
    try {
      const data = await fetchNewsFromApi({
        canton: selectedCanton,
        category: selectedCategory,
        urgentOnly
      })
      if (Array.isArray(data)) {
        setNews(data)
      }
      if (isAdmin) {
        const pending = await fetchPendingNews()
        setPendingNews(pending)
      }
    } catch {
      // Fallback a caché
    } finally {
      setIsLoading(false)
    }
  }, [selectedCanton, selectedCategory, urgentOnly, isAdmin])

  const loadExternal = useCallback(async () => {
    setLoadingExternal(true)
    try {
      const items = await fetchExternalNews(selectedCanton)
      setExternalNews(items)
    } finally {
      setLoadingExternal(false)
    }
  }, [selectedCanton])

  useEffect(() => {
    if (feedTab === 'prensa') {
      loadExternal()
    }
  }, [feedTab, loadExternal])

  useEffect(() => {
    loadNews()

    let connection = null
    try {
      const envApi = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL
      const hubUrl = envApi
        ? `${envApi.replace(/\/api\/?$/, '')}/chatHub`
        : (typeof window !== 'undefined' && (window.location?.protocol === 'https:' || window.location?.port === '3000'))
          ? '/chatHub'
          : (typeof window !== 'undefined' && window.location.hostname && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1')
            ? `http://${window.location.hostname}:5000/chatHub`
            : 'http://localhost:5000/chatHub'

      connection = new signalR.HubConnectionBuilder()
        .withUrl(hubUrl)
        .withAutomaticReconnect([0, 1000, 2000, 5000])
        .build()

      connection.on('NewsUpdated', () => {
        loadNews()
      })

      connection.start().catch(() => {})
    } catch {
      // Silencioso
    }

    return () => {
      if (connection) {
        connection.stop()
      }
    }
  }, [loadNews])

  const getCategoryIcon = (cat) => {
    switch (cat) {
      case 'Vial': return <Construction size={14} className="text-amber" />
      case 'Agua y Alcantarillado': return <Droplets size={14} className="text-blue" />
      case 'Alerta CNE': return <AlertTriangle size={14} className="text-red" />
      case 'Electricidad': return <Zap size={14} className="text-purple" />
      default: return <Radio size={14} className="text-green" />
    }
  }

  return (
    <div className="news-page-wrapper">
      <div className="news-container">

        {/* Encabezado */}
        <header className="news-header">
          <div className="news-badge">
            <Radio size={13} className="inline-icon" /> COMUNICADOS OFICIALES Y ALERTAS CANTONALES
          </div>
          <h1>Boletín Cantonal en Tiempo Real</h1>
          <p className="news-subtitle">
            Avisos de obras viales, cortes programados de agua, alertas meteorológicas y comunicados oficiales de las Municipalidades de Cartago, Turrialba y Tarrazú.
          </p>

          {/* Filtros */}
          <div className="news-filters-bar">
            <div className="filter-group">
              <label htmlFor="canton-filter">
                <MapPin size={13} className="inline-icon text-blue" /> Cantón:
              </label>
              <select
                id="canton-filter"
                value={selectedCanton}
                onChange={(e) => setSelectedCanton(e.target.value)}
                className="news-select"
              >
                <option value="todos">Todos los cantones</option>
                <option value="Cartago">Cartago</option>
                <option value="Turrialba">Turrialba</option>
                <option value="Tarrazú">Tarrazú</option>
              </select>
            </div>

            {feedTab === 'cantonal' && (
              <>
                <div className="filter-group">
                  <label htmlFor="cat-filter">
                    <Filter size={13} className="inline-icon text-blue" /> Categoría:
                  </label>
                  <select
                    id="cat-filter"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="news-select"
                  >
                    <option value="todos">Todas las categorías</option>
                    <option value="Vial">Obras Viales / Cierres</option>
                    <option value="Agua y Alcantarillado">Agua y Acueductos</option>
                    <option value="Alerta CNE">Alertas y Emergencias CNE</option>
                    <option value="Electricidad">Alumbrado y Electricidad</option>
                    <option value="Comunitario">Gestión Comunitaria</option>
                  </select>
                </div>

                <label className="checkbox-urgent-label">
                  <input
                    type="checkbox"
                    checked={urgentOnly}
                    onChange={(e) => setUrgentOnly(e.target.checked)}
                  />
                  <span>Solo avisos urgentes</span>
                </label>
              </>
            )}

            {isAuth && (
              <button
                type="button"
                className="btn-modal-map-link"
                style={{ marginLeft: 'auto', padding: '0.55rem 1rem', fontSize: '0.84rem' }}
                onClick={() => {
                  setCreateError('')
                  setShowCreateModal(true)
                }}
              >
                <PlusCircle size={15} className="inline-icon" /> {isAdmin ? 'Publicar Noticia' : 'Proponer Noticia'}
              </button>
            )}
          </div>

          {/* Selector Boletín Cantonal vs Prensa Local (RSS) */}
          <div className="news-feed-tabs" role="tablist" aria-label="Tipo de noticias">
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'cantonal'}
              className={`news-feed-tab ${feedTab === 'cantonal' ? 'is-active' : ''}`}
              onClick={() => setFeedTab('cantonal')}
            >
              <span className="news-feed-tab-icon">
                <Megaphone size={15} strokeWidth={2.3} />
              </span>
              <span>Boletín Cantonal</span>
              <span className="news-feed-tab-badge">{news.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'prensa'}
              className={`news-feed-tab ${feedTab === 'prensa' ? 'is-active' : ''}`}
              onClick={() => setFeedTab('prensa')}
            >
              <span className="news-feed-tab-icon">
                <Globe size={15} strokeWidth={2.3} />
              </span>
              <span>Prensa Local (CR)</span>
              {externalNews.length > 0 && (
                <span className="news-feed-tab-badge">{externalNews.length}</span>
              )}
            </button>
          </div>
        </header>

        {/* Bandeja de Moderación (Solo Administradores) */}
        {isAdmin && pendingNews.length > 0 && feedTab === 'cantonal' && (
          <section style={{
            background: 'var(--bg-card)',
            border: '1.5px solid #f59e0b',
            borderRadius: '14px',
            padding: '1rem 1.25rem',
            marginBottom: '1.25rem',
            boxShadow: 'var(--shadow-sm)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <strong style={{ color: '#d97706', fontSize: '0.95rem' }}>
                🛡️ Noticias Vecinales Pendientes de Aprobación ({pendingNews.length})
              </strong>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {pendingNews.map((p) => (
                <div
                  key={`pending-${p.id}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.85rem',
                    flexWrap: 'wrap',
                    padding: '0.75rem 0.9rem',
                    borderRadius: '10px',
                    background: 'var(--bg-page)',
                    border: '1px solid var(--border-color)'
                  }}
                >
                  <div style={{ flex: 1, minWidth: '220px' }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.92rem' }}>{p.title}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                      {p.authorEntity} • {p.canton} • {p.category}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-main)', marginTop: '0.25rem' }}>{p.content}</div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem' }}>
                    <button
                      type="button"
                      className="btn-modal-map-link"
                      style={{ background: '#10b981', padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
                      onClick={async () => {
                        try {
                          await approveNews(p.id)
                          addToast('Noticia vecinal aprobada y publicada.', 'success')
                          loadNews()
                        } catch {
                          addToast('No se pudo aprobar la noticia.', 'error')
                        }
                      }}
                    >
                      <Check size={14} /> Aprobar
                    </button>
                    <button
                      type="button"
                      className="btn-modal-map-link"
                      style={{ background: '#dc2626', padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
                      onClick={async () => {
                        try {
                          await deleteNews(p.id)
                          addToast('Noticia rechazada y eliminada.', 'info')
                          loadNews()
                        } catch {
                          addToast('No se pudo rechazar la noticia.', 'error')
                        }
                      }}
                    >
                      <Trash2 size={14} /> Rechazar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {feedTab === 'prensa' ? (
          <div className="news-grid">
            {loadingExternal ? (
              [1, 2, 3].map((n) => (
                <div key={`ext-skel-${n}`} className="skeleton-card" aria-hidden="true">
                  <div className="skeleton-line skeleton-line--title skeleton-shimmer" />
                  <div className="skeleton-line skeleton-shimmer" />
                  <div className="skeleton-line skeleton-line--short skeleton-shimmer" />
                </div>
              ))
            ) : externalNews.length === 0 ? (
              <div className="news-empty-card">
                <Globe size={36} className="text-muted" />
                <h3>Sin noticias externas disponibles</h3>
                <p>Intenta de nuevo en unos momentos o cambia el filtro de cantón.</p>
              </div>
            ) : (
              externalNews.map((ext) => (
                <article
                  key={ext.id}
                  className="news-card news-card--press"
                  onClick={() => window.open(ext.link, '_blank', 'noopener,noreferrer')}
                >
                  <div className="news-card-body-content">
                    <div className="news-card-header">
                      <div className="news-tags-row">
                        <span className="news-canton-chip">
                          <MapPin size={11} /> {ext.canton}
                        </span>
                        <span className="news-source-chip" title={ext.source}>
                          <Globe size={11} />
                          <span className="news-source-label">{ext.source}</span>
                        </span>
                      </div>
                      <span className="news-date">
                        <Calendar size={12} className="inline-icon" />{' '}
                        {new Date(ext.publishedAt).toLocaleDateString('es-CR', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </span>
                    </div>

                    <h3 className="news-title news-press-title">{ext.title}</h3>
                    {ext.summary && ext.summary.trim() !== '' ? (
                      <p className="news-summary news-press-summary">{ext.summary}</p>
                    ) : (
                      <div className="news-press-spacer" />
                    )}

                    <div className="news-card-footer">
                      <span className="news-author">
                        <Newspaper size={13} className="inline-icon text-blue" />
                        <span>Prensa Nacional CR</span>
                      </span>
                      <span className="btn-press-read">
                        Leer nota <ExternalLink size={12} />
                      </span>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        ) : (
        /* Listado de Noticias */
        <div className="news-grid">
          {isLoading && news.length === 0 ? (
            [1, 2, 3].map((n) => (
              <div key={n} className="skeleton-card" aria-hidden="true">
                <div className="skeleton-media skeleton-shimmer" />
                <div className="skeleton-pills-row">
                  <div className="skeleton-pill skeleton-shimmer" />
                  <div className="skeleton-pill skeleton-shimmer" />
                </div>
                <div className="skeleton-line skeleton-line--title skeleton-shimmer" />
                <div className="skeleton-line skeleton-shimmer" />
                <div className="skeleton-line skeleton-line--short skeleton-shimmer" />
              </div>
            ))
          ) : news.length === 0 ? (
            <div className="news-empty-card">
              <Newspaper size={36} className="text-muted" />
              <h3>No hay avisos para los filtros seleccionados</h3>
              <p>Probá cambiando de cantón o categoría para ver comunicados recientes.</p>
            </div>
          ) : (
            news.map((item) => (
              <article
                key={item.id}
                className={`news-card ${item.isUrgent ? 'urgent-border' : ''}`}
                onClick={() => setSelectedArticle(item)}
              >
                {/* Imagen Preview Thumbnail */}
                {item.imageUrl && (
                  <div className="news-card-media-banner">
                    <img
                      src={resolveIncidentPhotoUrl(item.imageUrl)}
                      alt={item.title}
                      className="news-card-media-img"
                      loading="lazy"
                      onError={(e) => {
                        e.target.style.display = 'none'
                      }}
                    />
                  </div>
                )}

                <div className="news-card-body-content">
                  <div className="news-card-header">
                    <div className="news-tags-row">
                      <span className="news-canton-chip">
                        <MapPin size={11} /> {item.canton}
                      </span>
                      <span className="news-category-chip">
                        {getCategoryIcon(item.category)} {item.category}
                      </span>
                      {item.isUrgent && (
                        <span className="news-urgent-chip">
                          <Flame size={12} /> URGENTE
                        </span>
                      )}
                    </div>
                    <span className="news-date">
                      <Calendar size={12} className="inline-icon" />{' '}
                      {new Date(item.publishedAt).toLocaleDateString('es-CR', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric'
                      })}
                    </span>
                  </div>

                  <h3 className="news-title">{item.title}</h3>
                  <p className="news-summary">{item.summary}</p>

                  <div className="news-reactions-row" onClick={(e) => e.stopPropagation()}>
                    {REACTION_OPTIONS.map((opt) => {
                      const count = item.reactions?.[opt.type] || 0
                      const active = item.userReaction === opt.type
                      return (
                        <button
                          key={`${item.id}-${opt.type}`}
                          type="button"
                          className={`news-reaction-pill ${active ? 'is-active' : ''}`}
                          onClick={(e) => handleReaction(e, item.id, opt.type)}
                          title={opt.label}
                        >
                          <span>{opt.emoji}</span>
                          <span>{opt.label}</span>
                          {count > 0 && <strong className="news-reaction-count">{count}</strong>}
                        </button>
                      )
                    })}
                  </div>

                  <div className="news-card-footer">
                    <div className="news-author">
                      <Building2 size={13} className="inline-icon text-blue" />
                      <span>{item.authorEntity}</span>
                    </div>

                    <div className="news-card-actions">
                      <button
                        type="button"
                        className="btn-news-map-shortcut"
                        title="Ver en el mapa en tiempo real"
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(`/map?lat=${item.lat || 9.8644}&lng=${item.lng || -83.9194}&title=${encodeURIComponent(item.title)}`)
                        }}
                      >
                        <Navigation size={12} className="inline-icon" /> Ver en mapa
                      </button>
                      <button type="button" className="btn-read-more">
                        Detalles →
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
        )}

        {/* Modal de Lectura de Comunicado Completo */}
        {selectedArticle && (
          <div className="news-modal-backdrop" onClick={() => setSelectedArticle(null)}>
            <div className="news-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="news-modal-header">
                <div className="news-modal-badges">
                  <span className="news-canton-chip">
                    <MapPin size={12} /> {selectedArticle.canton}
                  </span>
                  <span className="news-category-chip">
                    {getCategoryIcon(selectedArticle.category)} {selectedArticle.category}
                  </span>
                  {selectedArticle.isUrgent && (
                    <span className="news-urgent-chip">
                      <Flame size={12} /> ALERTA URGENTE
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-close-news-modal"
                  onClick={() => setSelectedArticle(null)}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Video de la Noticia (Únicamente si fue cargado un archivo real) */}
              {selectedArticle.videoUrl && (
                <div className="news-modal-media-frame">
                  <video
                    src={selectedArticle.videoUrl}
                    controls
                    playsInline
                    className="news-modal-photo-img"
                    style={{ width: '100%', maxHeight: '280px', borderRadius: '10px' }}
                  />
                </div>
              )}

              {/* Fotografía de la Noticia en Alta Resolución */}
              {!selectedArticle.videoUrl && selectedArticle.imageUrl && (
                <div className="news-modal-media-frame">
                  <img
                    src={resolveIncidentPhotoUrl(selectedArticle.imageUrl)}
                    alt={selectedArticle.title}
                    className="news-modal-photo-img"
                    onError={(e) => {
                      e.target.style.display = 'none'
                    }}
                  />
                </div>
              )}

              <h2>{selectedArticle.title}</h2>

              <div className="news-modal-meta">
                <span>
                  <Building2 size={13} className="inline-icon text-blue" /> Emisor:{' '}
                  <strong>{selectedArticle.authorEntity}</strong>
                </span>
                <span>
                  <Calendar size={13} className="inline-icon text-blue" /> Publicado:{' '}
                  {new Date(selectedArticle.publishedAt).toLocaleString('es-CR')}
                </span>
              </div>

              <div className="news-modal-body">
                <p>{selectedArticle.content}</p>
              </div>

              <div className="news-reactions-row" style={{ marginTop: '0.5rem' }}>
                {REACTION_OPTIONS.map((opt) => {
                  const count = selectedArticle.reactions?.[opt.type] || 0
                  const active = selectedArticle.userReaction === opt.type
                  return (
                    <button
                      key={`modal-${selectedArticle.id}-${opt.type}`}
                      type="button"
                      className={`news-reaction-pill ${active ? 'is-active' : ''}`}
                      onClick={(e) => handleReaction(e, selectedArticle.id, opt.type)}
                    >
                      <span>{opt.emoji}</span>
                      <span>{opt.label}</span>
                      {count > 0 && <strong className="news-reaction-count">{count}</strong>}
                    </button>
                  )
                })}
              </div>

              {/* Botón de Navegación Directa al Mapa */}
              <div className="news-modal-cta-row" style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-modal-map-link"
                  onClick={() => {
                    navigate(`/map?lat=${selectedArticle.lat || 9.8644}&lng=${selectedArticle.lng || -83.9194}&title=${encodeURIComponent(selectedArticle.title)}`)
                  }}
                >
                  <Navigation size={15} className="inline-icon" /> Ver punto exacto en el Mapa en Tiempo Real
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    style={{
                      background: '#dc2626',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.65rem 1rem',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem'
                    }}
                    onClick={async () => {
                      try {
                        await deleteNews(selectedArticle.id)
                        setSelectedArticle(null)
                        loadNews()
                      } catch {
                        // Ignorar
                      }
                    }}
                  >
                    <Trash2 size={15} /> Eliminar Noticia
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Modal Publicar / Proponer Noticia */}
        {showCreateModal && isAuth && (
          <div className="news-modal-overlay" onClick={() => setShowCreateModal(false)}>
            <div className="news-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '580px' }}>
              <button
                type="button"
                className="news-modal-close"
                onClick={() => setShowCreateModal(false)}
                aria-label="Cerrar"
              >
                <X size={20} />
              </button>
              <h2 style={{ marginTop: 0 }}>
                {isAdmin ? 'Publicar Noticia / Comunicado Oficial' : 'Proponer Noticia Vecinal'}
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', marginTop: '-0.35rem', marginBottom: '1rem' }}>
                Emisor: <strong>{isAdmin ? (currentUser?.entity || `Municipalidad de ${newCanton}`) : `Aporte Vecinal • ${currentUser?.fullName || currentUser?.username}`}</strong>
                {!isAdmin && ' — Se publicará cuando un administrador la apruebe.'}
              </p>

              {createError && (
                <div style={{ background: 'rgba(220,38,38,0.12)', color: '#ef4444', padding: '0.6rem 0.85rem', borderRadius: 8, marginBottom: '0.85rem', fontSize: '0.85rem', fontWeight: 600 }}>
                  {createError}
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (!newTitle.trim() || !newContent.trim()) {
                    setCreateError('Título y contenido son obligatorios.')
                    return
                  }
                  setCreatingNews(true)
                  setCreateError('')
                  try {
                    await createNews({
                      title: newTitle.trim(),
                      summary: newSummary.trim() || newTitle.trim(),
                      content: newContent.trim(),
                      category: newCategory,
                      canton: newCanton,
                      district: 'Todo el cantón',
                      authorEntity: isAdmin
                        ? (currentUser?.entity || `Municipalidad de ${newCanton}`)
                        : `Aporte Vecinal • ${currentUser?.fullName || currentUser?.username}`,
                      isUrgent: isAdmin ? newIsUrgent : false,
                      officialLink: newOfficialLink.trim() || null
                    })
                    setNewTitle('')
                    setNewSummary('')
                    setNewContent('')
                    setNewOfficialLink('')
                    setNewIsUrgent(false)
                    setShowCreateModal(false)
                    addToast(
                      isAdmin
                        ? 'Comunicado publicado en vivo.'
                        : 'Tu aporte vecinal fue enviado y espera aprobación del administrador.',
                      'success'
                    )
                    loadNews()
                  } catch (err) {
                    setCreateError(err?.message || 'Error al publicar la noticia.')
                  } finally {
                    setCreatingNews(false)
                  }
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
              >
                <div className="filter-group" style={{ width: '100%' }}>
                  <label htmlFor="news-new-title">Título del Comunicado *</label>
                  <input
                    id="news-new-title"
                    type="text"
                    className="news-select"
                    style={{ width: '100%' }}
                    placeholder="Ej: Cierre temporal de vía en centro de Cartago"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    maxLength={200}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.75rem' }}>
                  <div className="filter-group">
                    <label htmlFor="news-new-canton">Cantón *</label>
                    <select
                      id="news-new-canton"
                      className="news-select"
                      style={{ width: '100%' }}
                      value={newCanton}
                      onChange={(e) => setNewCanton(e.target.value)}
                      required
                    >
                      <option value="Cartago">Cartago</option>
                      <option value="Turrialba">Turrialba</option>
                      <option value="Tarrazú">Tarrazú</option>
                    </select>
                  </div>
                  <div className="filter-group">
                    <label htmlFor="news-new-category">Categoría *</label>
                    <select
                      id="news-new-category"
                      className="news-select"
                      style={{ width: '100%' }}
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      required
                    >
                      <option value="Comunitario">Gestión Comunitaria</option>
                      <option value="Vial">Obras Viales / Cierres</option>
                      <option value="Agua y Alcantarillado">Agua y Acueductos</option>
                      <option value="Alerta CNE">Alertas y Emergencias CNE</option>
                      <option value="Electricidad">Alumbrado y Electricidad</option>
                    </select>
                  </div>
                </div>

                <div className="filter-group" style={{ width: '100%' }}>
                  <label htmlFor="news-new-summary">Resumen corto (opcional)</label>
                  <input
                    id="news-new-summary"
                    type="text"
                    className="news-select"
                    style={{ width: '100%' }}
                    placeholder="Breve resumen visible en la tarjeta"
                    value={newSummary}
                    onChange={(e) => setNewSummary(e.target.value)}
                    maxLength={500}
                  />
                </div>

                <div className="filter-group" style={{ width: '100%' }}>
                  <label htmlFor="news-new-content">Contenido completo *</label>
                  <textarea
                    id="news-new-content"
                    className="news-select"
                    style={{ width: '100%', minHeight: '95px', resize: 'vertical' }}
                    placeholder="Detalle fechas, horarios, rutas alternas o indicaciones oficiales..."
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    required
                  />
                </div>

                <div className="filter-group" style={{ width: '100%' }}>
                  <label htmlFor="news-new-link">Enlace oficial (opcional)</label>
                  <input
                    id="news-new-link"
                    type="url"
                    className="news-select"
                    style={{ width: '100%' }}
                    placeholder="https://..."
                    value={newOfficialLink}
                    onChange={(e) => setNewOfficialLink(e.target.value)}
                  />
                </div>

                {isAdmin && (
                  <label className="checkbox-urgent-label" style={{ alignSelf: 'flex-start' }}>
                    <input
                      type="checkbox"
                      checked={newIsUrgent}
                      onChange={(e) => setNewIsUrgent(e.target.checked)}
                    />
                    <span>Marcar como aviso URGENTE</span>
                  </label>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.35rem' }}>
                  <button
                    type="button"
                    className="news-select"
                    onClick={() => setShowCreateModal(false)}
                    disabled={creatingNews}
                    style={{ cursor: 'pointer', fontWeight: 600 }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="btn-modal-map-link"
                    disabled={creatingNews}
                  >
                    <PlusCircle size={15} className="inline-icon" /> {creatingNews ? 'Publicando...' : 'Publicar Comunicado'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
