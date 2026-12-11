import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  Alert,
  Modal,
  Image,
  ActivityIndicator
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { WebView } from 'react-native-webview'
import * as Location from 'expo-location'
import * as ImagePicker from 'expo-image-picker'
import * as ImageManipulator from 'expo-image-manipulator'
import { colors, useAppTheme } from '../theme/colors'
import { addIncident, uploadIncidentPhoto, uploadIncidentPhotoBase64, uploadIncidentVideo } from '../services/incidentService'
import { getCurrentUser, getRegisteredCitizens } from '../services/authService'

const CATEGORIES = [
  { name: 'Inundación', icon: 'water', color: colors.water },
  { name: 'Accidente', icon: 'car-sport', color: colors.cne },
  { name: 'Poste sin luz', icon: 'flash-off', color: colors.electric },
  { name: 'Incendio', icon: 'flame', color: colors.urgencyMedium },
  { name: 'Calles dañadas', icon: 'construct', color: colors.vial },
  { name: 'Inseguridad', icon: 'shield', color: '#4f46e5' }
]

const URGENCIES = [
  { id: 'Baja', label: 'Baja', color: colors.urgencyLow },
  { id: 'Media', label: 'Media', color: colors.urgencyMedium },
  { id: 'Alta', label: 'Alta (Crítica)', color: colors.urgencyHigh }
]

const MAX_PHOTOS = 3

