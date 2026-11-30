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
  Platform
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { WebView } from 'react-native-webview'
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
  const [activeCanton, setActiveCanton] = useState('Cartago')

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

  const filteredIncidents = useMemo(() => {
    return incidents.filter((item) => {
      if (activeCategory !== 'Todos' && item.category !== activeCategory) {
        return false
      }
      return Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lng))
    })
  }, [incidents, activeCategory])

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
        ticketCode: i.ticketCode || `#${i.id}`,
        color: getCategoryColor(i.category),
      }))
    )

    const cantonObj = CANTONES_MAP.find((c) => c.name === activeCanton) || CANTONES_MAP[0]
    const tileUrl = isDark
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: ${isDark ? '#0b1120' : '#f1f5f9'}; }
    .popup-card { font-family: -apple-system, BlinkMacSystemFont, sans-serif; min-width: 180px; }
    .popup-ticket { font-size: 11px; font-weight: 700; color: #0284c7; margin-bottom: 2px; }
    .popup-title { font-size: 13px; font-weight: 700; color: #0f172a; margin-bottom: 4px; }
    .popup-meta { font-size: 11px; color: #475569; margin-bottom: 6px; }
    .popup-btn { display: inline-block; background: #0284c7; color: #fff; padding: 5px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; border: none; cursor: pointer; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map').setView([${cantonObj.lat}, ${cantonObj.lng}], ${cantonObj.zoom});
    L.tileLayer('${tileUrl}', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    const markers = ${markersPayload};
    markers.forEach((m) => {
      const marker = L.circleMarker([m.lat, m.lng], {
        radius: 9,
        fillColor: m.color,
        color: '#ffffff',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.92
      }).addTo(map);

      const safeTitle = String(m.title).replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeLoc = String(m.location).replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeTicket = String(m.ticketCode).replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeStatus = String(m.status).replace(/</g, '&lt;').replace(/>/g, '&gt;');

      marker.bindPopup(
        '<div class="popup-card">' +
          '<div class="popup-ticket">' + safeTicket + ' • ' + safeStatus + '</div>' +
          '<div class="popup-title">' + safeTitle + '</div>' +
          '<div class="popup-meta">' + safeLoc + '</div>' +
          '<button class="popup-btn" onclick="window.ReactNativeWebView.postMessage(JSON.stringify({ type: \\'track\\', ticketCode: \\'' + safeTicket + '\\' }))">Ver seguimiento</button>' +
        '</div>'
      );
    });
  </script>
</body>
</html>`
  }, [filteredIncidents, activeCanton, isDark])

  const handleWebViewMessage = (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data)
      if (msg.type === 'track' && msg.ticketCode && navigation) {
        navigation.navigate('Rastrear', { code: msg.ticketCode })
      }
    } catch {
      // Ignorar mensajes malformados
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
    >
      {/* Selector rápido de Cantón */}
      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Cantón</Text>
        <Text style={styles.countBadge}>{filteredIncidents.length} pines activos</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
        {CANTONES_MAP.map((c) => {
          const active = activeCanton === c.name
          return (
            <TouchableOpacity
              key={c.name}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setActiveCanton(c.name)}
            >
              <Ionicons
                name="location"
                size={13}
                color={active ? '#ffffff' : colors.primary}
              />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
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

      {/* Acceso al mapa web completo */}
      <TouchableOpacity
        style={styles.btnLaunchWebMap}
        onPress={() => Linking.openURL(`${WEB_APP_URL}/map`)}
        activeOpacity={0.85}
      >
        <Ionicons name="open-outline" size={17} color="#ffffff" />
        <Text style={styles.btnLaunchWebMapText}>Abrir Mapa Completo en Web</Text>
      </TouchableOpacity>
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
      marginBottom: 8,
    },
    sectionTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textMain,
    },
    countBadge: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
      backgroundColor: colors.primarySubtle,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 999,
    },
    chipsRow: {
      gap: 8,
      paddingBottom: 10,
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
    mapCard: {
      height: 410,
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bgCard,
      marginTop: 4,
      marginBottom: 14,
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
    btnLaunchWebMap: {
      backgroundColor: colors.primaryDark,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 13,
      borderRadius: 12,
      gap: 8,
      ...shadows.sm,
    },
    btnLaunchWebMapText: {
      color: '#ffffff',
      fontSize: 14,
      fontWeight: '700',
    },
  })
