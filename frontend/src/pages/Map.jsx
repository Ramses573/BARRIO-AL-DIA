import React, { useState, useEffect, useRef } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Map as MapIcon,
  Satellite,
  Mountain,
  MapPin,
  Info,
  Maximize2,
  Minimize2,
  PlusCircle,
  X,
  Layers,
  Crosshair,
  Clock,
  Eye,
  Search,
  Loader2,
  ChevronUp
} from 'lucide-react'
import L from 'leaflet'
import 'leaflet.markercluster'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import { getIncidents, getCategories, fetchIncidentsFromApi } from '../services/incidentService'
import { subscribeToHubEvent } from '../utils/signalRHelper'
import { useToast } from '../components/Toast'
import StreetViewModal from '../components/StreetViewModal'
import './Map.css'

export default function Map() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryLat = searchParams.get('lat')
  const queryLng = searchParams.get('lng')
  const queryTitle = searchParams.get('title')
  const { addToast } = useToast()
  const mapContainerRef = useRef(null)
  const mapOuterBoxRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const markersLayerRef = useRef(null)
  const userMarkerRef = useRef(null)
  const layersDictRef = useRef({})

  const [incidents, setIncidents] = useState(getIncidents())
  const [isLoading, setIsLoading] = useState(true)
  const [categories] = useState(getCategories())

  useEffect(() => {
    const loadIncidents = () => {
      fetchIncidentsFromApi()
        .then(data => {
          if (Array.isArray(data)) setIncidents(data)
        })
        .catch(() => {})
        .finally(() => setIsLoading(false))
    }

    loadIncidents()
    return subscribeToHubEvent('IncidentsUpdated', loadIncidents)
  }, [])
  const [selectedIncident, setSelectedIncident] = useState(null)
  const [activeFilter, setActiveFilter] = useState('todos')
  const [timeFilter, setTimeFilter] = useState('todos')
  const [currentZone, setCurrentZone] = useState('Cartago')
  const [activeMapStyle, setActiveMapStyle] = useState('google-calles')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isLocating, setIsLocating] = useState(false)
  const [streetViewTarget, setStreetViewTarget] = useState(null)
  const [showSvCoverage, setShowSvCoverage] = useState(false)
  const svCoverageLayerRef = useRef(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [showSearchResults, setShowSearchResults] = useState(false)
  const [isSearchExpanded, setIsSearchExpanded] = useState(false)
  const searchMarkerRef = useRef(null)
  const searchContainerRef = useRef(null)
  const searchInputRef = useRef(null)

  const getCategoryColor = (cat) => {
    switch (cat) {
      case 'Accidente': return '#e53e3e'
      case 'Inundación': return '#3182ce'
      case 'Incendio': return '#dd6b20'
      case 'Poste sin luz': return '#805ad5'
      case 'Calles dañadas': return '#d97706'
      default: return '#059669'
    }
  }

  // Inicializar mapa real de Google Maps con Leaflet
  useEffect(() => {
    if (!mapContainerRef.current) return

    // Coordenadas iniciales: Si vienen en la URL (ej. desde noticias), centrar directamente ahí
    const initialLat = queryLat ? parseFloat(queryLat) : 9.8644
    const initialLng = queryLng ? parseFloat(queryLng) : -83.9194
    const initialZoom = queryLat && queryLng ? 16 : 15

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: initialZoom,
      scrollWheelZoom: false,
    })

    // Activar zoom con rueda solo al hacer clic/interactuar dentro del mapa y desactivar al salir
    const mapEl = mapContainerRef.current
    const enableWheelZoom = () => map.scrollWheelZoom.enable()
    const disableWheelZoom = () => map.scrollWheelZoom.disable()
    mapEl.addEventListener('mousedown', enableWheelZoom)
    mapEl.addEventListener('mouseleave', disableWheelZoom)

    // 1. Google Maps Calles Oficial (HD 2x)
    const googleStreets = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=m&scale=2&hl=es&x={x}&y={y}&z={z}',
      {
        subdomains: ['0', '1', '2', '3'],
        attribution: '&copy; Google Maps • BarrioAlDía',
        maxZoom: 21,
        maxNativeZoom: 19,
        detectRetina: true,
      }
    )

    // 2. Google Maps Satélite HD (con nombres de calles y lugares)
    const googleHybrid = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=y&scale=2&hl=es&x={x}&y={y}&z={z}',
      {
        subdomains: ['0', '1', '2', '3'],
        attribution: '&copy; Google Maps • BarrioAlDía',
        maxZoom: 21,
        maxNativeZoom: 19,
        detectRetina: true,
      }
    )

    // 3. Google Maps Terreno (HD 2x)
    const googleTerrain = L.tileLayer(
      'https://mt{s}.google.com/vt/lyrs=p&scale=2&hl=es&x={x}&y={y}&z={z}',
      {
        subdomains: ['0', '1', '2', '3'],
        attribution: '&copy; Google Maps • BarrioAlDía',
        maxZoom: 21,
        maxNativeZoom: 19,
        detectRetina: true,
      }
    )

    // 4. Capa de Cobertura Street View (líneas azules reales de Google)
    svCoverageLayerRef.current = L.tileLayer(
      'https://maps.googleapis.com/maps/vt?pb=!1m5!1m4!1i{z}!2i{x}!3i{y}!4i256!2m8!1e2!2ssvv!4m2!1scb_client!2sapiv3!4m2!1scc!2s*211m3*211e3*212b1*213e2*211m3*211e2*212b1*213e2!3m3!3sUS!12m1!1e68!4e0',
      {
        maxZoom: 21,
        maxNativeZoom: 19,
        opacity: 0.85,
        zIndex: 500,
      }
    )

    googleStreets.addTo(map)

    layersDictRef.current = {
      'google-calles': googleStreets,
      'google-hibrido': googleHybrid,
      'google-terreno': googleTerrain,
    }

    // Marcador de enfoque si vino redirigido desde el boletín de noticias
    if (queryLat && queryLng) {
      const pinIcon = L.divIcon({
        className: 'custom-news-focus-pin',
        html: `
          <div style="background: #0284c7; width: 34px; height: 34px; border-radius: 50%; border: 3px solid #ffffff; box-shadow: 0 0 15px rgba(2,132,199,0.7); display: flex; align-items: center; justify-content: center; color: white; font-size: 16px;">
            📢
          </div>
        `,
        iconSize: [34, 34],
        iconAnchor: [17, 17]
      })
      const focusMarker = L.marker([parseFloat(queryLat), parseFloat(queryLng)], { icon: pinIcon }).addTo(map)
      focusMarker.bindPopup(`
        <div style="font-family: inherit; padding: 4px; min-width: 200px;">
          <span style="color: #0284c7; font-weight: 800; font-size: 11px; text-transform: uppercase;">Aviso del Boletín Cantonal</span>
          <h4 style="margin: 3px 0 6px; font-size: 13px; color: #1e293b;">${decodeURIComponent(queryTitle || 'Evento Cantonal')}</h4>
          <p style="margin: 0; font-size: 11.5px; color: #64748b;">📍 Ubicación en tiempo real del incidente reportado.</p>
        </div>
      `).openPopup()
    }

    // Grupo de marcadores con Clustering Inteligente
    const clusterGroup = typeof L.markerClusterGroup === 'function'
      ? L.markerClusterGroup({
          showCoverageOnHover: false,
          maxClusterRadius: 40,
          spiderfyOnMaxZoom: true,
          iconCreateFunction: (cluster) => {
            const count = cluster.getChildCount()
            return L.divIcon({
              html: `<div class="custom-cluster-badge"><span>${count}</span></div>`,
              className: 'custom-cluster-wrap',
              iconSize: [36, 36],
              iconAnchor: [18, 18]
            })
          }
        })
      : L.layerGroup()

    clusterGroup.addTo(map)
    markersLayerRef.current = clusterGroup
    mapInstanceRef.current = map

    // Click sobre el mapa para reportar incidente con coordenadas exactas
    map.on('click', (e) => {
      const { lat, lng } = e.latlng
      const popupContainer = document.createElement('div')
      popupContainer.className = 'map-action-popup'
      popupContainer.innerHTML = `
        <div class="map-action-popup-header">
          <span class="map-action-popup-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
          </span>
          <div>
            <strong class="map-action-popup-title">Punto Seleccionado</strong>
            <span class="map-action-popup-coords">${lat.toFixed(5)}, ${lng.toFixed(5)}</span>
          </div>
        </div>
        <div class="map-action-popup-buttons">
          <button type="button" class="btn-report-popup-action map-popup-btn map-popup-btn--primary">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/></svg>
            Reportar Incidencia Aquí
          </button>
          <button type="button" class="btn-sv-popup-action map-popup-btn map-popup-btn--sv">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
            Ver Street View 360°
          </button>
        </div>
      `

      const btn = popupContainer.querySelector('.btn-report-popup-action')
      if (btn) {
        L.DomEvent.disableClickPropagation(btn)
        btn.addEventListener('click', (ev) => {
          ev.preventDefault()
          ev.stopPropagation()
          navigate(`/report?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`)
        })
      }

      const svBtn = popupContainer.querySelector('.btn-sv-popup-action')
      if (svBtn) {
        L.DomEvent.disableClickPropagation(svBtn)
        svBtn.addEventListener('click', (ev) => {
          ev.preventDefault()
          ev.stopPropagation()
          setStreetViewTarget({ lat, lng, label: 'Street View del punto seleccionado' })
        })
      }

      L.popup({ autoClose: true, closeOnClick: true })
        .setLatLng(e.latlng)
        .setContent(popupContainer)
        .openOn(map)
    })

    return () => {
      mapEl.removeEventListener('mousedown', enableWheelZoom)
      mapEl.removeEventListener('mouseleave', disableWheelZoom)
      map.remove()
    }
  }, [navigate])

  // Búsqueda de alta precisión en Costa Rica (Coordenadas + Photon OSM + respaldo Nominatim)
  const runPlaceSearch = async (rawQuery) => {
    const q = rawQuery.trim()
    if (q.length < 2) {
      setSearchResults([])
      return
    }

    // 1. Soporte directo de coordenadas (ej. "9.8644, -83.9194")
    const coordMatch = q.match(/^(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)$/)
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1])
      const lng = parseFloat(coordMatch[2])
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        setSearchResults([{
          place_id: `coord-${lat}-${lng}`,
          lat: String(lat),
          lon: String(lng),
          name: `Coordenadas (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          display_name: 'Ubicación exacta por coordenadas GPS',
        }])
        setShowSearchResults(true)
        return
      }
    }

    setIsSearching(true)
    try {
      const center = mapInstanceRef.current?.getCenter() || { lat: 9.8644, lng: -83.9194 }
      const merged = []
      const seen = new Set()

      // 2. Photon (búsqueda difusa rápida priorizada por ubicación actual en CR)
      try {
        const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${center.lat.toFixed(4)}&lon=${center.lng.toFixed(4)}&limit=10`
        const pRes = await fetch(photonUrl)
        if (pRes.ok) {
          const pData = await pRes.json()
          const features = Array.isArray(pData?.features) ? pData.features : []
          for (const f of features) {
            const props = f.properties || {}
            if (props.countrycode && props.countrycode.toUpperCase() !== 'CR') continue
            const [lon, lat] = f.geometry?.coordinates || []
            if (lat == null || lon == null) continue
            const title = props.name || props.street || props.locality || props.city || props.county || 'Ubicación'
            const subtitleParts = [props.street, props.locality || props.district, props.city || props.county, props.state]
              .filter(Boolean)
              .filter((v, i, arr) => arr.indexOf(v) === i && v !== title)
            const key = `${title.toLowerCase()}-${lat.toFixed(3)}-${lon.toFixed(3)}`
            if (seen.has(key)) continue
            seen.add(key)
            merged.push({
              place_id: `ph-${props.osm_id || key}`,
              lat: String(lat),
              lon: String(lon),
              name: title,
              display_name: subtitleParts.join(', ') || 'Costa Rica',
              extent: props.extent,
            })
          }
        }
      } catch {
        // Continuar con Nominatim si Photon falla
      }

      // 3. Respaldo/complemento Nominatim si hay pocos resultados
      if (merged.length < 4) {
        try {
          const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=cr&viewbox=-85.95,11.22,-82.55,8.03&accept-language=es&limit=6&addressdetails=1&dedupe=1&q=${encodeURIComponent(q)}`
          const nRes = await fetch(nomUrl)
          if (nRes.ok) {
            const nData = await nRes.json()
            for (const item of (Array.isArray(nData) ? nData : [])) {
              const title = item.name || item.display_name?.split(',')[0] || 'Ubicación'
              const latNum = parseFloat(item.lat)
              const lonNum = parseFloat(item.lon)
              const key = `${title.toLowerCase()}-${latNum.toFixed(3)}-${lonNum.toFixed(3)}`
              if (seen.has(key)) continue
              seen.add(key)
              merged.push(item)
            }
          }
        } catch {
          // Ignorar error de respaldo
        }
      }

      setSearchResults(merged.slice(0, 7))
      setShowSearchResults(true)
    } catch {
      setSearchResults([])
    } finally {
      setIsSearching(false)
    }
  }

  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 3) {
      setSearchResults([])
      setShowSearchResults(false)
      return
    }
    const timer = setTimeout(() => {
      runPlaceSearch(q)
    }, 380)
    return () => clearTimeout(timer)
  }, [searchQuery])

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowSearchResults(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const handleSelectSearchResult = (place) => {
    const map = mapInstanceRef.current
    if (!map || !place) return
    const lat = parseFloat(place.lat)
    const lng = parseFloat(place.lon)
    if (Number.isNaN(lat) || Number.isNaN(lng)) return

    const shortName = place.name || place.display_name?.split(',')[0] || 'Lugar encontrado'
    setSearchQuery(shortName)
    setShowSearchResults(false)

    if (searchMarkerRef.current) {
      map.removeLayer(searchMarkerRef.current)
      searchMarkerRef.current = null
    }

    const searchIcon = L.divIcon({
      className: 'custom-search-pin',
      html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#ef4444;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.4);"></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
      popupAnchor: [0, -28],
    })

    const marker = L.marker([lat, lng], { icon: searchIcon }).addTo(map)
    searchMarkerRef.current = marker

    const popupContainer = document.createElement('div')
    popupContainer.className = 'map-action-popup'
    popupContainer.innerHTML = `
      <div class="map-action-popup-header">
        <span class="map-action-popup-badge map-action-popup-badge--search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
        </span>
        <div style="min-width:0;">
          <strong class="map-action-popup-title">${shortName}</strong>
          <span class="map-action-popup-address">${place.display_name || ''}</span>
        </div>
      </div>
      <div class="map-action-popup-buttons">
        <button type="button" class="btn-report-popup-action map-popup-btn map-popup-btn--primary">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/></svg>
          Reportar aquí
        </button>
        <button type="button" class="btn-sv-popup-action map-popup-btn map-popup-btn--sv">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
          Street View 360°
        </button>
      </div>
    `
    const repBtn = popupContainer.querySelector('.btn-report-popup-action')
    if (repBtn) {
      L.DomEvent.disableClickPropagation(repBtn)
      repBtn.addEventListener('click', (ev) => {
        ev.preventDefault()
        ev.stopPropagation()
        navigate(`/report?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`)
      })
    }
    const svBtn = popupContainer.querySelector('.btn-sv-popup-action')
    if (svBtn) {
      L.DomEvent.disableClickPropagation(svBtn)
      svBtn.addEventListener('click', (ev) => {
        ev.preventDefault()
        ev.stopPropagation()
        setStreetViewTarget({ lat, lng, label: shortName })
      })
    }

    marker.bindPopup(popupContainer).openPopup()
    map.flyTo([lat, lng], 17, { duration: 0.7 })
  }

  const handleClearSearch = () => {
    setSearchQuery('')
    setSearchResults([])
    setShowSearchResults(false)
    if (mapInstanceRef.current && searchMarkerRef.current) {
      mapInstanceRef.current.removeLayer(searchMarkerRef.current)
      searchMarkerRef.current = null
    }
  }

  // Cambio dinámico de capas de Google Maps
  const switchMapStyle = (styleId) => {
    const map = mapInstanceRef.current
    const layers = layersDictRef.current
    if (!map || !layers) return

    Object.values(layers).forEach(layer => {
      if (map.hasLayer(layer)) {
        map.removeLayer(layer)
      }
    })

    if (layers[styleId]) {
      layers[styleId].addTo(map)
      setActiveMapStyle(styleId)
    }
  }

  // Filtrado temporal y categórico con Clustering
  useEffect(() => {
    const markersLayer = markersLayerRef.current
    if (!markersLayer) return

    markersLayer.clearLayers()

    const filtered = incidents.filter(i => {
      const matchesCategory = activeFilter === 'todos' || i.category === activeFilter
      
      let matchesTime = true
      if (timeFilter !== 'todos' && i.date) {
        const incDate = new Date(i.date)
        const now = new Date()
        const diffDays = (now - incDate) / (1000 * 60 * 60 * 24)
        if (timeFilter === '24h') matchesTime = diffDays <= 2
        else if (timeFilter === 'semana') matchesTime = diffDays <= 8
        else if (timeFilter === 'historico') matchesTime = diffDays > 8
      }

      return matchesCategory && matchesTime
    })

    filtered.forEach(inc => {
      const color = getCategoryColor(inc.category)

      const customIcon = L.divIcon({
        className: 'custom-map-pin',
        html: `
          <div style="
            background-color: ${color};
            width: 32px;
            height: 32px;
            border-radius: 50% 50% 50% 0;
            transform: rotate(-45deg);
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 4px 10px rgba(0,0,0,0.45);
            border: 2.5px solid white;
          ">
            <span style="
              transform: rotate(45deg);
              color: white;
              font-weight: 800;
              font-size: 14px;
            ">!</span>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 32],
        popupAnchor: [0, -32],
      })

      const marker = L.marker([inc.lat, inc.lng], { icon: customIcon })

      marker.on('click', () => {
        setSelectedIncident(inc)
      })

      marker.bindPopup(`
        <div style="font-family: inherit; min-width: 190px;">
          <strong style="color: ${color}; font-size: 13px;">${inc.category}</strong>
          <h4 style="margin: 4px 0 6px; font-size: 14px; color: #1e293b;">${inc.title}</h4>
          <p style="margin: 0 0 4px; font-size: 12px; color: #64748b;">📍 ${inc.location}</p>
          <p style="margin: 0 0 4px; font-size: 11.5px; color: #0284c7; font-weight: 700;">
            👤 Reportado por: ${inc.isAnonymous ? 'Anónimo Protegido' : (inc.reporterName || 'Ramsés Solano Calvo')}
          </p>
          <p style="margin: 0 0 8px; font-size: 12px; color: #334155;">${inc.description}</p>
          <a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${inc.lat},${inc.lng}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background: #0f766e; color: #ffffff; padding: 5px 10px; border-radius: 6px; font-size: 11.5px; font-weight: 700; text-decoration: none;">🚶 Ver en Street View</a>
        </div>
      `)

      markersLayer.addLayer(marker)
    })
  }, [incidents, activeFilter, timeFilter])

  // Geolocalización en Vivo
  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      addToast('Tu navegador no soporta geolocalización GPS.', 'warning')
      return
    }

    setIsLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false)
        const { latitude, longitude, accuracy } = pos.coords

        if (mapInstanceRef.current) {
          mapInstanceRef.current.flyTo([latitude, longitude], 16, { duration: 1.5 })

          if (userMarkerRef.current) {
            mapInstanceRef.current.removeLayer(userMarkerRef.current)
          }

          const userIcon = L.divIcon({
            className: 'user-loc-pin',
            html: `
              <div class="user-pulse-beacon">
                <div class="user-beacon-core"></div>
              </div>
            `,
            iconSize: [28, 28],
            iconAnchor: [14, 14]
          })

          const uMarker = L.marker([latitude, longitude], { icon: userIcon })
            .addTo(mapInstanceRef.current)
            .bindPopup(`
              <div style="font-family: inherit; min-width: 180px; text-align: center; padding: 4px;">
                <strong style="color: #0284c7; font-size: 13px;">📍 Tu Ubicación Actual</strong>
                <p style="margin: 4px 0 8px; font-size: 11px; color: #64748b;">
                  GPS con precisión de ±${Math.round(accuracy)} m
                </p>
                <button id="btn-report-my-loc" style="
                  background-color: #0284c7;
                  color: white;
                  border: none;
                  padding: 6px 12px;
                  font-size: 12px;
                  font-weight: 700;
                  border-radius: 4px;
                  cursor: pointer;
                  width: 100%;
                ">
                  Reportar incidente aquí
                </button>
              </div>
            `)
            .openPopup()

          userMarkerRef.current = uMarker

          setTimeout(() => {
            const btn = document.getElementById('btn-report-my-loc')
            if (btn) {
              btn.onclick = () => {
                navigate(`/report?lat=${latitude.toFixed(5)}&lng=${longitude.toFixed(5)}`)
              }
            }
          }, 50)
        }
        addToast('Ubicación detectada exitosamente.', 'success')
      },
      () => {
        setIsLocating(false)
        const isInsecureLan = typeof window !== 'undefined' &&
          window.isSecureContext === false &&
          window.location.hostname !== 'localhost' &&
          window.location.hostname !== '127.0.0.1'
        addToast(
          isInsecureLan
            ? 'El navegador móvil bloquea el GPS en HTTP local (sin HTTPS). Usá los botones de cantón o reportá tocando el mapa.'
            : 'No fue posible obtener tu GPS. Verifica los permisos de ubicación de tu navegador.',
          'info'
        )
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  const goToZone = (lat, lng, zoom, zoneName) => {
    if (!mapInstanceRef.current) return
    setCurrentZone(zoneName)
    mapInstanceRef.current.flyTo([lat, lng], zoom, { duration: 1.2 })
  }

  const toggleFullscreen = () => {
    const el = mapOuterBoxRef.current
    if (!el) return

    if (!document.fullscreenElement) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => setIsFullscreen(prev => !prev))
      } else {
        setIsFullscreen(prev => !prev)
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => setIsFullscreen(false))
      } else {
        setIsFullscreen(false)
      }
    }
  }

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
      setTimeout(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize()
        }
      }, 250)
    }

    document.addEventListener('fullscreenchange', handleFsChange)
    return () => document.removeEventListener('fullscreenchange', handleFsChange)
  }, [])

  return (
    <div className="real-map-page-wrapper">
      <div className="real-map-container-card">
        
        <div className="real-map-header">
          <div className="real-map-header-left">
            <div className="pdf-logo-row" style={{ marginBottom: '6px' }}>
              <span className="pdf-brand-name">Barrio<span className="pdf-brand-highlight">AlDía</span></span>
              <span className="pdf-brand-slogan" style={{ marginLeft: '12px' }}>Reportá hoy, mejorá mañana.</span>
            </div>
            <h2>Mapa Comunitario Oficial en Google Maps</h2>
            <p className="real-map-sub">
              Cartografía oficial de Google Maps con capas de Calles, Satélite Híbrido HD y Terreno • Costa Rica
            </p>
          </div>

          <div className="real-map-header-right">
            <button
              type="button"
              className={`btn-locate-me ${isLocating ? 'loading' : ''}`}
              onClick={handleLocateMe}
              title="Centrar en mi ubicación actual GPS"
            >
              <Crosshair size={14} className={`inline-icon ${isLocating ? 'icon-spin' : ''}`} />
              {isLocating ? 'Buscando...' : 'Mi Ubicación'}
            </button>

            <button
              type="button"
              className="btn-locate-me"
              style={{ backgroundColor: '#0f766e', borderColor: '#0f766e', color: '#ffffff' }}
              onClick={() => {
                const center = mapInstanceRef.current?.getCenter()
                const targetLat = selectedIncident?.lat ?? center?.lat ?? 9.8644
                const targetLng = selectedIncident?.lng ?? center?.lng ?? -83.9194
                setStreetViewTarget({
                  lat: targetLat,
                  lng: targetLng,
                  label: selectedIncident ? selectedIncident.title : `Street View (${currentZone})`
                })
              }}
              title="Abrir Street View 360° aquí mismo sin salir del mapa"
            >
              🚶 Street View
            </button>

            <button
              type="button"
              className="btn-fullscreen-toggle"
              onClick={toggleFullscreen}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 size={14} className="inline-icon" /> Salir Pantalla Completa
                </>
              ) : (
                <>
                  <Maximize2 size={14} className="inline-icon" /> Pantalla Completa
                </>
              )}
            </button>
            <button
              type="button"
              className="btn-real-map-report"
              onClick={() => {
                if (mapInstanceRef.current) {
                  const center = mapInstanceRef.current.getCenter()
                  navigate(`/report?lat=${center.lat.toFixed(5)}&lng=${center.lng.toFixed(5)}`)
                } else {
                  navigate('/report')
                }
              }}
            >
              <PlusCircle size={14} className="inline-icon" /> Reportar en este Punto
            </button>
          </div>
        </div>

        {/* Barra de Control de Capas de Google Maps y Cantones */}
        <div className="map-toolbar-grid">
          <div className="layer-switcher-box">
            <span className="toolbar-label">
              <Layers size={13} className="inline-icon" /> Capa Google:
            </span>
            <div className="layer-button-group">
              <button
                className={`btn-layer ${activeMapStyle === 'google-calles' ? 'active' : ''}`}
                onClick={() => switchMapStyle('google-calles')}
              >
                <MapIcon size={13} className="inline-icon" /> Google Calles
              </button>
              <button
                className={`btn-layer ${activeMapStyle === 'google-hibrido' ? 'active' : ''}`}
                onClick={() => switchMapStyle('google-hibrido')}
              >
                <Satellite size={13} className="inline-icon" /> Satélite HD
              </button>
              <button
                className={`btn-layer ${activeMapStyle === 'google-terreno' ? 'active' : ''}`}
                onClick={() => switchMapStyle('google-terreno')}
              >
                <Mountain size={13} className="inline-icon" /> Terreno
              </button>
              <button
                className={`btn-layer ${showSvCoverage ? 'active' : ''}`}
                onClick={() => {
                  const map = mapInstanceRef.current
                  const svLayer = svCoverageLayerRef.current
                  if (!map || !svLayer) return
                  if (showSvCoverage) {
                    map.removeLayer(svLayer)
                    setShowSvCoverage(false)
                  } else {
                    svLayer.addTo(map)
                    setShowSvCoverage(true)
                  }
                }}
                title="Muestra en líneas azules las calles que tienen Street View disponible"
              >
                <Eye size={13} className="inline-icon" /> Cobertura Street View
              </button>
            </div>
          </div>

          <div className="zone-selector-box">
            <span className="toolbar-label">
              <MapPin size={13} className="inline-icon" /> Centrar cantón:
            </span>
            <div className="zone-button-group">
              <button
                className={`btn-zone ${currentZone === 'Cartago' ? 'active' : ''}`}
                onClick={() => goToZone(9.8644, -83.9194, 15, 'Cartago')}
              >
                Cartago
              </button>
              <button
                className={`btn-zone ${currentZone === 'Turrialba' ? 'active' : ''}`}
                onClick={() => goToZone(9.9047, -83.6835, 15, 'Turrialba')}
              >
                Turrialba
              </button>
              <button
                className={`btn-zone ${currentZone === 'Tarrazú' ? 'active' : ''}`}
                onClick={() => goToZone(9.6611, -84.0206, 15, 'Tarrazú')}
              >
                Tarrazú
              </button>
            </div>
          </div>
        </div>

        <div className="map-click-tip-banner">
          <Info size={15} className="inline-icon text-blue" /> <strong>Interacción directa:</strong> Haz clic en cualquier calle o inmueble de Google Maps para reportar un incidente con las coordenadas exactas de ese lugar.
        </div>

        {/* Filtros de Categoría y Temporal */}
        <div className="real-map-filter-row">
          <div className="real-map-filters">
            <button
              className={`filter-pill ${activeFilter === 'todos' ? 'active' : ''}`}
              onClick={() => setActiveFilter('todos')}
            >
              Todos ({incidents.length})
            </button>
            {categories.map(cat => (
              <button
                key={cat.id}
                className={`filter-pill ${activeFilter === cat.name ? 'active' : ''}`}
                onClick={() => setActiveFilter(cat.name)}
              >
                <span className="pill-dot" style={{ backgroundColor: cat.color }}></span>
                {cat.name}
              </button>
            ))}
          </div>

          {/* Filtro Temporal */}
          <div className="time-filter-box">
            <span className="time-filter-label">
              <Clock size={12} className="inline-icon" /> Período:
            </span>
            <div className="time-pills-group">
              <button
                className={`time-pill ${timeFilter === 'todos' ? 'active' : ''}`}
                onClick={() => setTimeFilter('todos')}
              >
                Todos
              </button>
              <button
                className={`time-pill ${timeFilter === '24h' ? 'active' : ''}`}
                onClick={() => setTimeFilter('24h')}
              >
                Últimas 24h
              </button>
              <button
                className={`time-pill ${timeFilter === 'semana' ? 'active' : ''}`}
                onClick={() => setTimeFilter('semana')}
              >
                Última semana
              </button>
            </div>
          </div>
        </div>

        {/* Layout */}
        <div className="real-map-grid">
          <div
            ref={mapOuterBoxRef}
            className={`leaflet-outer-box ${isFullscreen ? 'is-fullscreen' : ''}`}
          >
            <div ref={mapContainerRef} className="leaflet-map-element" />

            {/* Buscador flotante estilo Google Maps (minimizable) */}
            <div
              className={`map-search-overlay ${isSearchExpanded ? 'is-expanded' : 'is-collapsed'}`}
              ref={searchContainerRef}
            >
              {!isSearchExpanded ? (
                <button
                  type="button"
                  className="map-search-collapsed-btn"
                  onClick={() => {
                    setIsSearchExpanded(true)
                    setTimeout(() => searchInputRef.current?.focus(), 60)
                  }}
                  title="Buscar calle, lugar o cantón en CR"
                  aria-label="Abrir buscador del mapa"
                >
                  <Search size={15} className="map-search-icon" />
                  <span>{searchQuery ? searchQuery : 'Buscar en el mapa'}</span>
                </button>
              ) : (
                <>
                  <form
                    className="map-search-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (searchResults.length > 0) {
                        handleSelectSearchResult(searchResults[0])
                      } else {
                        runPlaceSearch(searchQuery)
                      }
                    }}
                  >
                    <Search size={15} className="map-search-icon" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      className="map-search-input"
                      placeholder="Buscar calle, lugar o cantón en CR..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onFocus={() => {
                        if (searchResults.length > 0) setShowSearchResults(true)
                      }}
                      aria-label="Buscar lugar en el mapa"
                    />
                    {isSearching && <Loader2 size={15} className="map-search-spinner" />}
                    {searchQuery && !isSearching && (
                      <button
                        type="button"
                        className="map-search-clear"
                        onClick={handleClearSearch}
                        title="Limpiar búsqueda"
                        aria-label="Limpiar búsqueda"
                      >
                        <X size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="map-search-clear"
                      onClick={() => {
                        setShowSearchResults(false)
                        setIsSearchExpanded(false)
                      }}
                      title="Minimizar buscador"
                      aria-label="Minimizar buscador"
                    >
                      <ChevronUp size={14} />
                    </button>
                  </form>

                  {showSearchResults && (
                    <div className="map-search-dropdown" role="listbox">
                      {searchResults.length === 0 ? (
                        <div className="map-search-empty">
                          No se encontraron lugares en Costa Rica para "{searchQuery}".
                        </div>
                      ) : (
                        searchResults.map((place) => {
                          const title = place.name || place.display_name?.split(',')[0] || 'Ubicación'
                          return (
                            <button
                              key={place.place_id}
                              type="button"
                              className="map-search-item"
                              onClick={() => handleSelectSearchResult(place)}
                            >
                              <MapPin size={14} className="map-search-item-pin" />
                              <div className="map-search-item-text">
                                <strong>{title}</strong>
                                <span>{place.display_name}</span>
                              </div>
                            </button>
                          )
                        })
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {isLoading && incidents.length === 0 && (
              <div className="map-skeleton-overlay" aria-live="polite">
                <div className="map-skeleton-badge">Cargando reportes en el mapa...</div>
              </div>
            )}

            <div className="map-live-badge">
              <span className="map-live-dot" />
              <MapPin size={12} className="inline-icon" /> Google Maps Live • Costa Rica
            </div>

            <button
              type="button"
              className="map-floating-fs-btn"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Salir de pantalla completa' : 'Ver en pantalla completa'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 size={13} className="inline-icon" /> Salir
                </>
              ) : (
                <>
                  <Maximize2 size={13} className="inline-icon" /> Pantalla Completa
                </>
              )}
            </button>
          </div>

          <div className="real-map-sidebar">
            <div className="sidebar-legend-box">
              <h3>Leyenda de Incidentes</h3>
              <p className="legend-desc">Los marcadores agrupan reportes cercanos para evitar sobrecarga visual en la cartografía.</p>
              
              <div className="legend-items-list">
                {categories.map(cat => (
                  <div key={cat.id} className="legend-row">
                    <span className="legend-circle" style={{ backgroundColor: cat.color }}></span>
                    <span className="legend-title">{cat.name}</span>
                  </div>
                ))}
              </div>

              <div className="legend-cuc-badge">
                <strong>BARRIOALDÍA</strong>
                <span>Google Maps Engine • Cluster HD</span>
              </div>
            </div>

            {selectedIncident ? (
              <div className="selected-incident-card">
                <div className="selected-card-header">
                  <span
                    className="selected-category-badge"
                    style={{ backgroundColor: getCategoryColor(selectedIncident.category) }}
                  >
                    {selectedIncident.category}
                  </span>
                  <button className="btn-close-selected" onClick={() => setSelectedIncident(null)}>
                    <X size={14} />
                  </button>
                </div>
                <h4>{selectedIncident.title}</h4>
                <p><strong>Ubicación:</strong> {selectedIncident.location}</p>
                <p><strong>Reportado por:</strong> <span style={{ color: '#0284c7', fontWeight: '800' }}>{selectedIncident.isAnonymous ? '🛡️ Anónimo Protegido' : (selectedIncident.reporterName || 'Ramsés Solano Calvo')}</span></p>
                <p><strong>Coordenadas:</strong> {selectedIncident.lat.toFixed(4)}, {selectedIncident.lng.toFixed(4)}</p>
                <p><strong>Fecha:</strong> {selectedIncident.date}</p>
                <p><strong>Estado:</strong> <span className="status-highlight">{selectedIncident.status}</span></p>
                <p className="incident-p-desc">{selectedIncident.description}</p>
                <div style={{ marginTop: '0.85rem' }}>
                  <Link to={`/incidents/${selectedIncident.id}`} style={{
                    display: 'block',
                    textAlign: 'center',
                    backgroundColor: 'var(--primary-color, #0284c7)',
                    color: '#ffffff',
                    padding: '0.5rem',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    textDecoration: 'none'
                  }}>
                    Ver trazabilidad completa &rarr;
                  </Link>
                  <button
                    type="button"
                    onClick={() => setStreetViewTarget({
                      lat: selectedIncident.lat,
                      lng: selectedIncident.lng,
                      label: selectedIncident.title
                    })}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'center',
                      backgroundColor: '#0f766e',
                      color: '#ffffff',
                      padding: '0.5rem',
                      borderRadius: '6px',
                      border: 'none',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      marginTop: '0.5rem'
                    }}
                  >
                    🚶 Ver en Street View 360°
                  </button>
                </div>
              </div>
            ) : (
              <div className="no-selection-prompt">
                <Info size={16} className="inline-icon text-blue" /> Haz clic sobre cualquier marcador o grupo en Google Maps para ver el reporte detallado.
              </div>
            )}
          </div>
        </div>
      </div>

      {streetViewTarget && (
        <StreetViewModal
          lat={streetViewTarget.lat}
          lng={streetViewTarget.lng}
          label={streetViewTarget.label}
          onClose={() => setStreetViewTarget(null)}
        />
      )}
    </div>
  )
}
