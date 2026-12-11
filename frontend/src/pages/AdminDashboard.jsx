import React, { useState, useEffect } from 'react'
import {
  Building2,
  ClipboardList,
  Clock,
  Wrench,
  CheckCircle2,
  TrendingUp,
  Filter,
  Printer,
  Download,
  FileText,
  Edit3,
  MapPin,
  AlertCircle,
  BarChart3,
  UserCheck,
  LogOut,
  Search,
  Trash2,
  Newspaper
} from 'lucide-react'
import { getIncidents, updateIncidentStatus, fetchIncidentsFromApi, wipeIncidents } from '../services/incidentService'
import { createNews } from '../services/newsService'
import { getCurrentOfficial } from '../services/authService'
import { subscribeToHubEvent } from '../utils/signalRHelper'
import { useToast } from '../components/Toast'
import AuditReportModal from '../components/AuditReportModal'
import './AdminDashboard.css'

export default function AdminDashboard() {
  const [incidents, setIncidents] = useState([])
  const [selectedEntity, setSelectedEntity] = useState('todas')
  const [selectedCanton, setSelectedCanton] = useState('todos')
  const [selectedStatus, setSelectedStatus] = useState('todos')
  const [searchTable, setSearchTable] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [institutionalNoteText, setInstitutionalNoteText] = useState('')
  const [showAuditModal, setShowAuditModal] = useState(false)
  const [showWipeModal, setShowWipeModal] = useState(false)
  const [activeOfficial] = useState(() => getCurrentOfficial())

  const { addToast } = useToast()

  const [isLoading, setIsLoading] = useState(true)
  const [publishingNewsId, setPublishingNewsId] = useState(null)

  const handlePublishAsNews = async (item) => {
    if (!item || publishingNewsId) return
    setPublishingNewsId(item.id)
    try {
      const loc = (item.location || '').toLowerCase()
      const canton = loc.includes('turrialba')
        ? 'Turrialba'
        : (loc.includes('tarrazú') || loc.includes('tarrazu') || loc.includes('marcos'))
          ? 'Tarrazú'
          : 'Cartago'

      let category = 'Comunitario'
      if (item.category === 'Inundación' || item.category === 'Incendio') category = 'Alerta CNE'
      else if (item.category === 'Poste sin luz') category = 'Electricidad'
      else if (item.category === 'Calles dañadas' || item.category === 'Accidente') category = 'Vial'

      await createNews({
        title: item.title,
        summary: `${item.ticketCode ? `[${item.ticketCode}] ` : ''}${item.location || ''}`.trim(),
        content: `${item.description || item.title}${item.institutionalNote ? `\n\nNota municipal: ${item.institutionalNote}` : ''}`,
        category,
        canton,
        district: item.location || '',
        authorEntity: selectedEntity !== 'todas'
          ? selectedEntity
          : (activeOfficial?.entity || `Municipalidad de ${canton}`),
        isUrgent: item.urgency === 'Riesgo Alto' || item.urgency === 'Alta',
        imageUrl: item.image || item.photos?.[0]?.preview || item.photo || null,
        lat: item.lat,
        lng: item.lng
      })
      addToast('Reporte publicado como noticia en el Boletín Cantonal.', 'success')
    } catch (err) {
      addToast(err?.message || 'No se pudo publicar el reporte como noticia.', 'error')
    } finally {
      setPublishingNewsId(null)
    }
  }

  const reloadData = () => {
    fetchIncidentsFromApi()
      .then(data => {
        if (Array.isArray(data)) setIncidents(data)
      })
      .catch(() => {
        setIncidents(getIncidents())
      })
      .finally(() => setIsLoading(false))
  }

  const handleWipeData = () => {
    setShowWipeModal(true)
  }

  const confirmWipeData = async () => {
    setShowWipeModal(false)
    await wipeIncidents()
    reloadData()
    addToast('🧹 Barrido de datos ejecutado. Base de datos en 0 reportes.', 'info')
  }

  useEffect(() => {
    reloadData()
    return subscribeToHubEvent('IncidentsUpdated', reloadData)
  }, [])

  const handleEntityChange = (nextEntity) => {
    setSelectedEntity(nextEntity)
    if (nextEntity === 'todas') {
      setSelectedCanton('todos')
      addToast('Mostrando todas las dependencias y cantones', 'info')
    } else if (nextEntity.includes('Cartago - Servicios')) {
      setSelectedCanton('cartago')
      addToast('Filtrando reportes de Municipalidad de Cartago', 'info')
    } else if (nextEntity.includes('Turrialba')) {
      setSelectedCanton('turrialba')
      addToast('Filtrando reportes de Municipalidad de Turrialba', 'info')
    } else if (nextEntity.includes('Tarrazú')) {
      setSelectedCanton('tarrazu')
      addToast('Filtrando reportes de Municipalidad de Tarrazú', 'info')
    } else {
      setSelectedCanton('todos')
      addToast(`Dependencia activa: ${nextEntity}`, 'info')
    }
  }

  const handleStatusChange = (id, newStatus, currentNote = '') => {
    const target = incidents.find(i => i.id === id)
    if (target?.status === 'Resuelto' && newStatus !== 'Resuelto') {
      addToast('Este reporte ya fue resuelto y su estado no puede modificarse.', 'warning')
      return
    }
    const effectiveNote = currentNote || (
      selectedEntity !== 'todas' && newStatus === 'En atención'
        ? `Cuadrilla despachada por ${selectedEntity}.`
        : currentNote
    )
    updateIncidentStatus(id, newStatus, effectiveNote)
    reloadData()
    addToast(`Incidente #${id} actualizado a "${newStatus}"`, 'success')
  }

  const handleSaveNote = (id, currentStatus) => {
    if (!institutionalNoteText.trim()) return
    updateIncidentStatus(id, currentStatus, institutionalNoteText.trim())
    setEditingId(null)
    setInstitutionalNoteText('')
    reloadData()
    addToast(`Bitácora técnica actualizada para el reporte #${id}`, 'info')
  }

  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(incidents, null, 2))
    const downloadAnchor = document.createElement('a')
    downloadAnchor.setAttribute('href', dataStr)
    downloadAnchor.setAttribute('download', `barrio_al_dia_reporte_institucional_${new Date().toISOString().split('T')[0]}.json`)
    document.body.appendChild(downloadAnchor)
    downloadAnchor.click()
    downloadAnchor.remove()
    addToast('Reporte institucional descargado en formato JSON', 'success')
  }

  const handleExportCSV = () => {
    const headers = ['ID', 'Categoría', 'Título', 'Ubicación', 'Fecha', 'Prioridad', 'Estado', 'Bitácora Técnica']
    const rows = filtered.map(i => [
      i.id,
      `"${(i.category || '').replace(/"/g, '""')}"`,
      `"${(i.title || '').replace(/"/g, '""')}"`,
      `"${(i.location || '').replace(/"/g, '""')}"`,
      i.date || '',
      i.priority || 'Media',
      `"${(i.status || 'Pendiente').replace(/"/g, '""')}"`,
      `"${(i.institutionalNote || '').replace(/"/g, '""')}"`
    ])
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `despacho_cuadrillas_municipal_${new Date().toISOString().split('T')[0]}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    addToast(`Exportados ${filtered.length} reportes a CSV`, 'success')
  }

  const detectCantonKey = (inc) => {
    const l = (inc?.location || '').toLowerCase()
    if (l.includes('turrialba') || l.includes('el mora') || l.includes('la suiza')) return 'turrialba'
    if (l.includes('tarrazú') || l.includes('tarrazu') || l.includes('san marcos') || l.includes('marcos')) return 'tarrazu'
    if (l.includes('cartago') || l.includes('san blas') || l.includes('carmen') || l.includes('dique')) return 'cartago'

    const lat = Number(inc?.lat)
    const lng = Number(inc?.lng)
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      const centers = [
        { key: 'cartago', lat: 9.8644, lng: -83.9194 },
        { key: 'turrialba', lat: 9.9056, lng: -83.6836 },
        { key: 'tarrazu', lat: 9.6594, lng: -84.0222 }
      ]
      let nearest = centers[0]
      let minDist = Infinity
      for (const c of centers) {
        const d = (lat - c.lat) ** 2 + (lng - c.lng) ** 2
        if (d < minDist) {
          minDist = d
          nearest = c
        }
      }
      return nearest.key
    }

    const code = (inc?.ticketCode || '').toUpperCase()
    if (code.includes('-TURR-')) return 'turrialba'
    if (code.includes('-TARZ-')) return 'tarrazu'
    return 'cartago'
  }

  // Filter logic
  const filtered = incidents.filter(inc => {
    const locLower = (inc.location || '').toLowerCase()
    const titleLower = (inc.title || '').toLowerCase()
    const descLower = (inc.description || '').toLowerCase()
    const query = searchTable.toLowerCase().trim()

    const matchesSearch = query === '' ||
      titleLower.includes(query) ||
      locLower.includes(query) ||
      descLower.includes(query) ||
      String(inc.id) === query

    const cantonKey = detectCantonKey(inc)
    const matchesCanton = selectedCanton === 'todos' || selectedCanton === cantonKey

    const catLower = (inc.category || '').toLowerCase()
    const matchesEntity =
      selectedEntity === 'todas' ||
      selectedEntity.includes('Municipalidad') ||
      (selectedEntity.includes('Fuerza Pública') && (catLower.includes('insegur') || catLower.includes('accidente') || catLower.includes('incendio'))) ||
      (selectedEntity.includes('Cruz Roja') && (catLower.includes('accidente') || catLower.includes('inund') || catLower.includes('incendio'))) ||
      (selectedEntity.includes('Bomberos') && (catLower.includes('incendio') || catLower.includes('accidente') || catLower.includes('inund') || catLower.includes('poste')))

    const matchesStatus = selectedStatus === 'todos' || inc.status === selectedStatus
    return matchesSearch && matchesCanton && matchesEntity && matchesStatus
  })

  // Metrics
  const total = incidents.length
  const pending = incidents.filter(i => i.status === 'Pendiente').length
  const inProgress = incidents.filter(i => i.status === 'En atención' || i.status === 'En proceso').length
  const resolved = incidents.filter(i => i.status === 'Resuelto').length
  const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0

  // Distribución Cantonal para el gráfico analítico
  const cartagoCount = incidents.filter(i => detectCantonKey(i) === 'cartago').length
  const turrialbaCount = incidents.filter(i => detectCantonKey(i) === 'turrialba').length
  const tarrazuCount = incidents.filter(i => detectCantonKey(i) === 'tarrazu').length

  // Categorías de incidencias
  const categoryStats = [
    { name: 'Inundación', color: '#3182ce', count: incidents.filter(i => i.category === 'Inundación').length },
    { name: 'Accidente', color: '#e53e3e', count: incidents.filter(i => i.category === 'Accidente').length },
    { name: 'Poste sin luz', color: '#805ad5', count: incidents.filter(i => i.category === 'Poste sin luz').length },
    { name: 'Incendio', color: '#dd6b20', count: incidents.filter(i => i.category === 'Incendio').length },
    { name: 'Calles dañadas', color: '#d97706', count: incidents.filter(i => i.category === 'Calles dañadas').length },
    { name: 'Inseguridad', color: '#4f46e5', count: incidents.filter(i => i.category === 'Inseguridad').length }
  ]

  const getRoleColor = (role = '') => {
    const normalized = role.toLowerCase()
    if (normalized.includes('director') || normalized.includes('jefe') || normalized.includes('gerente')) return '#a855f7'
    if (normalized.includes('coordinador')) return '#0ea5e9'
    if (normalized.includes('inspector') || normalized.includes('infraestructura') || normalized.includes('vial')) return '#f59e0b'
    if (normalized.includes('emergencia') || normalized.includes('bombero') || normalized.includes('cruz roja')) return '#ef4444'
    if (normalized.includes('seguridad') || normalized.includes('polic')) return '#3b82f6'
    if (normalized.includes('técnico') || normalized.includes('tecnico') || normalized.includes('ingenier')) return '#10b981'
    return '#38bdf8'
  }

  const roleColor = getRoleColor(activeOfficial?.role)

  return (
    <div className="admin-container">
      {/* Barra de Funcionario Activo */}
      <div className="admin-official-bar">
        <div className="official-session-info">
          <span className="official-verified-pill">
            <span className="official-status-indicator" aria-hidden="true"></span>
            <UserCheck size={14} className="inline-icon" />
            <span>Funcionario Verificado</span>
          </span>
          <span className="official-identity-text">
            <strong>{activeOfficial?.fullName || activeOfficial?.name || 'Funcionario'}</strong>
            <span
              className="official-role-sep"
              style={{
                backgroundColor: roleColor,
                boxShadow: `0 0 0 3px ${roleColor}2e`
              }}
              aria-hidden="true"
            ></span>
            <span className="official-role-text">{activeOfficial?.role || 'Gestión Municipal'}</span>
          </span>
          <span className="official-entity-pill">
            {activeOfficial?.entity || 'Municipalidad'}
          </span>
        </div>
      </div>

      {/* Header Institucional */}
      <header className="admin-header">
        <div className="admin-header-main">
          <div className="admin-badge">Segmento 2 CUC • Operaciones Gubernamentales</div>
          <h1>Panel de Gestión Institucional y Municipal</h1>
          <p className="admin-subtitle">
            Consola de fiscalización, despacho de cuadrillas y respuesta a incidencias ciudadanas para Cartago y cantones asociados.
          </p>
        </div>

        <div className="admin-entity-selector">
          <label htmlFor="entity-select">
            <Building2 size={13} className="inline-icon" /> Dependencia Activa:
          </label>
          <select
            id="entity-select"
            value={selectedEntity}
            onChange={(e) => handleEntityChange(e.target.value)}
            className="entity-dropdown"
          >
            <option value="todas">Todas las Dependencias (Vista General)</option>
            <option value="Municipalidad de Cartago - Servicios Públicos">Municipalidad de Cartago (Servicios Públicos)</option>
            <option value="Municipalidad de Turrialba - Obras Comunales">Municipalidad de Turrialba (Obras Comunales)</option>
            <option value="Municipalidad de Tarrazú - Gestión Vial">Municipalidad de Tarrazú (Gestión Vial)</option>
            <option value="Fuerza Pública de Costa Rica - Delegación Cartago">Fuerza Pública CR (Delegación Cartago)</option>
            <option value="Cruz Roja Costarricense - Comité Auxiliar">Cruz Roja Costarricense (Comité Auxiliar)</option>
            <option value="Cuerpo de Bomberos de Costa Rica">Cuerpo de Bomberos de Costa Rica</option>
          </select>
        </div>
      </header>

      {/* KPI Cards */}
      <section className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="kpi-icon">
            <ClipboardList size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-value">{total}</span>
            <span className="kpi-label">Reportes Recibidos</span>
          </div>
        </div>

        <div className="admin-kpi-card kpi-warning">
          <div className="kpi-icon">
            <Clock size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-value">{pending}</span>
            <span className="kpi-label">Pendientes de Despacho</span>
          </div>
        </div>

        <div className="admin-kpi-card kpi-info">
          <div className="kpi-icon">
            <Wrench size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-value">{inProgress}</span>
            <span className="kpi-label">Cuadrillas en Atención</span>
          </div>
        </div>

        <div className="admin-kpi-card kpi-success">
          <div className="kpi-icon">
            <CheckCircle2 size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-value">{resolved}</span>
            <span className="kpi-label">Casos Solucionados</span>
          </div>
        </div>

        <div className="admin-kpi-card kpi-highlight">
          <div className="kpi-icon">
            <TrendingUp size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-value">{resolutionRate}%</span>
            <span className="kpi-label">Tasa de Eficacia</span>
          </div>
        </div>
      </section>

      {/* Panel de Gráficos y Distribución Cantonal (Craftsmanship L3) */}
      <section className="admin-analytics-section">
        <div className="analytics-card">
          <div className="analytics-header">
            <h4>
              <BarChart3 size={16} className="inline-icon text-blue" /> Distribución Geográfica Cantonal
            </h4>
            <span className="analytics-hint">Reportes validados en campo</span>
          </div>

          <div className="canton-bars-stack">
            <div className="canton-stat-row">
              <div className="canton-stat-info">
                <strong>Cartago Centro & San Blas</strong>
                <span>{cartagoCount} reportes ({total > 0 ? Math.round((cartagoCount / total) * 100) : 0}%)</span>
              </div>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill fill-cartago"
                  style={{ width: `${total > 0 ? Math.round((cartagoCount / total) * 100) : 0}%` }}
                ></div>
              </div>
            </div>

            <div className="canton-stat-row">
              <div className="canton-stat-info">
                <strong>Turrialba (Sector El Mora)</strong>
                <span>{turrialbaCount} reportes ({total > 0 ? Math.round((turrialbaCount / total) * 100) : 0}%)</span>
              </div>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill fill-turrialba"
                  style={{ width: `${total > 0 ? Math.round((turrialbaCount / total) * 100) : 0}%` }}
                ></div>
              </div>
            </div>

            <div className="canton-stat-row">
              <div className="canton-stat-info">
                <strong>Tarrazú (San Marcos)</strong>
                <span>{tarrazuCount} reportes ({total > 0 ? Math.round((tarrazuCount / total) * 100) : 0}%)</span>
              </div>
              <div className="progress-bar-bg">
                <div
                  className="progress-bar-fill fill-tarrazu"
                  style={{ width: `${total > 0 ? Math.round((tarrazuCount / total) * 100) : 0}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>

        <div className="analytics-card">
          <div className="analytics-header">
            <h4>
              <ClipboardList size={16} className="inline-icon text-blue" /> Incidencias por Tipología
            </h4>
            <span className="analytics-hint">Causas de mayor impacto</span>
          </div>

          <div className="categories-breakdown-grid">
            {categoryStats.map(cat => (
              <div key={cat.name} className="cat-stat-badge">
                <span className="cat-badge-dot" style={{ backgroundColor: cat.color }}></span>
                <span className="cat-badge-title">{cat.name}</span>
                <strong className="cat-badge-num">{cat.count}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Filter and Action Bar */}
      <section className="admin-controls-bar">
        <div className="admin-filter-group">
          <div className="admin-search-wrapper">
            <Search size={14} className="admin-search-icon" />
            <input
              type="text"              value={searchTable}
              onChange={(e) => setSearchTable(e.target.value)}
              className="admin-search-field"
            />
            {searchTable && (
              <button className="btn-clear-admin-search" onClick={() => setSearchTable('')}>
                <X size={13} />
              </button>
            )}
          </div>

          <span className="filter-title">
            <Filter size={14} className="inline-icon" /> Cantón:
          </span>
          <select
            value={selectedCanton}
            onChange={(e) => setSelectedCanton(e.target.value)}
            className="admin-select"
          >
            <option value="todos">Todos los Cantones</option>
            <option value="cartago">Cartago Centro / San Blas</option>
            <option value="turrialba">Turrialba</option>
            <option value="tarrazu">Tarrazú</option>
          </select>

          <span className="filter-title">
            Estado:
          </span>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="admin-select"
          >
            <option value="todos">Todos los Estados</option>
            <option value="Pendiente">Pendiente</option>
            <option value="En atención">En atención / En proceso</option>
            <option value="Resuelto">Resuelto</option>
          </select>
        </div>

        <div className="admin-actions-group">
          <button className="btn-admin-action btn-audit-pdf" onClick={() => setShowAuditModal(true)} title="Generar Acta Oficial de Auditoría en PDF (CUC TI-155)">
            <FileText size={14} /> Acta Oficial PDF
          </button>
          <button className="btn-admin-action btn-csv" onClick={handleExportCSV} title="Descargar en formato CSV">
            <Download size={14} /> Exportar CSV
          </button>
          <button className="btn-admin-action btn-export" onClick={handleExportJSON} title="Descargar JSON de auditoría">
            <FileText size={14} /> Log JSON
          </button>
          <button className="btn-admin-action btn-print" onClick={() => setShowAuditModal(true)} title="Imprimir informe oficial">
            <Printer size={14} /> Imprimir
          </button>
          <button className="btn-admin-action btn-wipe" onClick={handleWipeData} title="Barrido de datos: limpiar todos los reportes para pruebas en limpio">
            <Trash2 size={14} /> Barrido de Datos
          </button>
        </div>
      </section>

      {/* Incident Operational Table */}
      <div className="admin-table-wrapper">
        <table className="admin-table">
          <thead>
            <tr>
              <th style={{ width: '100px' }}>ID / Folio</th>
              <th>Incidente & Categoría</th>
              <th>Reportado por</th>
              <th>Ubicación</th>
              <th>Prioridad</th>
              <th>Estado Actual</th>
              <th>Bitácora Institucional</th>
              <th style={{ minWidth: '220px' }}>Gestión Operativa</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && incidents.length === 0 ? (
              [1, 2, 3, 4].map((n) => (
                <tr key={n} aria-hidden="true">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((col) => (
                    <td key={col}>
                      <div className="skeleton-table-cell skeleton-shimmer" />
                    </td>
                  ))}
                </tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan="8" className="admin-empty-cell">
                  <AlertCircle size={24} style={{ marginBottom: '0.5rem', display: 'block', margin: '0 auto' }} />
                  No hay incidencias que coincidan con los filtros seleccionados.
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.id} className={`row-status-${(item.status || 'pendiente').toLowerCase().replace(/\s+/g, '-')}`}>
                  <td>
                    <strong className="item-id">{item.ticketCode || `#${item.id}`}</strong>
                    <div className="item-date">{item.date}</div>
                  </td>
                  <td>
                    <div className="incident-title-cell">
                      <span className="item-title">{item.title}</span>
                      <span className="item-category-tag">{item.category}</span>
                    </div>
                    {item.description && <p className="item-desc-snippet">{item.description}</p>}
                  </td>
                  <td>
                    <span className="item-reporter-badge" style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '0.78rem',
                      fontWeight: '700',
                      color: item.isAnonymous ? '#64748b' : '#0284c7',
                      background: item.isAnonymous ? '#f1f5f9' : 'rgba(2,132,199,0.08)',
                      padding: '3px 8px',
                      borderRadius: '4px'
                    }}>
                      {item.isAnonymous ? '🛡️ Anónimo' : (item.reporterName || 'Ramsés Solano')}
                    </span>
                  </td>
                  <td>
                    <span className="item-location">
                      <MapPin size={12} className="inline-icon" /> {item.location}
                    </span>
                  </td>
                  <td>
                    <span className={`priority-tag priority-${(item.priority || 'media').toLowerCase()}`}>
                      {item.priority || 'Media'}
                    </span>
                  </td>
                  <td>
                    <span className={`status-pill pill-${(item.status || 'pendiente').toLowerCase().replace(/\s+/g, '-')}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="note-cell">
                    {item.institutionalNote ? (
                      <div className="existing-note">
                        <FileText size={14} className="note-icon" />
                        <span className="note-text">{item.institutionalNote}</span>
                      </div>
                    ) : (
                      <span className="no-note">Sin bitácora técnica</span>
                    )}

                    {editingId === item.id ? (
                      <div className="note-input-box">
                        <input
                          type="text"                          value={institutionalNoteText}
                          onChange={(e) => setInstitutionalNoteText(e.target.value)}
                          className="note-inline-input"
                          autoFocus
                        />
                        <div className="note-input-buttons">
                          <button
                            className="btn-note-save"
                            onClick={() => handleSaveNote(item.id, item.status)}
                          >
                            Guardar
                          </button>
                          <button
                            className="btn-note-cancel"
                            onClick={() => {
                              setEditingId(null)
                              setInstitutionalNoteText('')
                            }}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        className="btn-add-note"
                        onClick={() => {
                          setEditingId(item.id)
                          setInstitutionalNoteText(item.institutionalNote || '')
                        }}
                      >
                        <Edit3 size={11} className="inline-icon" /> {item.institutionalNote ? 'Editar nota' : 'Añadir nota'}
                      </button>
                    )}
                  </td>
                  <td>
                    <div className="action-buttons-cell">
                      <button
                        className={`btn-state btn-state-pending ${item.status === 'Pendiente' ? 'active' : ''}`}
                        onClick={() => handleStatusChange(item.id, 'Pendiente', item.institutionalNote)}
                        disabled={item.status === 'Resuelto'}
                        title={item.status === 'Resuelto' ? 'Reporte resuelto: estado bloqueado' : 'Marcar como pendiente'}
                      >
                        Pendiente
                      </button>
                      <button
                        className={`btn-state btn-state-progress ${item.status === 'En atención' || item.status === 'En proceso' ? 'active' : ''}`}
                        onClick={() => handleStatusChange(item.id, 'En atención', item.institutionalNote)}
                        disabled={item.status === 'Resuelto'}
                        title={item.status === 'Resuelto' ? 'Reporte resuelto: estado bloqueado' : 'Despachar cuadrilla o unidad'}
                      >
                        <Wrench size={12} className="inline-icon" /> Atender
                      </button>
                      <button
                        className={`btn-state btn-state-resolved ${item.status === 'Resuelto' ? 'active' : ''}`}
                        onClick={() => handleStatusChange(item.id, 'Resuelto', item.institutionalNote)}
                        disabled={item.status === 'Resuelto'}
                        title={item.status === 'Resuelto' ? 'Reporte ya resuelto' : 'Cerrar como solucionado'}
                      >
                        <CheckCircle2 size={12} className="inline-icon" /> Resolver
                      </button>
                      <button
                        className="btn-state"
                        onClick={() => handlePublishAsNews(item)}
                        disabled={publishingNewsId === item.id}
                        title="Publicar este reporte como noticia en el Boletín Cantonal"
                      >
                        <Newspaper size={12} className="inline-icon" /> {publishingNewsId === item.id ? 'Publicando...' : 'Noticia'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <AuditReportModal
        isOpen={showAuditModal}
        onClose={() => setShowAuditModal(false)}
        incidents={filtered}
        official={activeOfficial}
        selectedEntity={selectedEntity}
        metrics={{
          total,
          resolved,
          inProgress,
          pending,
          resolutionRate
        }}
      />

      {showWipeModal && (
        <div className="admin-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="wipe-modal-title">
          <div className="admin-confirm-modal">
            <h3 id="wipe-modal-title">Confirmar barrido de datos</h3>
            <p>
              Todos los reportes serán eliminados de la base de datos para iniciar pruebas desde cero.
              Esta acción no se puede deshacer.
            </p>
            <div className="admin-confirm-actions">
              <button
                type="button"
                className="btn-admin-cancel-modal"
                onClick={() => setShowWipeModal(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-admin-confirm-wipe"
                onClick={confirmWipeData}
              >
                Sí, ejecutar barrido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
