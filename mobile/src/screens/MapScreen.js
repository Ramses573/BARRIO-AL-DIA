import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  Platform,
  Alert,
  Modal,
  useWindowDimensions,
  Animated,
  TextInput
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { WebView } from 'react-native-webview'
import * as Location from 'expo-location'
import * as signalR from '@microsoft/signalr'
import { useAppTheme } from '../theme/colors'
import { getIncidents } from '../services/incidentService'
import { WEB_APP_URL, DEV_PC_IP, PUBLIC_HTTPS_URL } from '../config'

const CANTONES_MAP = [
  { name: 'Cartago', lat: 9.8644, lng: -83.9194, zoom: 13 },
  { name: 'Turrialba', lat: 9.9047, lng: -83.6835, zoom: 13 },
  { name: 'Tarrazú', lat: 9.6611, lng: -84.0206, zoom: 13 },
]

const CATEGORIES = [
  { name: 'Todos', color: '#0284c7' },
  { name: 'Accidente', color: '#e53e3e' },
  { name: 'Inundación', color: '#3182ce' },
  { name: 'Incendio', color: '#dd6b20' },
  { name: 'Poste sin luz', color: '#805ad5' },
  { name: 'Calles dañadas', color: '#d97706' },
  { name: 'Inseguridad', color: '#059669' },
]

const MAP_LAYERS = [
  { id: 'google-calles', label: 'Calles', icon: 'map-outline' },
  { id: 'google-hibrido', label: 'Satélite HD', icon: 'earth-outline' },
  { id: 'google-terreno', label: 'Terreno', icon: 'trail-sign-outline' },
]

const TIME_FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: '24h', label: '24h' },
  { id: 'semana', label: '7 días' },
]

const getCategoryColor = (cat) => {
  const found = CATEGORIES.find((c) => c.name === cat)
  return found ? found.color : '#059669'
}

