import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Alert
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
  { id: 'google-hibrido', label: 'Híbrido', icon: 'layers-outline' },
  { id: 'google-satelite', label: 'Satélite', icon: 'earth-outline' },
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

export default function MapScreen({ navigation }) {
  const { colors, shadows, isDark } = useAppTheme()
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows])
  const webViewRef = useRef(null)

  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [activeCategory, setActiveCategory] = useState('Todos')
  const [timeFilter, setTimeFilter] = useState('todos')
  const [activeCanton, setActiveCanton] = useState('Cartago')
  const [activeMapStyle, setActiveMapStyle] = useState('google-calles')
  const [isLocating, setIsLocating] = useState(false)
  const [userCoords, setUserCoords] = useState(null)
  const [pickedCoords, setPickedCoords] = useState(null)
  const [selectedIncident, setSelectedIncident] = useState(null)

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

  const onRefresh = async () => {
    setRefreshing(true)
    await loadIncidents()
    setRefreshing(false)
  }

  const handleLocateMe = async () => {
    setIsLocating(true)
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Permiso de ubicación', 'Activa el permiso de ubicación para centrar el mapa en tu posición.')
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
    if (webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if (window.switchMapLayer) { window.switchMapLayer('${layerId}'); } true;`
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
    .popup-card { font-family: -apple-system, BlinkMacSystemFont, sans-serif; min-width: 190px; }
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
    const map = L.map('map').setView([${initialCenter.lat}, ${initialCenter.lng}], ${initialCenter.zoom});

    const layers = {
      'google-calles': L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { subdomains: ['0','1','2','3'], maxZoom: 20, attribution: '&copy; Google' }),
      'google-hibrido': L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { subdomains: ['0','1','2','3'], maxZoom: 20, attribution: '&copy; Google' }),
      'google-satelite': L.tileLayer('https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', { subdomains: ['0','1','2','3'], maxZoom: 20, attribution: '&copy; Google' }),
      'google-terreno': L.tileLayer('https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}', { subdomains: ['0','1','2','3'], maxZoom: 20, attribution: '&copy; Google' }),
    };

    let currentLayer = layers['${activeMapStyle}'] || layers['google-calles'];
    currentLayer.addTo(map);

    window.switchMapLayer = function(id) {
      if (!layers[id]) return;
      if (currentLayer && map.hasLayer(currentLayer)) map.removeLayer(currentLayer);
      currentLayer = layers[id];
      currentLayer.addTo(map);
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
          '<button class="popup-btn" onclick="window.ReactNativeWebView.postMessage(JSON.stringify({ type: \\'track\\', ticketCode: \\'' + safeTicket + '\\' }))">Ver seguimiento</button>' +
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
    map.on('click', function(e) {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      if (pickMarker) map.removeLayer(pickMarker);
      pickMarker = L.circleMarker([lat, lng], {
        radius: 7,
        color: '#ffffff',
        fillColor: '#dc2626',
        fillOpacity: 0.95,
        weight: 2.5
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
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
    >
      {/* Cabecera de Cantón + Botón GPS */}
      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Mapa Cantonal</Text>
        <View style={styles.headerBadgesRow}>
          <Text style={styles.countBadge}>{filteredIncidents.length} pines</Text>
          <TouchableOpacity
            style={styles.gpsBtn}
            onPress={handleLocateMe}
            disabled={isLocating}
            activeOpacity={0.8}
          >
            {isLocating ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="locate" size={14} color="#ffffff" />
            )}
            <Text style={styles.gpsBtnText}>Mi ubicación</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Selector de Cantón */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {CANTONES_MAP.map((c) => {
          const active = activeCanton === c.name && !userCoords
          return (
            <TouchableOpacity
              key={c.name}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                setUserCoords(null)
                setActiveCanton(c.name)
              }}
            >
              <Ionicons name="location" size={13} color={active ? '#ffffff' : colors.primary} />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
            </TouchableOpacity>
          )
        })}
      </ScrollView>

      {/* Selector de Capas Google Maps */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {MAP_LAYERS.map((layer) => {
          const active = activeMapStyle === layer.id
          return (
            <TouchableOpacity
              key={layer.id}
              style={[styles.chip, active && styles.chipLayerActive]}
              onPress={() => handleSwitchLayer(layer.id)}
            >
              <Ionicons name={layer.icon} size={13} color={active ? '#ffffff' : colors.textMuted} />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{layer.label}</Text>
            </TouchableOpacity>
          )
        })}
      </ScrollView>

      {/* Filtros por categoría */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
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
              <View style={[styles.dot, { backgroundColor: active ? '#ffffff' : cat.color }]} />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat.name}</Text>
            </TouchableOpacity>
          )
        })}
      </ScrollView>

      {/* Filtro por período de tiempo */}
      <View style={styles.timeFilterRow}>
        <View style={styles.timeFilterLabelWrap}>
          <Ionicons name="time-outline" size={13} color={colors.textMuted} />
          <Text style={styles.timeFilterLabel}>Período:</Text>
        </View>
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
      </View>

      {/* Mapa Interactivo Embebido */}
      <View style={styles.mapCard}>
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
      </View>

      {/* Barra de punto marcado para reportar aquí */}
      {pickedCoords && (
        <View style={styles.pickedBanner}>
          <View style={styles.pickedInfo}>
            <Ionicons name="pin" size={16} color="#dc2626" />
            <Text style={styles.pickedText}>
              Punto marcado: {pickedCoords.lat.toFixed(4)}, {pickedCoords.lng.toFixed(4)}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.pickedReportBtn}
            onPress={() => handleReportAtCoords(pickedCoords)}
          >
            <Ionicons name="add-circle" size={14} color="#ffffff" />
            <Text style={styles.pickedReportText}>Reportar aquí</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Tarjeta rápida del incidente seleccionado */}
      {selectedIncident && (
        <View style={styles.selectedCard}>
          <View style={styles.selectedHeader}>
            <View style={[styles.selectedBadge, { backgroundColor: selectedIncident.color }]}>
              <Text style={styles.selectedBadgeText}>{selectedIncident.category}</Text>
            </View>
            <Text style={styles.selectedTicket}>
              {selectedIncident.ticketCode} • {selectedIncident.status}
            </Text>
          </View>
          <Text style={styles.selectedTitle}>{selectedIncident.title}</Text>
          {!!selectedIncident.location && (
            <Text style={styles.selectedLocation}>{selectedIncident.location}</Text>
          )}
          <View style={styles.selectedActions}>
            <TouchableOpacity
              style={styles.selectedBtnPrimary}
              onPress={() => navigation.navigate('Rastrear', { code: selectedIncident.ticketCode })}
            >
              <Ionicons name="search" size={14} color="#ffffff" />
              <Text style={styles.selectedBtnText}>Ver seguimiento</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.selectedBtnSecondary}
              onPress={() => handleReportAtCoords({ lat: selectedIncident.lat, lng: selectedIncident.lng })}
            >
              <Ionicons name="add-circle-outline" size={14} color={colors.primary} />
              <Text style={styles.selectedBtnSecondaryText}>Reportar cerca</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Acciones inferiores */}
      <View style={styles.bottomActionsRow}>
        <TouchableOpacity
          style={[styles.btnActionHalf, { backgroundColor: colors.danger }]}
          onPress={() => handleReportAtCoords()}
          activeOpacity={0.85}
        >
          <Ionicons name="megaphone-outline" size={16} color="#ffffff" />
          <Text style={styles.btnLaunchWebMapText}>Reportar Incidente</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.btnActionHalf, { backgroundColor: colors.primaryDark }]}
          onPress={() => Linking.openURL(`${WEB_APP_URL}/map`)}
          activeOpacity={0.85}
        >
          <Ionicons name="open-outline" size={16} color="#ffffff" />
          <Text style={styles.btnLaunchWebMapText}>Abrir en Web</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  )
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.bgPage,
    },
    content: {
      padding: 14,
      paddingBottom: 32,
    },
    sectionRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 10,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: colors.textMain,
    },
    headerBadgesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    countBadge: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
      backgroundColor: colors.primarySubtle,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    gpsBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.primary,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    gpsBtnText: {
      color: '#ffffff',
      fontSize: 12,
      fontWeight: '700',
    },
    chipsRow: {
      gap: 8,
      paddingBottom: 8,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipLayerActive: {
      backgroundColor: colors.primaryDark,
      borderColor: colors.primaryDark,
    },
    chipText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.textMain,
    },
    chipTextActive: {
      color: '#ffffff',
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    timeFilterRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    timeFilterLabelWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    timeFilterLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMuted,
    },
    timePillsWrap: {
      flexDirection: 'row',
      gap: 6,
    },
    timePill: {
      paddingHorizontal: 10,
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
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.textMuted,
    },
    timePillTextActive: {
      color: colors.primary,
      fontWeight: '700',
    },
    mapCard: {
      height: 390,
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bgCard,
      marginBottom: 12,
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
    pickedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 12,
      ...shadows.sm,
    },
    pickedInfo: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    pickedText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textMain,
    },
    pickedReportBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: '#dc2626',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
    },
    pickedReportText: {
      color: '#ffffff',
      fontSize: 12,
      fontWeight: '700',
    },
    selectedCard: {
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 14,
      marginBottom: 12,
      ...shadows.sm,
    },
    selectedHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
    },
    selectedBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    selectedBadgeText: {
      color: '#ffffff',
      fontSize: 11,
      fontWeight: '700',
    },
    selectedTicket: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
    },
    selectedTitle: {
      fontSize: 14.5,
      fontWeight: '800',
      color: colors.textMain,
      marginBottom: 3,
    },
    selectedLocation: {
      fontSize: 12.5,
      color: colors.textMuted,
      marginBottom: 10,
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
      gap: 6,
      backgroundColor: colors.primary,
      paddingVertical: 9,
      borderRadius: 9,
    },
    selectedBtnText: {
      color: '#ffffff',
      fontSize: 12.5,
      fontWeight: '700',
    },
    selectedBtnSecondary: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primarySubtle,
      paddingVertical: 9,
      borderRadius: 9,
    },
    selectedBtnSecondaryText: {
      color: colors.primary,
      fontSize: 12.5,
      fontWeight: '700',
    },
    bottomActionsRow: {
      flexDirection: 'row',
      gap: 10,
    },
    btnActionHalf: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 13,
      borderRadius: 12,
      gap: 7,
      ...shadows.sm,
    },
    btnLaunchWebMapText: {
      color: '#ffffff',
      fontSize: 13.5,
      fontWeight: '700',
    },
  })