export default function ReportScreen({ navigation, route }) {
  const { colors: themeColors, shadows } = useAppTheme()
  const styles = useMemo(() => createStyles(themeColors, shadows), [themeColors, shadows])
  const [category, setCategory] = useState('Inundación')
  const [urgency, setUrgency] = useState('Media')
  const [location, setLocation] = useState('')
  const [lat, setLat] = useState(null)
  const [lng, setLng] = useState(null)
  const [gpsAccuracy, setGpsAccuracy] = useState(null)
  const [isLocating, setIsLocating] = useState(false)
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState([])
  const [video, setVideo] = useState(null)
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [createdTicket, setCreatedTicket] = useState(null)
  const [currentUser, setCurrentUser] = useState(null)
  const [citizens, setCitizens] = useState([])
  const [showUserModal, setShowUserModal] = useState(false)
  const [showFullMapModal, setShowFullMapModal] = useState(false)
  const inlineMapRef = useRef(null)
  const fullMapRef = useRef(null)

  const syncMapPin = (newLat, newLng) => {
    const js = `if(window.__movePickerPin){window.__movePickerPin(${newLat},${newLng});}true;`
    inlineMapRef.current?.injectJavaScript(js)
    fullMapRef.current?.injectJavaScript(js)
  }

  const buildPickerMapHtml = (initLat, initLng) => `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #e2e8f0; }
    .layer-btn {
      position: absolute; top: 10px; right: 10px; z-index: 999;
      background: #0f172a; color: #fff; border: none; border-radius: 8px;
      padding: 6px 10px; font-size: 11px; font-weight: 700; box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <button class="layer-btn" id="layerToggle">🛰️ Satélite</button>
  <script>
    var map = L.map('map', { zoomControl: true }).setView([${initLat}, ${initLng}], 15);
    var streets = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { maxZoom: 20 });
    var sat = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { maxZoom: 20 });
    streets.addTo(map);
    var isSat = false;
    document.getElementById('layerToggle').onclick = function() {
      if (isSat) { map.removeLayer(sat); streets.addTo(map); this.textContent = '🛰️ Satélite'; }
      else { map.removeLayer(streets); sat.addTo(map); this.textContent = '🗺️ Calles'; }
      isSat = !isSat;
    };
    var marker = L.marker([${initLat}, ${initLng}], { draggable: true }).addTo(map);
    function sendCoords(la, ln) {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pickLocation', lat: la, lng: ln }));
    }
    window.__movePickerPin = function(la, ln) {
      marker.setLatLng([la, ln]);
      map.setView([la, ln], 15);
    };
    map.on('click', function(e) {
      marker.setLatLng(e.latlng);
      sendCoords(e.latlng.lat, e.latlng.lng);
    });
    marker.on('dragend', function() {
      var pos = marker.getLatLng();
      sendCoords(pos.lat, pos.lng);
    });
  </script>
</body>
</html>`

  useEffect(() => {
    loadUser()
  }, [])

  useEffect(() => {
    const paramLat = Number(route?.params?.lat)
    const paramLng = Number(route?.params?.lng)
    if (Number.isFinite(paramLat) && Number.isFinite(paramLng)) {
      setLat(paramLat)
      setLng(paramLng)
      setGpsAccuracy(15)
      setLocation(`Ubicación marcada en mapa (${paramLat.toFixed(4)}, ${paramLng.toFixed(4)})`)
    }
  }, [route?.params?.lat, route?.params?.lng])

  useEffect(() => {
    const draft = route?.params?.thorDraft
    if (!draft) return
    if (draft.category) setCategory(draft.category)
    if (draft.priority) setUrgency(draft.priority)
    if (draft.location) setLocation(draft.location)
    if (draft.description) setDescription(draft.description)
  }, [route?.params?.thorDraft])

  const loadUser = async () => {
    const user = await getCurrentUser()
    const allCitizens = await getRegisteredCitizens()
    setCitizens(allCitizens)
    if (user) {
      setCurrentUser(user)
    }
  }

  const handleSelectUser = async (citizen) => {
    setCurrentUser(citizen)
    setShowUserModal(false)
    Alert.alert('Identidad actualizada', `Ahora reportas como ${citizen.fullName}`)
  }

  const handleGetGps = async () => {
    setIsLocating(true)
    try {
      const enabled = await Location.hasServicesEnabledAsync()
      if (!enabled) {
        Alert.alert('GPS desactivado', 'Enciende la Ubicación/GPS de tu teléfono e inténtalo de nuevo.')
        return
      }

      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Permiso denegado', 'Se requiere permiso de ubicación para obtener coordenadas GPS.')
        return
      }

      let current = null
      try {
        current = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000))
        ])
      } catch {
        current = await Location.getLastKnownPositionAsync()
      }

      if (!current || !current.coords) {
        Alert.alert('Aviso GPS', 'No se pudo obtener la posición satelital en este momento. Intenta acercarte a una ventana o usa los botones de sector.')
        return
      }

      setLat(current.coords.latitude)
      setLng(current.coords.longitude)
      syncMapPin(current.coords.latitude, current.coords.longitude)
      const acc = Math.round(current.coords.accuracy || 15)
      setGpsAccuracy(acc)
      const coordsSuffix = `(${current.coords.latitude.toFixed(4)}, ${current.coords.longitude.toFixed(4)})`
      let resolvedLabel = `Coordenadas GPS ${coordsSuffix}`
      try {
        const places = await Location.reverseGeocodeAsync({
          latitude: current.coords.latitude,
          longitude: current.coords.longitude
        })
        if (places && places.length > 0) {
          const p = places[0]
          const parts = [p.street || p.name || p.district, p.city || p.subregion || p.region].filter(Boolean)
          if (parts.length > 0) {
            resolvedLabel = `${parts.join(', ')} ${coordsSuffix}`
          }
        }
      } catch {
        // Fallback a coordenadas
      }
      setLocation(resolvedLabel)
      Alert.alert('GPS Fijado', `Precisión de ±${acc} metros`)
    } catch {
      Alert.alert('Aviso GPS', 'No se pudo obtener la posición satelital en este momento.')
    } finally {
      setIsLocating(false)
    }
  }

  const compressPickedPhoto = async (uri) => {
    try {
      const manipulated = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: 1200 } }],
        { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      )
      return { uri: manipulated.uri || uri, base64: manipulated.base64 || null }
    } catch {
      return { uri, base64: null }
    }
  }

  // Capturar o elegir fotografía
  const handlePickPhoto = async (useCamera = false) => {
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('Límite alcanzado', `Puedes adjuntar hasta ${MAX_PHOTOS} fotografías de evidencia.`)
      return
    }

    try {
      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync()
        if (status !== 'granted') {
          Alert.alert('Permiso requerido', 'Se requiere acceso a la cámara para tomar fotos de evidencia.')
          return
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.8,
          base64: true
        })
        if (!result.canceled && result.assets && result.assets.length > 0) {
          const asset = result.assets[0]
          const compressed = await compressPickedPhoto(asset.uri)
          setPhotos(prev => [...prev, { uri: compressed.uri, base64: compressed.base64 || asset.base64 || null, id: Date.now() + Math.random() }])
        }
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
        if (status !== 'granted') {
          Alert.alert('Permiso requerido', 'Se requiere acceso a la galería para adjuntar fotos.')
          return
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.8,
          allowsMultipleSelection: false,
          base64: true
        })
        if (!result.canceled && result.assets && result.assets.length > 0) {
          const asset = result.assets[0]
          const compressed = await compressPickedPhoto(asset.uri)
          setPhotos(prev => [...prev, { uri: compressed.uri, base64: compressed.base64 || asset.base64 || null, id: Date.now() + Math.random() }])
        }
      }
    } catch (err) {
      Alert.alert('Error', err?.message ? `No se pudo cargar la imagen: ${err.message}` : 'No se pudo cargar la imagen seleccionada.')
    }
  }

  const handleRemovePhoto = (id) => {
    setPhotos(prev => prev.filter(p => p.id !== id))
  }

  const handlePickVideo = async (useCamera = false) => {
    try {
      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync()
        if (status !== 'granted') {
          Alert.alert('Permiso requerido', 'Se requiere acceso a la cámara para grabar video.')
          return
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Videos,
          videoMaxDuration: 25
        })
        if (!result.canceled && result.assets && result.assets.length > 0) {
          const asset = result.assets[0]
          setVideo({
            uri: asset.uri,
            duration: asset.duration ? Math.round(asset.duration / 1000) : 15
          })
          Alert.alert('Video adjunto', 'Video de evidencia grabado con éxito.')
        }
      } else {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
        if (status !== 'granted') {
          Alert.alert('Permiso requerido', 'Se requiere acceso a la galería para adjuntar video.')
          return
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Videos
        })
        if (!result.canceled && result.assets && result.assets.length > 0) {
          const asset = result.assets[0]
          setVideo({
            uri: asset.uri,
            duration: asset.duration ? Math.round(asset.duration / 1000) : 15
          })
          Alert.alert('Video adjunto', 'Video de evidencia seleccionado con éxito.')
        }
      }
    } catch {
      Alert.alert('Error', 'No se pudo procesar el video.')
    }
  }

  const handleRemoveVideo = () => {
    setVideo(null)
  }

  const handleSubmit = async () => {
    if (!location.trim() || location.trim().length < 5) {
      Alert.alert('Ubicación requerida', 'Ingresa una ubicación válida (mínimo 5 caracteres).')
      return
    }
    if (!description.trim() || description.trim().length < 10) {
      Alert.alert('Descripción muy corta', 'Por favor describe el incidente con al menos 10 caracteres.')
      return
    }

    const reporter = isAnonymous ? null : (currentUser?.fullName || 'Ramsés Solano Calvo')

    setSubmitting(true)
    try {
      const uploadedPhotos = await Promise.all(
        photos.map(async (p, idx) => {
          let serverUrl = null
          if (p.base64) {
            serverUrl = await uploadIncidentPhotoBase64(p.base64, `evidencia_${idx + 1}.jpg`)
          }
          if (!serverUrl && p.uri) {
            serverUrl = await uploadIncidentPhoto(p.uri)
          }
          return {
            name: `evidencia_${idx + 1}.jpg`,
            preview: serverUrl || p.uri
          }
        })
      )

      const uploadedVideoUrl = video?.uri ? await uploadIncidentVideo(video.uri) : null

      const item = await addIncident({
        title: `${category} en ${location.split(',')[0]}`,
        category,
        urgency,
        priority: urgency,
        location,
        lat: lat || 9.8644,
        lng: lng || -83.9194,
        gpsAccuracy,
        description: description.trim(),
        photos: uploadedPhotos,
        photo: uploadedPhotos[0] ? uploadedPhotos[0].preview : null,
        video: uploadedVideoUrl || (video ? video.uri : null),
        isAnonymous,
        reporterName: reporter
      })
      setCreatedTicket(item)
    } catch {
      Alert.alert('Error', 'No se pudo registrar la incidencia. Inténtalo de nuevo.')
    } finally {
      setSubmitting(false)
    }
  }

  const resetForm = () => {
    setCategory('Inundación')
    setUrgency('Media')
    setLocation('')
    setDescription('')
    setPhotos([])
    setVideo(null)
    setLat(null)
    setLng(null)
    setCreatedTicket(null)
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      {/* Tarjeta de Identidad del Vecino Comunitario */}
      <View style={styles.residentHeaderCard}>
        <View style={styles.residentAvatarWrap}>
          <Ionicons name={isAnonymous ? "shield-checkmark" : "person"} size={22} color="#ffffff" />
        </View>
        <View style={styles.residentDetails}>
          <Text style={styles.residentHeaderLabel}>Vecino Reportante:</Text>
          <Text style={styles.residentHeaderName}>
            {isAnonymous ? '🛡️ Anónimo Protegido' : (currentUser?.fullName || 'Ramsés Solano Calvo')}
          </Text>
          <Text style={styles.residentHeaderSub}>
            {isAnonymous
              ? 'Tu nombre no se mostrará en el ticket público'
              : `${currentUser?.barrio || 'Barrio El Carmen'}, ${currentUser?.canton || 'Cartago'} • Firma pública`}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.btnChangeResident}
          onPress={() => setShowUserModal(true)}
          activeOpacity={0.7}
        >
          <Ionicons name="swap-horizontal" size={16} color={colors.primary} />
          <Text style={styles.btnChangeResidentText}>Cambiar</Text>
        </TouchableOpacity>
      </View>

      {/* 1. Categoría */}
      <Text style={styles.sectionTitle}>1. Tipo de Incidencia</Text>
      <View style={styles.categoriesGrid}>
        {CATEGORIES.map(cat => {
          const isSelected = category === cat.name
          return (
            <TouchableOpacity
              key={cat.name}
              style={[
                styles.categoryCard,
                isSelected && { borderColor: cat.color, backgroundColor: cat.color + '12' }
              ]}
              onPress={() => setCategory(cat.name)}
              activeOpacity={0.7}
            >
              <Ionicons
                name={cat.icon}
                size={22}
                color={isSelected ? cat.color : colors.textMuted}
              />
              <Text
                style={[
                  styles.categoryText,
                  isSelected && { color: cat.color, fontWeight: '700' }
                ]}
              >
                {cat.name}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>

      {/* 2. Nivel de Urgencia */}
      <Text style={styles.sectionTitle}>2. Nivel de Prioridad / Riesgo</Text>
      <View style={styles.urgencyRow}>
        {URGENCIES.map(u => {
          const isSelected = urgency === u.id
          return (
            <TouchableOpacity
              key={u.id}
              style={[
                styles.urgencyBtn,
                isSelected && { backgroundColor: u.color, borderColor: u.color }
              ]}
              onPress={() => setUrgency(u.id)}
              activeOpacity={0.7}
            >
              <Text style={[styles.urgencyText, isSelected && { color: '#ffffff' }]}>
                {u.label}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>

      {/* 3. Ubicación y GPS */}
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>3. Ubicación del Incidente</Text>
        <TouchableOpacity
          style={styles.btnGps}
          onPress={handleGetGps}
          disabled={isLocating}
          activeOpacity={0.7}
        >
          {isLocating ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <>
              <Ionicons name="navigate" size={13} color={colors.primary} />
              <Text style={styles.btnGpsText}>Fijar GPS</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      <TextInput
        style={styles.textInput}
        value={location}
        onChangeText={setLocation}        placeholderTextColor={colors.textLight}
      />

      <View style={styles.zoneChipsRow}>
        {[
          { name: 'Cartago', lat: 9.8644, lng: -83.9194 },
          { name: 'Turrialba', lat: 9.9047, lng: -83.6835 },
          { name: 'Tarrazú', lat: 9.6611, lng: -84.0206 }
        ].map((z) => (
          <TouchableOpacity
            key={z.name}
            style={styles.zoneChip}
            onPress={() => {
              setLat(z.lat)
              setLng(z.lng)
              syncMapPin(z.lat, z.lng)
              setGpsAccuracy(15)
              setLocation(`Sector ${z.name} (${z.lat.toFixed(4)}, ${z.lng.toFixed(4)})`)
            }}
            activeOpacity={0.7}
          >
            <Ionicons name="location-outline" size={12} color={colors.primary} />
            <Text style={styles.zoneChipText}>{z.name}</Text>
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          style={styles.zoneChipMap}
          onPress={() => setShowFullMapModal(true)}
          activeOpacity={0.7}
        >
          <Ionicons name="map-outline" size={12} color="#ffffff" />
          <Text style={styles.zoneChipMapText}>Ver Mapa</Text>
        </TouchableOpacity>
      </View>

      {/* Mapa Interactivo de Google Maps embebido */}
      <View style={{
        height: 210,
        borderRadius: 12,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.border,
        marginTop: 8,
        marginBottom: 8
      }}>
        <WebView
          ref={inlineMapRef}
          source={{ html: buildPickerMapHtml(lat || 9.8644, lng || -83.9194) }}
          style={{ flex: 1 }}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          nestedScrollEnabled={true}
          onMessage={(event) => {
            try {
              const data = JSON.parse(event.nativeEvent.data)
              if (data.type === 'pickLocation') {
                const pickedLat = Number(data.lat)
                const pickedLng = Number(data.lng)
                setLat(pickedLat)
                setLng(pickedLng)
                setGpsAccuracy(10)
                setLocation(`Ubicación marcada en mapa (${pickedLat.toFixed(4)}, ${pickedLng.toFixed(4)})`)
              }
            } catch { /* ignorar */ }
          }}
        />
      </View>
      <Text style={{ fontSize: 11.5, color: colors.textMuted, marginBottom: 6 }}>
        Toca cualquier punto del mapa o arrastra el pin para fijar la ubicación exacta.
      </Text>

      <Modal visible={showFullMapModal} animationType="slide" onRequestClose={() => setShowFullMapModal(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bgPage }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 48,
            paddingBottom: 12,
            paddingHorizontal: 16,
            backgroundColor: colors.darkHeader
          }}>
            <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '800' }}>
              Elegir Ubicación en Google Maps
            </Text>
            <TouchableOpacity
              onPress={() => setShowFullMapModal(false)}
              style={{ backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8 }}
            >
              <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13 }}>Confirmar</Text>
            </TouchableOpacity>
          </View>
          <WebView
            ref={fullMapRef}
            source={{ html: buildPickerMapHtml(lat || 9.8644, lng || -83.9194) }}
            style={{ flex: 1 }}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            onMessage={(event) => {
              try {
                const data = JSON.parse(event.nativeEvent.data)
                if (data.type === 'pickLocation') {
                  const pickedLat = Number(data.lat)
                  const pickedLng = Number(data.lng)
                  setLat(pickedLat)
                  setLng(pickedLng)
                  setGpsAccuracy(10)
                  setLocation(`Ubicación marcada en mapa (${pickedLat.toFixed(4)}, ${pickedLng.toFixed(4)})`)
                  syncMapPin(pickedLat, pickedLng)
                }
              } catch { /* ignorar */ }
            }}
          />
        </View>
      </Modal>

      {lat && lng && (
        <View style={styles.gpsBadge}>
          <Ionicons name="checkmark-circle" size={14} color={colors.urgencyLow} />
          <Text style={styles.gpsBadgeText}>
            Coordenadas satelitales fijadas: {lat.toFixed(4)}, {lng.toFixed(4)} (±{gpsAccuracy}m)
          </Text>
        </View>
      )}

      {/* 4. Descripción */}
      <Text style={styles.sectionTitle}>4. Descripción de la Situación</Text>
      <TextInput
        style={[styles.textInput, styles.textArea]}
        value={description}
        onChangeText={setDescription}        placeholderTextColor={colors.textLight}
        multiline
        numberOfLines={3}
        maxLength={500}
      />
      <Text style={styles.charCounter}>{description.length} / 500 caracteres</Text>

      {/* 5. Evidencia Fotográfica (Hasta 3 fotos) */}
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>5. Fotografías ({photos.length}/{MAX_PHOTOS})</Text>
        <View style={styles.mediaButtonsRow}>
          <TouchableOpacity
            style={styles.btnMediaAction}
            onPress={() => handlePickPhoto(true)}
            activeOpacity={0.7}
          >
            <Ionicons name="camera" size={14} color={colors.primary} />
            <Text style={styles.btnMediaActionText}>Cámara</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.btnMediaAction}
            onPress={() => handlePickPhoto(false)}
            activeOpacity={0.7}
          >
            <Ionicons name="images" size={14} color={colors.primary} />
            <Text style={styles.btnMediaActionText}>Galería</Text>
          </TouchableOpacity>
        </View>
      </View>

      {photos.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photosScroll}>
          {photos.map((item, idx) => (
            <View key={item.id} style={styles.photoThumbWrapper}>
              <Image source={{ uri: item.uri }} style={styles.photoThumb} />
              <TouchableOpacity
                style={styles.btnRemoveThumb}
                onPress={() => handleRemovePhoto(item.id)}
              >
                <Ionicons name="close" size={14} color="#ffffff" />
              </TouchableOpacity>
              <Text style={styles.photoIndexBadge}>#{idx + 1}</Text>
            </View>
          ))}
          {/* Modal para Selección / Cambio de Vecino Comunitario */}
      <Modal
        visible={showUserModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowUserModal(false)}
      >
        <View style={styles.userModalOverlay}>
          <View style={styles.userModalCard}>
            <View style={styles.userModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.userModalTitle}>Identidad del Reportante</Text>
                <Text style={styles.userModalSubtitle}>Selecciona el vecino que firma la notificación pública</Text>
              </View>
              <TouchableOpacity onPress={() => setShowUserModal(false)} style={styles.btnCloseUserModal}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.userModalList}>
              {citizens.map(c => {
                const isSelected = currentUser && (currentUser.id === c.id || currentUser.username === c.username)
                return (
                  <TouchableOpacity
                    key={c.id || c.username}
                    style={[styles.userModalItem, isSelected && styles.userModalItemSelected]}
                    onPress={() => handleSelectUser(c)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.userModalAvatar, isSelected && { backgroundColor: colors.primary }]}>
                      <Ionicons name="person" size={20} color={isSelected ? '#ffffff' : colors.textMuted} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.userModalItemName, isSelected && { color: colors.primary, fontWeight: '800' }]}>
                        {c.fullName}
                      </Text>
                      <Text style={styles.userModalItemSub}>
                        {c.barrio}, {c.canton} • {c.role}
                      </Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
                  </TouchableOpacity>
                )
              })}
            </ScrollView>

            <TouchableOpacity
              style={styles.btnGoToProfile}
              onPress={() => {
                setShowUserModal(false)
                if (navigation) navigation.navigate('Perfil')
              }}
              activeOpacity={0.8}
            >
              <Ionicons name="person-add" size={16} color={colors.primary} />
              <Text style={styles.btnGoToProfileText}>Crear o gestionar cuentas vecinales</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
      )}

      {/* 5. Video de Evidencia (Opcional) */}
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>5. Video de Evidencia (Opcional)</Text>
        {!video && (
          <View style={styles.mediaButtonsRow}>
            <TouchableOpacity
              style={styles.btnMediaAction}
              onPress={() => handlePickVideo(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="videocam" size={14} color={colors.primary} />
              <Text style={[styles.btnMediaActionText, { color: colors.primary }]}>Grabar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.btnMediaAction}
              onPress={() => handlePickVideo(false)}
              activeOpacity={0.7}
            >
              <Ionicons name="film" size={14} color={colors.primary} />
              <Text style={[styles.btnMediaActionText, { color: colors.primary }]}>Elegir</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {video && (
        <View style={styles.videoCard}>
          <View style={styles.videoCardInfo}>
            <Ionicons name="film" size={20} color={colors.primary} />
            <View>
              <Text style={styles.videoCardTitle}>Video de evidencia adjunto</Text>
              <Text style={styles.videoCardSubtitle}>Duración aprox. {video.duration} s</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.btnRemoveVideo} onPress={handleRemoveVideo}>
            <Ionicons name="trash" size={16} color={colors.cne} />
          </TouchableOpacity>
        </View>
      )}

      {/* 6. Modo Anónimo */}
      <View style={styles.anonCard}>
        <View style={styles.anonInfo}>
          <Ionicons name="shield-checkmark" size={24} color={colors.primary} />
          <View style={styles.anonTexts}>
            <Text style={styles.anonTitle}>Reporte Anónimo Protegido</Text>
            <Text style={styles.anonDesc}>Oculta tu identidad para reportes de seguridad ciudadana.</Text>
          </View>
        </View>
        <Switch
          value={isAnonymous}
          onValueChange={setIsAnonymous}
          trackColor={{ false: '#cbd5e1', true: colors.primaryLight }}
          thumbColor={isAnonymous ? colors.primary : '#f8fafc'}
        />
      </View>

      {/* Botón de Envío */}
      <TouchableOpacity
        style={[styles.btnSubmit, submitting && styles.btnSubmitDisabled]}
        onPress={handleSubmit}
        disabled={submitting}
        activeOpacity={0.8}
      >
        {submitting ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <>
            <Ionicons name="paper-plane" size={18} color="#ffffff" />
            <Text style={styles.btnSubmitText}>Radicar Reporte Ciudadano</Text>
          </>
        )}
      </TouchableOpacity>

      {/* Modal de Confirmación de Ticket Generado */}
      {createdTicket && (
        <Modal
          visible={!!createdTicket}
          animationType="fade"
          transparent={true}
          onRequestClose={resetForm}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.successModalCard}>
              <View style={styles.successIconCircle}>
                <Ionicons name="checkmark" size={32} color="#ffffff" />
              </View>

              <Text style={styles.successTitle}>¡Reporte Registrado!</Text>
              <Text style={styles.successDesc}>
                Tu notificación ha sido radicada formalmente ante la municipalidad correspondiente.
              </Text>

              <View style={styles.ticketCodeBox}>
                <Text style={styles.ticketCodeLabel}>CÓDIGO OFICIAL DE SEGUIMIENTO</Text>
                <Text style={styles.ticketCodeValue}>{createdTicket.ticketCode}</Text>
                <Text style={styles.ticketReporterPreview}>
                  Reportado por: {createdTicket.isAnonymous ? 'Anónimo Protegido' : (createdTicket.reporterName || currentUser?.fullName || 'Ramsés Solano Calvo')}
                </Text>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.btnModalTrack}
                  onPress={() => {
                    const code = createdTicket.ticketCode
                    resetForm()
                    if (navigation) navigation.navigate('Rastrear', { code })
                  }}
                >
                  <Ionicons name="search" size={16} color="#ffffff" />
                  <Text style={styles.btnModalTrackText}>Rastrear Ticket</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.btnModalMap}
                  onPress={() => {
                    const targetLat = createdTicket.lat || 9.8644
                    const targetLng = createdTicket.lng || -83.9194
                    const targetTitle = createdTicket.title || 'Reporte'
                    resetForm()
                    navigation.navigate('Mapa', { lat: targetLat, lng: targetLng, title: targetTitle })
                  }}
                >
                  <Ionicons name="map" size={16} color="#ffffff" />
                  <Text style={styles.btnModalMapText}>Ver en Mapa</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.btnModalNew} onPress={resetForm}>
                  <Text style={styles.btnModalNewText}>Crear otro reporte</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
      {/* Modal para Selección / Cambio de Vecino Comunitario */}
      <Modal
        visible={showUserModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowUserModal(false)}
      >
        <View style={styles.userModalOverlay}>
          <View style={styles.userModalCard}>
            <View style={styles.userModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.userModalTitle}>Identidad del Reportante</Text>
                <Text style={styles.userModalSubtitle}>Selecciona el vecino que firma la notificación pública</Text>
              </View>
              <TouchableOpacity onPress={() => setShowUserModal(false)} style={styles.btnCloseUserModal}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.userModalList}>
              {citizens.map(c => {
                const isSelected = currentUser && (currentUser.id === c.id || currentUser.username === c.username)
                return (
                  <TouchableOpacity
                    key={c.id || c.username}
                    style={[styles.userModalItem, isSelected && styles.userModalItemSelected]}
                    onPress={() => handleSelectUser(c)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.userModalAvatar, isSelected && { backgroundColor: colors.primary }]}>
                      <Ionicons name="person" size={20} color={isSelected ? '#ffffff' : colors.textMuted} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.userModalItemName, isSelected && { color: colors.primary, fontWeight: '800' }]}>
                        {c.fullName}
                      </Text>
                      <Text style={styles.userModalItemSub}>
                        {c.barrio}, {c.canton} • {c.role}
                      </Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
                  </TouchableOpacity>
                )
              })}
            </ScrollView>

            <TouchableOpacity
              style={styles.btnGoToProfile}
              onPress={() => {
                setShowUserModal(false)
                if (navigation) navigation.navigate('Perfil')
              }}
              activeOpacity={0.8}
            >
              <Ionicons name="person-add" size={16} color={colors.primary} />
              <Text style={styles.btnGoToProfileText}>Crear o gestionar cuentas vecinales</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  )
}