export default function MapScreen({ navigation, route }) {
  const { colors, shadows, isDark } = useAppTheme()
  const { width, height } = useWindowDimensions()
  const isLandscape = width > height
  const styles = useMemo(() => createStyles(colors, shadows, isDark), [colors, shadows, isDark])
  const webViewRef = useRef(null)
  const dotPulse = useRef(new Animated.Value(1)).current

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(dotPulse, { toValue: 0.35, duration: 750, useNativeDriver: true }),
        Animated.timing(dotPulse, { toValue: 1, duration: 750, useNativeDriver: true }),
      ])
    )
    anim.start()
    return () => anim.stop()
  }, [dotPulse])

  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (loading) return
    const pLat = Number(route?.params?.lat)
    const pLng = Number(route?.params?.lng)
    if (Number.isFinite(pLat) && Number.isFinite(pLng) && webViewRef.current) {
      webViewRef.current.injectJavaScript(`if(window.map){window.map.setView([${pLat},${pLng}],17);}true;`)
    }
  }, [loading, route?.params?.lat, route?.params?.lng])
  const [refreshing, setRefreshing] = useState(false)
  const [activeCategory, setActiveCategory] = useState('Todos')
  const [timeFilter, setTimeFilter] = useState('todos')
  const [activeCanton, setActiveCanton] = useState('Cartago')
  const [activeMapStyle, setActiveMapStyle] = useState('google-calles')
  const [showLayerMenu, setShowLayerMenu] = useState(false)
  const [isLocating, setIsLocating] = useState(false)
  const [userCoords, setUserCoords] = useState(null)
  const [pickedCoords, setPickedCoords] = useState(null)
  const [selectedIncident, setSelectedIncident] = useState(null)
  const [streetViewTarget, setStreetViewTarget] = useState(null)
  const [streetViewMode, setStreetViewMode] = useState('streetview')
  const [showSvCoverage, setShowSvCoverage] = useState(false)
  const [isSearchExpanded, setIsSearchExpanded] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [showSearchResults, setShowSearchResults] = useState(false)

  const loadIncidents = useCallback(async () => {
    try {
      const data = await getIncidents()
      if (Array.isArray(data)) {
        setIncidents(data)
      }
    } catch {
      // Fallback silencioso a caché
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadIncidents()

    let connection = null
    try {
      const hubUrl = PUBLIC_HTTPS_URL
        ? `${PUBLIC_HTTPS_URL}/chatHub`
        : (Platform.OS === 'web'
          ? 'http://localhost:5000/chatHub'
          : `http://${DEV_PC_IP}:5000/chatHub`)

      connection = new signalR.HubConnectionBuilder()
        .withUrl(hubUrl)
        .configureLogging(signalR.LogLevel.None)
        .withAutomaticReconnect([0, 1000, 2000, 5000])
        .build()

      connection.on('IncidentsUpdated', () => {
        loadIncidents()
      })

      connection.start().catch(() => {})
    } catch {
      // Silencioso en modo offline
    }

    return () => {
      if (connection) {
        connection.stop().catch(() => {})
      }
    }
  }, [loadIncidents])

  const handleManualRefresh = async () => {
    setRefreshing(true)
    await loadIncidents()
    setRefreshing(false)
  }

  const handleLocateMe = async () => {
    setIsLocating(true)
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Permiso de ubicación', 'Activa el permiso de ubicación para centrar el mapa en tu posición actual.')
        setIsLocating(false)
        return
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
      const coords = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy || 20)
      }
      setUserCoords(coords)
      setPickedCoords({ lat: coords.lat, lng: coords.lng })
      if (webViewRef.current) {
        webViewRef.current.injectJavaScript(
          `if (window.updateUserLocation) { window.updateUserLocation(${coords.lat}, ${coords.lng}, ${coords.accuracy}); } true;`
        )
      }
    } catch {
      Alert.alert('Aviso GPS', 'No se pudo obtener tu ubicación actual. Verifica que el GPS esté encendido.')
    } finally {
      setIsLocating(false)
    }
  }

  const handleSwitchLayer = (layerId) => {
    setActiveMapStyle(layerId)
    setShowLayerMenu(false)
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if (window.switchMapLayer) { window.switchMapLayer('${layerId}'); } true;`
      )
    }
  }

  const handleToggleSvCoverage = () => {
    const next = !showSvCoverage
    setShowSvCoverage(next)
    setShowLayerMenu(false)
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if (window.toggleSvCoverage) { window.toggleSvCoverage(${next}); } true;`
      )
    }
  }

  const runPlaceSearch = async (rawQuery) => {
    const q = rawQuery.trim()
    if (q.length < 2) {
      setSearchResults([])
      return
    }
    const coordMatch = q.match(/^(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)$/)
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1])
      const lng = parseFloat(coordMatch[2])
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        setSearchResults([{
          id: `coord-${lat}-${lng}`,
          lat,
          lng,
          name: `Coordenadas (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          subtitle: 'Ubicación exacta GPS'
        }])
        setShowSearchResults(true)
        return
      }
    }

    setIsSearching(true)
    try {
      const center = CANTONES_MAP.find((c) => c.name === activeCanton) || CANTONES_MAP[0]
      const merged = []
      const seen = new Set()

      try {
        const pRes = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${center.lat}&lon=${center.lng}&limit=8`)
        if (pRes.ok) {
          const pData = await pRes.json()
          for (const f of (Array.isArray(pData?.features) ? pData.features : [])) {
            const props = f.properties || {}
            if (props.countrycode && props.countrycode.toUpperCase() !== 'CR') continue
            const [lon, lat] = f.geometry?.coordinates || []
            if (lat == null || lon == null) continue
            const title = props.name || props.street || props.locality || props.city || props.county || 'Ubicación'
            const sub = [props.street, props.locality || props.district, props.city || props.county, props.state]
              .filter(Boolean)
              .filter((v, i, arr) => arr.indexOf(v) === i && v !== title)
              .join(', ')
            const key = `${title.toLowerCase()}-${lat.toFixed(3)}-${lon.toFixed(3)}`
            if (seen.has(key)) continue
            seen.add(key)
            merged.push({ id: `ph-${props.osm_id || key}`, lat, lng: lon, name: title, subtitle: sub || 'Costa Rica' })
          }
        }
      } catch { /* fallback to Nominatim */ }

      if (merged.length < 4) {
        try {
          const nRes = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=cr&viewbox=-85.95,11.22,-82.55,8.03&accept-language=es&limit=5&addressdetails=1&dedupe=1&q=${encodeURIComponent(q)}`)
          if (nRes.ok) {
            const nData = await nRes.json()
            for (const item of (Array.isArray(nData) ? nData : [])) {
              const title = item.name || item.display_name?.split(',')[0] || 'Ubicación'
              const lat = parseFloat(item.lat)
              const lng = parseFloat(item.lon)
              const key = `${title.toLowerCase()}-${lat.toFixed(3)}-${lng.toFixed(3)}`
              if (seen.has(key)) continue
              seen.add(key)
              merged.push({ id: `nom-${item.place_id}`, lat, lng, name: title, subtitle: item.display_name || 'Costa Rica' })
            }
          }
        } catch { /* ignore */ }
      }

      setSearchResults(merged.slice(0, 6))
      setShowSearchResults(true)
    } finally {
      setIsSearching(false)
    }
  }

  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 2) {
      setSearchResults([])
      setShowSearchResults(false)
      return
    }
    const timer = setTimeout(() => {
      runPlaceSearch(q)
    }, 400)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const handleSelectSearchResult = (place) => {
    if (!place) return
    setSearchQuery(place.name)
    setShowSearchResults(false)
    setIsSearchExpanded(false)
    setPickedCoords({ lat: place.lat, lng: place.lng })
    if (webViewRef.current) {
      const safeName = JSON.stringify(place.name)
      const safeSub = JSON.stringify(place.subtitle || '')
      webViewRef.current.injectJavaScript(
        `if (window.focusSearchLocation) { window.focusSearchLocation(${place.lat}, ${place.lng}, ${safeName}, ${safeSub}); } true;`
      )
    }
  }

  const handleClearSearch = () => {
    setSearchQuery('')
    setSearchResults([])
    setShowSearchResults(false)
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if (window.clearSearchLocation) { window.clearSearchLocation(); } true;`
      )
    }
  }

  const handleClearPicked = () => {
    setPickedCoords(null)
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if (window.clearPickedLocation) { window.clearPickedLocation(); } true;`
      )
    }
  }

  const filteredIncidents = useMemo(() => {
    const now = Date.now()
    return incidents.filter((item) => {
      if (activeCategory !== 'Todos' && item.category !== activeCategory) {
        return false
      }
      if (timeFilter !== 'todos') {
        const rawDate = item.createdAt || item.date || item.reportedAt
        if (rawDate) {
          const parsed = new Date(rawDate).getTime()
          if (!Number.isNaN(parsed)) {
            const diffHours = (now - parsed) / (1000 * 60 * 60)
            if (timeFilter === '24h' && diffHours > 24) return false
            if (timeFilter === 'semana' && diffHours > 24 * 7) return false
          }
        }
      }
      return Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lng))
    })
  }, [incidents, activeCategory, timeFilter])

  const mapHtml = useMemo(() => {
    const markersPayload = JSON.stringify(
      filteredIncidents.map((i) => ({
        id: i.id,
        lat: Number(i.lat),
        lng: Number(i.lng),
        title: i.title || 'Incidente',
        category: i.category || 'Otro',
        status: i.status || 'Pendiente',
        location: i.location || '',
        description: i.description || '',
        ticketCode: i.ticketCode || `#${i.id}`,
        color: getCategoryColor(i.category),
      }))
    )

    const cantonObj = CANTONES_MAP.find((c) => c.name === activeCanton) || CANTONES_MAP[0]
    const initialCenter = userCoords
      ? { lat: userCoords.lat, lng: userCoords.lng, zoom: 15 }
      : cantonObj

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: ${isDark ? '#0b1120' : '#f1f5f9'}; }
    .leaflet-control-zoom { margin-top: 10px !important; margin-left: 10px !important; border: none !important; box-shadow: 0 2px 10px rgba(0,0,0,0.18) !important; }
    .leaflet-control-zoom a { width: 32px !important; height: 32px !important; line-height: 32px !important; border-radius: 8px !important; margin-bottom: 4px; color: #0f172a !important; font-weight: 700 !important; }
    .popup-card { font-family: -apple-system, BlinkMacSystemFont, sans-serif; min-width: 185px; }
    .popup-ticket { font-size: 11px; font-weight: 700; color: #0284c7; margin-bottom: 2px; }
    .popup-title { font-size: 13px; font-weight: 700; color: #0f172a; margin-bottom: 4px; }
    .popup-meta { font-size: 11px; color: #475569; margin-bottom: 8px; }
    .popup-btn { display: inline-block; background: #0284c7; color: #fff; padding: 5px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; border: none; cursor: pointer; }
    .custom-cluster-badge {
      width: 34px; height: 34px; border-radius: 50%;
      background: #0284c7; color: #fff; border: 3px solid #fff;
      display: flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 13px; box-shadow: 0 3px 10px rgba(2,132,199,0.45);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map', { zoomControl: true }).setView([${initialCenter.lat}, ${initialCenter.lng}], ${initialCenter.zoom});

    const layers = {
      'google-calles': L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&scale=2&hl=es&x={x}&y={y}&z={z}', { subdomains: ['0','1','2','3'], tileSize: 256, maxZoom: 21, maxNativeZoom: 19, detectRetina: true, attribution: '&copy; Google' }),
      'google-hibrido': L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&scale=2&hl=es&x={x}&y={y}&z={z}', { subdomains: ['0','1','2','3'], tileSize: 256, maxZoom: 21, maxNativeZoom: 19, detectRetina: true, attribution: '&copy; Google' }),
      'google-terreno': L.tileLayer('https://mt{s}.google.com/vt/lyrs=p&scale=2&hl=es&x={x}&y={y}&z={z}', { subdomains: ['0','1','2','3'], tileSize: 256, maxZoom: 21, maxNativeZoom: 19, detectRetina: true, attribution: '&copy; Google' }),
    };

    let currentLayer = layers['${activeMapStyle}'] || layers['google-calles'];
    currentLayer.addTo(map);

    window.switchMapLayer = function(id) {
      if (!layers[id]) return;
      if (currentLayer && map.hasLayer(currentLayer)) map.removeLayer(currentLayer);
      currentLayer = layers[id];
      currentLayer.addTo(map);
    };

    const svCoverageLayer = L.tileLayer(
      'https://maps.googleapis.com/maps/vt?pb=!1m5!1m4!1i{z}!2i{x}!3i{y}!4i256!2m8!1e2!2ssvv!4m2!1scb_client!2sapiv3!4m2!1scc!2s*211m3*211e3*212b1*213e2*211m3*211e2*212b1*213e2!3m3!3sUS!12m1!1e68!4e0',
      { maxZoom: 21, maxNativeZoom: 19, opacity: 0.85, zIndex: 500 }
    );
    window.toggleSvCoverage = function(enabled) {
      if (enabled) {
        if (!map.hasLayer(svCoverageLayer)) svCoverageLayer.addTo(map);
      } else {
        if (map.hasLayer(svCoverageLayer)) map.removeLayer(svCoverageLayer);
      }
    };

    let searchMarker = null;
    window.clearSearchLocation = function() {
      if (searchMarker) {
        map.removeLayer(searchMarker);
        searchMarker = null;
      }
    };
    window.focusSearchLocation = function(lat, lng, title, subtitle) {
      window.clearSearchLocation();
      const esc = (v) => String(v || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      searchMarker = L.circleMarker([lat, lng], {
        radius: 9,
        fillColor: '#ef4444',
        color: '#ffffff',
        weight: 3,
        fillOpacity: 1
      }).addTo(map).bindPopup(
        '<div class="popup-card">' +
          '<div class="popup-ticket">📍 ' + esc(title) + '</div>' +
          '<div class="popup-meta">' + esc(subtitle) + '</div>' +
          '<button class="popup-btn" onclick="window.ReactNativeWebView.postMessage(JSON.stringify({ type: \\'streetview\\', lat: ' + lat + ', lng: ' + lng + ' }))">Street View 360°</button>' +
        '</div>'
      ).openPopup();
      map.flyTo([lat, lng], 17, { duration: 0.6 });
    };

    const clusterGroup = typeof L.markerClusterGroup === 'function'
      ? L.markerClusterGroup({
          showCoverageOnHover: false,
          maxClusterRadius: 42,
          spiderfyOnMaxZoom: true,
          iconCreateFunction: function(cluster) {
            return L.divIcon({
              html: '<div class="custom-cluster-badge">' + cluster.getChildCount() + '</div>',
              className: '',
              iconSize: [34, 34]
            });
          }
        })
      : L.layerGroup();

    const markers = ${markersPayload};
    markers.forEach((m) => {
      const marker = L.circleMarker([m.lat, m.lng], {
        radius: 9,
        fillColor: m.color,
        color: '#ffffff',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.92
      });

      const esc = (v) => String(v || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeTitle = esc(m.title);
      const safeLoc = esc(m.location);
      const safeTicket = esc(m.ticketCode);
      const safeStatus = esc(m.status);

      marker.bindPopup(
        '<div class="popup-card">' +
          '<div class="popup-ticket">' + safeTicket + ' • ' + safeStatus + '</div>' +
          '<div class="popup-title">' + safeTitle + '</div>' +
          '<div class="popup-meta">' + safeLoc + '</div>' +
          '<button class="popup-btn" onclick="window.ReactNativeWebView.postMessage(JSON.stringify({ type: \\'track\\', ticketCode: \\'' + safeTicket + '\\' }))">Ver seguimiento</button> ' +
          '<button class="popup-btn" style="background:#0f766e;margin-left:4px;" onclick="window.ReactNativeWebView.postMessage(JSON.stringify({ type: \\'streetview\\', lat: ' + m.lat + ', lng: ' + m.lng + ' }))">Street View</button>' +
        '</div>'
      );

      marker.on('click', () => {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'select_incident', incident: m }));
      });

      clusterGroup.addLayer(marker);
    });
    clusterGroup.addTo(map);

    let userDot = null;
    let userCircle = null;
    window.updateUserLocation = function(lat, lng, acc) {
      if (userDot) map.removeLayer(userDot);
      if (userCircle) map.removeLayer(userCircle);
      userCircle = L.circle([lat, lng], {
        radius: acc || 25,
        color: '#2563eb',
        fillColor: '#3b82f6',
        fillOpacity: 0.16,
        weight: 1.5
      }).addTo(map);
      userDot = L.circleMarker([lat, lng], {
        radius: 8,
        color: '#ffffff',
        fillColor: '#2563eb',
        fillOpacity: 1,
        weight: 3
      }).addTo(map).bindPopup('<b>Tu ubicación actual</b><br/>Precisión ±' + Math.round(acc || 20) + ' m').openPopup();
      map.setView([lat, lng], 16);
    };

    ${userCoords ? `window.updateUserLocation(${userCoords.lat}, ${userCoords.lng}, ${userCoords.accuracy});` : ''}

    let pickMarker = null;
    window.clearPickedLocation = function() {
      if (pickMarker) {
        map.removeLayer(pickMarker);
        pickMarker = null;
      }
    };

    map.on('click', function(e) {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      if (pickMarker) map.removeLayer(pickMarker);
      pickMarker = L.circleMarker([lat, lng], {
        radius: 8,
        color: '#ffffff',
        fillColor: '#dc2626',
        fillOpacity: 0.96,
        weight: 3
      }).addTo(map);
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pick_location', lat, lng }));
    });
  </script>
</body>
</html>`
  }, [filteredIncidents, activeCanton, activeMapStyle, isDark, userCoords])

  const handleWebViewMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'track' && msg.ticketCode && navigation) {
        navigation.navigate('Rastrear', { code: msg.ticketCode })
      } else if (msg.type === 'streetview' && msg.lat && msg.lng) {
        setStreetViewTarget({ lat: msg.lat, lng: msg.lng, label: 'Street View 360°' })
      } else if (msg.type === 'select_incident' && msg.incident) {
        setSelectedIncident(msg.incident)
      } else if (msg.type === 'pick_location' && Number.isFinite(msg.lat) && Number.isFinite(msg.lng)) {
        setPickedCoords({ lat: msg.lat, lng: msg.lng })
      }
    } catch {
      // Ignorar mensajes malformados
    }
  }

  const handleReportAtCoords = (coords) => {
    if (!navigation) return
    const target = coords || pickedCoords || userCoords || CANTONES_MAP.find((c) => c.name === activeCanton)
    navigation.navigate('Reportar', {
      lat: target?.lat,
      lng: target?.lng
    })
  }

  return (
    <View style={styles.screen}>
      {/* Fila 1: Selector de cantón + Mi ubicación + contador */}
      <View style={styles.topBar}>
        <View style={styles.cantonSegment}>
          {CANTONES_MAP.map((c) => {
            const active = activeCanton === c.name && !userCoords
            return (
              <TouchableOpacity
                key={c.name}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => {
                  setUserCoords(null)
                  setActiveCanton(c.name)
                }}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]} numberOfLines={1}>
                  {c.name}
                </Text>
              </TouchableOpacity>
            )
          })}
          <TouchableOpacity
            style={[styles.segmentBtn, styles.segmentGpsBtn, userCoords && styles.segmentBtnActive]}
            onPress={handleLocateMe}
            disabled={isLocating}
          >
            {isLocating ? (
              <ActivityIndicator size="small" color={userCoords ? '#ffffff' : colors.primary} />
            ) : (
              <Ionicons name="locate" size={13} color={userCoords ? '#ffffff' : colors.primary} />
            )}
            <Text style={[styles.segmentText, userCoords ? styles.segmentTextActive : { color: colors.primary }]} numberOfLines={1}>
              GPS
            </Text>
          </TouchableOpacity>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countBadgeText}>{filteredIncidents.length}</Text>
        </View>
      </View>

      {/* Fila 2: Categorías horizontales */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.categoriesScroll}
        contentContainerStyle={styles.chipsRow}
      >
        {CATEGORIES.map((cat) => {
          const active = activeCategory === cat.name
          return (
            <TouchableOpacity
              key={cat.name}
              style={[
                styles.chip,
                active && { backgroundColor: cat.color, borderColor: cat.color }
              ]}
              onPress={() => setActiveCategory(cat.name)}
            >
              <Animated.View
                style={[
                  styles.dot,
                  {
                    backgroundColor: active ? '#ffffff' : cat.color,
                    opacity: dotPulse,
                    transform: [{ scale: dotPulse.interpolate({ inputRange: [0.35, 1], outputRange: [1.2, 1] }) }]
                  }
                ]}
              />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat.name}</Text>
            </TouchableOpacity>
          )
        })}
      </ScrollView>

      {/* Fila 3: Período compacto + indicador de ubicación actual */}
      <View style={styles.subBar}>
        <View style={styles.timePillsWrap}>
          {TIME_FILTERS.map((tf) => {
            const active = timeFilter === tf.id
            return (
              <TouchableOpacity
                key={tf.id}
                style={[styles.timePill, active && styles.timePillActive]}
                onPress={() => setTimeFilter(tf.id)}
              >
                <Text style={[styles.timePillText, active && styles.timePillTextActive]}>
                  {tf.label}
                </Text>
              </TouchableOpacity>
            )
          })}
        </View>

        <TouchableOpacity
          style={[styles.myLocationPill, userCoords && styles.myLocationPillActive]}
          onPress={handleLocateMe}
          disabled={isLocating}
        >
          <Ionicons name="navigate" size={12} color={userCoords ? '#ffffff' : colors.primary} />
          <Text style={[styles.myLocationPillText, userCoords && { color: '#ffffff' }]} numberOfLines={1}>
            {userCoords ? `±${userCoords.accuracy}m` : 'Mi ubicación'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Mapa protagonista */}
      <View style={styles.mapContainer}>
        {loading ? (
          <View style={styles.mapLoading}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.mapLoadingText}>Cargando mapa cantonal...</Text>
          </View>
        ) : (
          <WebView
            ref={webViewRef}
            originWhitelist={['*']}
            source={{ html: mapHtml }}
            style={styles.webview}
            onMessage={handleWebViewMessage}
            javaScriptEnabled
            domStorageEnabled
          />
        )}

        {/* Buscador flotante minimizable (CR) */}
        <View style={isSearchExpanded ? styles.mobileSearchWrapExpanded : styles.mobileSearchWrapCollapsed}>
          {!isSearchExpanded ? (
            <TouchableOpacity
              style={styles.mobileSearchCollapsedBtn}
              onPress={() => setIsSearchExpanded(true)}
              activeOpacity={0.85}
            >
              <Ionicons name="search" size={14} color={colors.primary} />
              <Text style={styles.mobileSearchCollapsedText} numberOfLines={1}>
                {searchQuery ? searchQuery : 'Buscar lugar'}
              </Text>
            </TouchableOpacity>
          ) : (
            <View>
              <View style={styles.mobileSearchBar}>
                <Ionicons name="search" size={15} color={colors.primary} />
                <TextInput
                  style={styles.mobileSearchInput}
                  placeholder="Calle, lugar o cantón en CR..."
                  placeholderTextColor={colors.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoFocus
                  returnKeyType="search"
                  onSubmitEditing={() => {
                    if (searchResults.length > 0) handleSelectSearchResult(searchResults[0])
                    else runPlaceSearch(searchQuery)
                  }}
                />
                {isSearching && <ActivityIndicator size="small" color={colors.primary} />}
                {!!searchQuery && !isSearching && (
                  <TouchableOpacity onPress={handleClearSearch} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                    <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() => {
                    setShowSearchResults(false)
                    setIsSearchExpanded(false)
                  }}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Ionicons name="chevron-up" size={17} color={colors.textMain} />
                </TouchableOpacity>
              </View>
              {showSearchResults && (
                <View style={styles.mobileSearchDropdown}>
                  {searchResults.length === 0 ? (
                    <Text style={styles.mobileSearchEmpty}>Sin resultados en Costa Rica.</Text>
                  ) : (
                    searchResults.map((place) => (
                      <TouchableOpacity
                        key={place.id}
                        style={styles.mobileSearchItem}
                        onPress={() => handleSelectSearchResult(place)}
                      >
                        <Ionicons name="location" size={14} color="#ef4444" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.mobileSearchItemTitle} numberOfLines={1}>{place.name}</Text>
                          <Text style={styles.mobileSearchItemSub} numberOfLines={1}>{place.subtitle}</Text>
                        </View>
                      </TouchableOpacity>
                    ))
                  )}
                </View>
              )}
            </View>
          )}
        </View>

        {/* Controles flotantes derecha: Capas y Refrescar */}
        <View style={styles.floatingRightControls}>
          <TouchableOpacity
            style={[styles.fabCircle, showLayerMenu && styles.fabCircleActive]}
            onPress={() => setShowLayerMenu((prev) => !prev)}
            activeOpacity={0.85}
          >
            <Ionicons name="layers" size={18} color={showLayerMenu ? '#ffffff' : colors.textMain} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.fabCircle}
            onPress={handleManualRefresh}
            disabled={refreshing}
            activeOpacity={0.85}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="refresh" size={18} color={colors.textMain} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.fabCircle, { backgroundColor: '#0f766e', borderColor: '#0f766e' }]}
            onPress={() => {
              const cantonObj = CANTONES_MAP.find((c) => c.name === activeCanton) || CANTONES_MAP[0]
              const target = pickedCoords || selectedIncident || userCoords || cantonObj
              setStreetViewTarget({
                lat: target.lat,
                lng: target.lng,
                label: selectedIncident ? selectedIncident.title : `Street View (${activeCanton})`
              })
            }}
            activeOpacity={0.85}
          >
            <Ionicons name="walk" size={18} color="#ffffff" />
          </TouchableOpacity>
        </View>

        {/* Botón flotante abajo-derecha: Centrar en mi ubicación actual */}
        <TouchableOpacity
          style={[styles.fabGpsBottom, userCoords && styles.fabCircleActive]}
          onPress={handleLocateMe}
          disabled={isLocating}
          activeOpacity={0.88}
        >
          {isLocating ? (
            <ActivityIndicator size="small" color={userCoords ? '#ffffff' : colors.primary} />
          ) : (
            <Ionicons name="locate" size={20} color={userCoords ? '#ffffff' : colors.primary} />
          )}
        </TouchableOpacity>

        {/* Menú desplegable de capas Google Maps */}
        {showLayerMenu && (
          <View style={styles.layerPopover}>
            <Text style={styles.layerPopoverTitle}>Tipo de mapa</Text>
            {MAP_LAYERS.map((layer) => {
              const active = activeMapStyle === layer.id
              return (
                <TouchableOpacity
                  key={layer.id}
                  style={[styles.layerOption, active && styles.layerOptionActive]}
                  onPress={() => handleSwitchLayer(layer.id)}
                >
                  <Ionicons
                    name={layer.icon}
                    size={15}
                    color={active ? '#ffffff' : colors.textMain}
                  />
                  <Text style={[styles.layerOptionText, active && styles.layerOptionTextActive]}>
                    {layer.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
            <TouchableOpacity
              style={[styles.layerOption, showSvCoverage && styles.layerOptionActive]}
              onPress={handleToggleSvCoverage}
            >
              <Ionicons
                name="eye"
                size={15}
                color={showSvCoverage ? '#ffffff' : colors.primary}
              />
              <Text style={[styles.layerOptionText, showSvCoverage && styles.layerOptionTextActive]}>
                Cobertura SV
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Pill flotante cuando se marca un punto en el mapa */}
        {pickedCoords && (
          <View style={styles.floatingPickedWrap}>
            <TouchableOpacity
              style={styles.floatingPickedAction}
              onPress={() => handleReportAtCoords(pickedCoords)}
              activeOpacity={0.9}
            >
              <Ionicons name="pin" size={15} color="#ffffff" />
              <Text style={styles.floatingPickedText} numberOfLines={1}>
                Reportar en este punto
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.floatingPickedClose}
              onPress={handleClearPicked}
              activeOpacity={0.85}
            >
              <Ionicons name="close" size={16} color="#ffffff" />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Tarjeta compacta del incidente seleccionado */}
      {selectedIncident && (
        <View style={styles.selectedCard}>
          <View style={styles.selectedHeader}>
            <View style={[styles.selectedBadge, { backgroundColor: selectedIncident.color }]}>
              <Text style={styles.selectedBadgeText}>{selectedIncident.category}</Text>
            </View>
            <Text style={styles.selectedTicket} numberOfLines={1}>
              {selectedIncident.ticketCode} • {selectedIncident.status}
            </Text>
            <TouchableOpacity onPress={() => setSelectedIncident(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
          <Text style={styles.selectedTitle} numberOfLines={1}>{selectedIncident.title}</Text>
          {!!selectedIncident.location && (
            <Text style={styles.selectedLocation} numberOfLines={1}>{selectedIncident.location}</Text>
          )}
          <View style={styles.selectedActions}>
            <TouchableOpacity
              style={styles.selectedBtnPrimary}
              onPress={() => navigation.navigate('Rastrear', { code: selectedIncident.ticketCode })}
            >
              <Ionicons name="search" size={14} color="#ffffff" />
              <Text style={styles.selectedBtnText}>Seguimiento</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.selectedBtnSecondary}
              onPress={() => handleReportAtCoords({ lat: selectedIncident.lat, lng: selectedIncident.lng })}
            >
              <Ionicons name="add-circle-outline" size={14} color={colors.primary} />
              <Text style={styles.selectedBtnSecondaryText}>Reportar cerca</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.selectedBtnPrimary, { backgroundColor: '#0f766e' }]}
              onPress={() => setStreetViewTarget({
                lat: selectedIncident.lat,
                lng: selectedIncident.lng,
                label: selectedIncident.title
              })}
            >
              <Ionicons name="eye-outline" size={14} color="#ffffff" />
              <Text style={styles.selectedBtnText}>Street View</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Barra inferior fija que cabe holgada en cualquier ancho */}
      <View style={styles.bottomActionsRow}>
        <TouchableOpacity
          style={styles.btnReportMain}
          onPress={() => handleReportAtCoords()}
          activeOpacity={0.88}
        >
          <Ionicons name="megaphone" size={16} color="#ffffff" />
          <Text style={styles.btnBottomText} numberOfLines={1}>Reportar</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.btnOpenWeb}
          onPress={() => Linking.openURL(`${WEB_APP_URL}/map`)}
          activeOpacity={0.88}
        >
          <Ionicons name="open-outline" size={16} color="#ffffff" />
          <Text style={styles.btnBottomText} numberOfLines={1}>Mapa Web</Text>
        </TouchableOpacity>
      </View>

      {/* Modal in-app de Google Street View 360° */}
      <Modal
        visible={!!streetViewTarget}
        animationType="slide"
        supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={() => setStreetViewTarget(null)}
      >
        <View style={{ flex: 1, backgroundColor: '#0b1120' }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 14,
            paddingTop: Platform.OS === 'ios' ? (isLandscape ? 14 : 50) : 14,
            paddingBottom: 12,
            backgroundColor: '#0f766e',
          }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 15 }} numberOfLines={1}>
                🚶 {streetViewTarget?.label || 'Street View 360°'}
              </Text>
              {streetViewTarget && (
                <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11.5 }}>
                  {Number(streetViewTarget.lat).toFixed(5)}, {Number(streetViewTarget.lng).toFixed(5)}
                </Text>
              )}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity
                onPress={() => {
                  if (!streetViewTarget) return
                  const lat = Number(streetViewTarget.lat).toFixed(5)
                  const lng = Number(streetViewTarget.lng).toFixed(5)
                  const url = streetViewMode === 'satellite'
                    ? `https://www.google.com/maps/@${lat},${lng},19z/data=!3m1!1e3`
                    : `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`
                  Linking.openURL(url)
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  backgroundColor: 'rgba(255,255,255,0.22)',
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                }}
              >
                <Ionicons name="open-outline" size={15} color="#ffffff" />
                <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 12 }}>Abrir app</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setStreetViewTarget(null)
                  setStreetViewMode('streetview')
                }}
                style={{
                  backgroundColor: 'rgba(255,255,255,0.2)',
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 8,
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 13 }}>Cerrar</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 12,
            paddingVertical: 8,
            backgroundColor: '#111827',
          }}>
            <TouchableOpacity
              onPress={() => setStreetViewMode('streetview')}
              style={{
                flex: 1,
                paddingVertical: 7,
                borderRadius: 999,
                alignItems: 'center',
                backgroundColor: streetViewMode === 'streetview' ? '#0f766e' : '#1f2937',
              }}
            >
              <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 12 }}>🚶 Street View 360°</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setStreetViewMode('satellite')}
              style={{
                flex: 1,
                paddingVertical: 7,
                borderRadius: 999,
                alignItems: 'center',
                backgroundColor: streetViewMode === 'satellite' ? '#0f766e' : '#1f2937',
              }}
            >
              <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 12 }}>🛰️ Vista Satélite</Text>
            </TouchableOpacity>
          </View>

          {streetViewTarget && (() => {
            const lat = Number(streetViewTarget.lat).toFixed(5)
            const lng = Number(streetViewTarget.lng).toFixed(5)
            const embedUrl = streetViewMode === 'satellite'
              ? `https://maps.google.com/maps?q=${lat},${lng}&t=k&z=19&output=embed`
              : `https://maps.google.com/maps?q=${lat},${lng}&layer=c&cbll=${lat},${lng}&cbp=12,0,0,0,0&output=svembed`
            const embedHtml = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #0b1120; }
    iframe { width: 100%; height: 100%; border: 0; display: block; }
  </style>
</head>
<body>
  <iframe src="${embedUrl}" allowfullscreen loading="eager"></iframe>
</body>
</html>`
            return (
              <WebView
                key={`${streetViewMode}-${lat}-${lng}`}
                originWhitelist={['*']}
                source={{ html: embedHtml, baseUrl: 'https://maps.google.com' }}
                userAgent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
                onShouldStartLoadWithRequest={(req) => req.url.startsWith('http://') || req.url.startsWith('https://') || req.url === 'about:blank'}
                style={{ flex: 1, backgroundColor: '#0b1120' }}
                javaScriptEnabled
                domStorageEnabled
                setSupportMultipleWindows={false}
              />
            )
          })()}
        </View>
      </Modal>
    </View>
  )
}

const createStyles = (colors, shadows, isDark) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.bgPage,
      paddingHorizontal: 10,
      paddingTop: 8,
      paddingBottom: 10,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 6,
    },
    cantonSegment: {
      flex: 1,
      flexDirection: 'row',
      backgroundColor: colors.bgCard,
      borderRadius: 11,
      padding: 3,
      borderWidth: 1,
      borderColor: colors.border,
    },
    segmentBtn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 6,
      paddingHorizontal: 4,
      borderRadius: 8,
    },
    segmentGpsBtn: {
      flexDirection: 'row',
      gap: 3,
    },
    segmentBtnActive: {
      backgroundColor: colors.primary,
    },
    segmentText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.textMuted,
    },
    segmentTextActive: {
      color: '#ffffff',
    },
    countBadge: {
      minWidth: 32,
      height: 32,
      borderRadius: 9,
      backgroundColor: colors.primarySubtle,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    countBadgeText: {
      fontSize: 12.5,
      fontWeight: '800',
      color: colors.primary,
    },
    categoriesScroll: {
      flexGrow: 0,
      marginBottom: 6,
    },
    chipsRow: {
      gap: 6,
      paddingVertical: 2,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    chipText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.textMain,
    },
    chipTextActive: {
      color: '#ffffff',
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    subBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
      gap: 8,
    },
    timePillsWrap: {
      flexDirection: 'row',
      gap: 5,
    },
    timePill: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
    },
    timePillActive: {
      backgroundColor: colors.primarySubtle,
      borderColor: colors.primary,
    },
    timePillText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.textMuted,
    },
    timePillTextActive: {
      color: colors.primary,
    },
    myLocationPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: colors.primarySubtle,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    myLocationPillActive: {
      backgroundColor: colors.primary,
    },
    myLocationPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primary,
    },
    mapContainer: {
      flex: 1,
      minHeight: 240,
      borderRadius: 14,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bgCard,
      position: 'relative',
      marginBottom: 8,
      ...shadows.md,
    },
    webview: {
      flex: 1,
    },
    mapLoading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    mapLoadingText: {
      fontSize: 13,
      color: colors.textMuted,
      fontWeight: '600',
    },
    floatingRightControls: {
      position: 'absolute',
      top: 10,
      right: 10,
      gap: 7,
    },
    fabCircle: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.95)',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.md,
    },
    fabGpsBottom: {
      position: 'absolute',
      bottom: 60,
      right: 10,
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.96)',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.md,
    },
    fabCircleActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    layerPopover: {
      position: 'absolute',
      top: 10,
      right: 54,
      width: 140,
      backgroundColor: colors.bgCard,
      borderRadius: 12,
      padding: 7,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 3,
      ...shadows.md,
    },
    layerPopoverTitle: {
      fontSize: 10.5,
      fontWeight: '800',
      color: colors.textMuted,
      textTransform: 'uppercase',
      paddingHorizontal: 6,
      marginBottom: 2,
    },
    layerOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 6,
      paddingHorizontal: 8,
      borderRadius: 8,
    },
    layerOptionActive: {
      backgroundColor: colors.primary,
    },
    layerOptionText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMain,
    },
    layerOptionTextActive: {
      color: '#ffffff',
    },
    floatingPickedWrap: {
      position: 'absolute',
      bottom: 10,
      left: 10,
      right: 60,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    floatingPickedAction: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: '#dc2626',
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: 11,
      ...shadows.md,
    },
    floatingPickedText: {
      color: '#ffffff',
      fontSize: 12,
      fontWeight: '800',
    },
    floatingPickedClose: {
      width: 36,
      height: 36,
      borderRadius: 11,
      backgroundColor: 'rgba(15, 23, 42, 0.85)',
      alignItems: 'center',
      justifyContent: 'center',
      ...shadows.md,
    },
    mobileSearchWrapCollapsed: {
      position: 'absolute',
      top: 10,
      left: 52,
      zIndex: 25,
    },
    mobileSearchWrapExpanded: {
      position: 'absolute',
      top: 10,
      left: 52,
      right: 54,
      zIndex: 30,
    },
    mobileSearchCollapsedBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 7,
      maxWidth: 170,
      ...shadows.md,
    },
    mobileSearchCollapsedText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMain,
    },
    mobileSearchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 6,
      ...shadows.md,
    },
    mobileSearchInput: {
      flex: 1,
      fontSize: 12.5,
      color: colors.textMain,
      paddingVertical: 2,
    },
    mobileSearchDropdown: {
      marginTop: 5,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      overflow: 'hidden',
      maxHeight: 200,
      ...shadows.md,
    },
    mobileSearchItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    mobileSearchItemTitle: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.textMain,
    },
    mobileSearchItemSub: {
      fontSize: 11,
      color: colors.textMuted,
    },
    mobileSearchEmpty: {
      padding: 10,
      fontSize: 12,
      color: colors.textMuted,
      textAlign: 'center',
    },
    selectedCard: {
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      padding: 10,
      marginBottom: 8,
      ...shadows.sm,
    },
    selectedHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      marginBottom: 4,
    },
    selectedBadge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    selectedBadgeText: {
      color: '#ffffff',
      fontSize: 10.5,
      fontWeight: '700',
    },
    selectedTicket: {
      flex: 1,
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.primary,
    },
    selectedTitle: {
      fontSize: 13.5,
      fontWeight: '800',
      color: colors.textMain,
      marginBottom: 2,
    },
    selectedLocation: {
      fontSize: 11.5,
      color: colors.textMuted,
      marginBottom: 8,
    },
    selectedActions: {
      flexDirection: 'row',
      gap: 8,
    },
    selectedBtnPrimary: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: colors.primary,
      paddingVertical: 7,
      borderRadius: 8,
    },
    selectedBtnText: {
      color: '#ffffff',
      fontSize: 12,
      fontWeight: '700',
    },
    selectedBtnSecondary: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: colors.primarySubtle,
      paddingVertical: 7,
      borderRadius: 8,
    },
    selectedBtnSecondaryText: {
      color: colors.primary,
      fontSize: 12,
      fontWeight: '700',
    },
    bottomActionsRow: {
      flexDirection: 'row',
      gap: 8,
    },
    btnReportMain: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 11,
      borderRadius: 11,
      gap: 6,
      backgroundColor: colors.cne,
      ...shadows.sm,
    },
    btnOpenWeb: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 11,
      borderRadius: 11,
      gap: 6,
      backgroundColor: colors.primaryDark,
      ...shadows.sm,
    },
    btnBottomText: {
      color: '#ffffff',
      fontSize: 13,
      fontWeight: '800',
    },
  })