const createStyles = (colors, shadows) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPage,
  },
  scrollContent: {
    padding: 18,
    paddingBottom: 40,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textMain,
    marginBottom: 10,
    marginTop: 6,
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  categoryCard: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ffffff',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  categoryText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textMain,
    flexShrink: 1,
  },
  urgencyRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  urgencyBtn: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
  },
  urgencyText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  btnGps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  btnGpsText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  textInput: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13.5,
    color: colors.textMain,
    marginBottom: 6,
  },
  textArea: {
    height: 75,
    textAlignVertical: 'top',
  },
  gpsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.urgencyLowBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 12,
  },
  gpsBadgeText: {
    fontSize: 11.5,
    color: colors.urgencyLow,
    fontWeight: '600',
  },
  charCounter: {
    fontSize: 11,
    color: colors.textLight,
    textAlign: 'right',
    marginBottom: 16,
  },
  mediaButtonsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  btnMediaAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  btnMediaActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  photosScroll: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  photoThumbWrapper: {
    position: 'relative',
    marginRight: 10,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  photoThumb: {
    width: 70,
    height: 70,
    borderRadius: 8,
  },
  btnRemoveThumb: {
    position: 'absolute',
    top: 3,
    right: 3,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoIndexBadge: {
    position: 'absolute',
    bottom: 2,
    left: 2,
    backgroundColor: 'rgba(0,0,0,0.6)',
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '800',
    paddingHorizontal: 4,
    borderRadius: 3,
  },
  videoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  videoCardInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  videoCardTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.textMain,
  },
  videoCardSubtitle: {
    fontSize: 11,
    color: colors.textMuted,
  },
  btnRemoveVideo: {
    padding: 6,
  },
  anonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 20,
    ...shadows.sm,
  },
  anonInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  anonTexts: {
    flex: 1,
  },
  anonTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMain,
  },
  anonDesc: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  btnSubmit: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    ...shadows.md,
  },
  btnSubmitDisabled: {
    opacity: 0.6,
  },
  btnSubmitText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  zoneChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  zoneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  zoneChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primary,
  },
  zoneChipMap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.primary,
  },
  zoneChipMapText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  successModalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 24,
    width: '100%',
    alignItems: 'center',
    ...shadows.md,
  },
  successIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.urgencyLow,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textMain,
    marginBottom: 6,
  },
  successDesc: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  ticketCodeBox: {
    backgroundColor: '#f0f9ff',
    borderWidth: 1.5,
    borderColor: '#bae6fd',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
    width: '100%',
    marginBottom: 20,
  },
  ticketCodeLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.primaryDark,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  ticketCodeValue: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.primary,
    letterSpacing: 1,
  },
  modalActions: {
    width: '100%',
    gap: 10,
  },
  btnModalTrack: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  btnModalTrackText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  btnModalMap: {
    backgroundColor: '#0284c7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  btnModalMapText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  btnModalNew: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnModalNewText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  ticketReporterPreview: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
    marginTop: 6,
    textAlign: 'center',
  },
  residentHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    ...shadows.sm,
    gap: 10,
  },
  residentAvatarWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  residentDetails: {
    flex: 1,
  },
  residentHeaderLabel: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  residentHeaderName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#1e293b',
  },
  residentHeaderSub: {
    fontSize: 11,
    color: colors.primaryDark,
    marginTop: 2,
  },
  btnChangeResident: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary + '14',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  btnChangeResidentText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  userModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  userModalCard: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '80%',
    ...shadows.md,
  },
  userModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  userModalTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#1e293b',
  },
  userModalSubtitle: {
    fontSize: 11.5,
    color: '#64748b',
    marginTop: 2,
  },
  btnCloseUserModal: {
    padding: 6,
  },
  userModalList: {
    maxHeight: 280,
    marginBottom: 14,
  },
  userModalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    marginBottom: 8,
    gap: 10,
    backgroundColor: '#f8fafc',
  },
  userModalItemSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary + '08',
  },
  userModalAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userModalItemName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1e293b',
  },
  userModalItemSub: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 1,
  },
  btnGoToProfile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    gap: 6,
  },
  btnGoToProfileText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.primary,
  },
})
