import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Modal,
  ActivityIndicator,
  Image,
  Animated,
  Linking
} from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { Ionicons } from '@expo/vector-icons'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Audio } from 'expo-av'
import * as Speech from 'expo-speech'
import { useAppTheme } from '../theme/colors'
import * as signalR from '@microsoft/signalr'
import { DEV_PC_IP, PUBLIC_HTTPS_URL } from '../config'
import { getMessagesByTicket, sendChatMessage, uploadChatAudio, uploadChatMedia, resolveAudioUrl, markMessagesAsRead } from '../services/chatService'
import { getApiBase } from '../services/api'
import { getMyChatTickets } from '../services/incidentService'
import { getCurrentUser } from '../services/authService'
import {
  askThorAssistant,
  loadThorHistory,
  saveThorHistory,
  clearThorHistory,
  transcribeThorAudio
} from '../services/assistantService'

const ADMIN_CHANNEL = {
  code: 'ADMIN-ONLY',
  title: '🛡️ Chat de Administradores',
  subtitle: 'Canal privado exclusivo para coordinación administrativa',
  icon: 'shield-checkmark'
}

const DIRECT_CHANNELS = [
  { code: 'GENERAL', title: '📢 Canal General Comunitario', subtitle: 'Avisos vecinales y coordinación abierta', icon: 'megaphone' },
  { code: 'EMERGENCIA-CARTAGO', title: '🚨 Despacho Emergencias Cartago', subtitle: 'Cuadrillas municipales y protección civil', icon: 'warning' },
  { code: 'EMERGENCIA-TURRIALBA', title: '🚨 Coordinación Operativa Turrialba', subtitle: 'Unidad de obras públicas y vialidad', icon: 'warning' },
  { code: 'EMERGENCIA-TARRAZU', title: '🚨 Brigada Cantonal Tarrazú', subtitle: 'Servicios públicos y tendido eléctrico', icon: 'warning' }
]

const THOR_WELCOME_MSG = {
  id: 'thor-welcome',
  role: 'assistant',
  text: '¡Hola! Soy Thor 🐶🔍, tu perro guardián para ayudarte en lo que necesites. Pregúntame por alertas activas, tus reportes, noticias, un código TKT o cuéntame un problema para pre-llenar tu reporte.'
}

export default function ChatScreen({ route, navigation }) {
  const { colors, shadows } = useAppTheme()
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows])
  const initialTicket = route?.params?.ticketCode || 'GENERAL'
  const [chatMode, setChatMode] = useState(route?.params?.ticketCode ? 'community' : 'thor')
  const [ticketCode, setTicketCode] = useState(initialTicket)
  const [messages, setMessages] = useState([])
  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(true)
  const [allTickets, setAllTickets] = useState([])
  const [showPicker, setShowPicker] = useState(false)
  const [isSendingMedia, setIsSendingMedia] = useState(false)
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState(null)
  const [apiOrigin, setApiOrigin] = useState('')
  const [currentUser, setCurrentUser] = useState(null)

  useEffect(() => {
    getApiBase()
      .then((b) => setApiOrigin(String(b || '').replace(/\/api\/?$/, '')))
      .catch(() => {})
  }, [])
  const currentUserRef = useRef(null)
  useEffect(() => {
    currentUserRef.current = currentUser
  }, [currentUser])

  useFocusEffect(
    useCallback(() => {
      getCurrentUser()
        .then((u) => {
          setCurrentUser(u)
          const stillAdmin = u?.userType === 'Official'
          if (!stillAdmin && chatMode === 'admin') {
            setChatMode('thor')
            setTicketCode('GENERAL')
          }
        })
        .catch(() => {})
      if (chatMode === 'community' || chatMode === 'admin') {
        const myName = currentUserRef.current?.fullName || currentUserRef.current?.username || ''
        markMessagesAsRead(ticketCode, myName)
      }
    }, [chatMode, ticketCode])
  )

  const [thorMessages, setThorMessages] = useState([THOR_WELCOME_MSG])
  const [thorInput, setThorInput] = useState('')
  const [thorLoading, setThorLoading] = useState(false)
  const [isRecordingThor, setIsRecordingThor] = useState(false)
  const [isTranscribingThor, setIsTranscribingThor] = useState(false)
  const thorRecordingRef = useRef(null)
  const thorScrollRef = useRef(null)
  const thorInputRef = useRef(null)
  const livePulse = useRef(new Animated.Value(1)).current

  useEffect(() => {
    let mounted = true
    ;(async () => {
      const user = await getCurrentUser()
      const saved = await loadThorHistory(user)
      if (mounted && saved) {
        setThorMessages(saved)
      }
    })()
    return () => {
      mounted = false
      Speech.stop()
    }
  }, [])

  useEffect(() => {
    saveThorHistory(currentUser, thorMessages)
  }, [thorMessages, currentUser])

  const handleClearThorHistory = async () => {
    Speech.stop()
    setThorMessages([THOR_WELCOME_MSG])
    await clearThorHistory(currentUser)
  }

  const handleSpeakThor = async () => {
    try {
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
      })
      const { sound } = await Audio.Sound.createAsync(require('../assets/thor-bark.mp3'))
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status?.didJustFinish) {
          sound.unloadAsync().catch(() => {})
        }
      })
      await sound.playAsync()
    } catch {
      // ignore bark playback errors
    }
  }

  const handleThorAction = (action, reportDraft) => {
    if (!action?.mobileTab || !navigation) return
    if (action.mobileTab === 'Reportar' && reportDraft) {
      navigation.navigate('Reportar', { thorDraft: reportDraft })
      return
    }
    navigation.navigate(action.mobileTab, action.params || {})
  }

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(livePulse, { toValue: 0.2, duration: 650, useNativeDriver: true }),
        Animated.timing(livePulse, { toValue: 1, duration: 650, useNativeDriver: true }),
      ])
    )
    anim.start()
    return () => anim.stop()
  }, [livePulse])

  const handleSendThor = async (presetText) => {
    const text = (typeof presetText === 'string' ? presetText : thorInput).trim()
    if (!text || thorLoading) return

    const userMsg = { id: `u-${Date.now()}`, role: 'user', text }
    const nextHistory = [...thorMessages, userMsg]
    setThorMessages(nextHistory)
    if (typeof presetText !== 'string') setThorInput('')
    setThorLoading(true)

    try {
      const historyPayload = nextHistory
        .filter((m) => m.id !== 'thor-welcome')
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }))
      const res = await askThorAssistant(text, historyPayload, currentUser)
      handleSpeakThor()
      setThorMessages((prev) => [
        ...prev,
        {
          id: `t-${Date.now()}`,
          role: 'assistant',
          text: res?.reply || 'No pude responder en este momento. Intenta de nuevo.',
          actions: Array.isArray(res?.actions) ? res.actions : [],
          reportDraft: res?.reportDraft || null
        }
      ])
    } catch {
      setThorMessages((prev) => [
        ...prev,
        {
          id: `t-err-${Date.now()}`,
          role: 'assistant',
          text: 'Tuve un problema al conectar con el servidor. Verifica tu conexión e intenta de nuevo.'
        }
      ])
    } finally {
      setThorLoading(false)
    }
  }

  // Estados de grabación de audio con expo-av
  const [recording, setRecording] = useState(null)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const timerRef = useRef(null)

  // Reproducción de audio
  const [sound, setSound] = useState(null)
  const [playingId, setPlayingId] = useState(null)
  const [playProgress, setPlayProgress] = useState(0)
  const [playCurrentSec, setPlayCurrentSec] = useState(0)

  const scrollViewRef = useRef(null)

  useEffect(() => {
    loadTicketsAndUser()
  }, [])

  useEffect(() => {
    loadChat()

    // 1. Sincronización en tiempo real de respaldo cada 800ms
    const interval = setInterval(async () => {
      try {
        const fresh = await getMessagesByTicket(ticketCode)
        if (Array.isArray(fresh)) {
          setMessages(prev => {
            const prevSig = prev.map(m => `${m.id}-${m.sentAt}-${Boolean(m.isRead)}`).join('|')
            const freshSig = fresh.map(m => `${m.id}-${m.sentAt}-${Boolean(m.isRead)}`).join('|')
            if (prevSig !== freshSig) {
              setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 50)
              return fresh
            }
            return prev
          })
        }
      } catch {
        // Silencioso
      }
    }, 800)

    // 2. Conexión SignalR instantánea en la app móvil
    let connection = null
    try {
      const hubUrl = PUBLIC_HTTPS_URL
        ? `${PUBLIC_HTTPS_URL}/chatHub`
        : (Platform.OS === 'web'
          ? 'http://localhost:5000/chatHub'
          : `http://${DEV_PC_IP}:5000/chatHub`)

      connection = new signalR.HubConnectionBuilder()
        .withUrl(hubUrl, {
          accessTokenFactory: async () => {
            try {
              const token = await AsyncStorage.getItem('@barrio_auth_token')
              return token || ''
            } catch {
              return ''
            }
          }
        })
        .configureLogging(signalR.LogLevel.None)
        .withAutomaticReconnect([0, 1000, 2000, 5000])
        .build()

      connection.on('ReceiveMessage', (msg) => {
        if (!msg) return
        const cleanMsgCode = (msg.ticketCode || '').replace(/^#/, '').trim().toUpperCase()
        const cleanCurrentCode = (ticketCode || '').replace(/^#/, '').trim().toUpperCase()

        if (cleanMsgCode === cleanCurrentCode) {
          setMessages(prev => {
            if (!prev.some(m => m.id === msg.id)) {
              setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 50)
              return [...prev, msg]
            }
            return prev
          })
          const myName = currentUserRef.current?.fullName || currentUserRef.current?.username || 'Vecino Comunitario'
          if (msg.senderName !== myName) {
            markMessagesAsRead(cleanCurrentCode, myName)
          }
        }
      })

      connection.on('MessagesRead', (payload) => {
        if (!payload) return
        const cleanReadCode = (payload.ticketCode || '').replace(/^#/, '').trim().toUpperCase()
        const cleanCurrentCode = (ticketCode || '').replace(/^#/, '').trim().toUpperCase()
        if (cleanReadCode === cleanCurrentCode) {
          const readSet = Array.isArray(payload.readIds) ? new Set(payload.readIds) : null
          setMessages(prev => prev.map(m => {
            if (readSet ? readSet.has(m.id) : m.senderName !== payload.readerName) {
              return { ...m, isRead: true }
            }
            return m
          }))
        }
      })

      connection.start()
        .then(() => {
          const cleanCode = (ticketCode || 'GENERAL').replace(/^#/, '').trim().toUpperCase()
          connection.invoke('JoinTicketChat', cleanCode).catch(() => {})
        })
        .catch(() => {})
    } catch {
      // Silencioso
    }

    return () => {
      clearInterval(interval)
      if (connection) {
        connection.stop()
      }
      if (sound) sound.unloadAsync()
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [ticketCode])

  const loadTicketsAndUser = async () => {
    try {
      const user = await getCurrentUser()
      if (user) setCurrentUser(user)
      const tickets = await getMyChatTickets(user)
      setAllTickets(tickets)
    } catch {
      // Ignorar
    }
  }

  const loadChat = async () => {
    setLoading(true)
    try {
      const msgs = await getMessagesByTicket(ticketCode)
      setMessages(msgs)
      const myName = currentUser?.fullName || currentUser?.username || 'Vecino Comunitario'
      markMessagesAsRead(ticketCode, myName)
    } catch {
      // Ignorar error
    } finally {
      setLoading(false)
    }
  }

  const handleSendText = async () => {
    if (!inputText.trim()) return

    const text = inputText.trim()
    setInputText('')

    const citizenName = currentUser?.fullName || 'Ramsés Solano Calvo'

    const sent = await sendChatMessage({
      ticketCode,
      senderName: citizenName,
      senderRole: 'Ciudadano',
      messageType: 'Text',
      content: text
    })

    if (sent) {
      setMessages(prev => {
        if (!prev.some(m => m.id === sent.id)) {
          return [...prev, sent]
        }
        return prev
      })
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 50)
    }
  }

  // Iniciar grabación de audio nativa con expo-av
  const startRecording = async () => {
    try {
      const perm = await Audio.requestPermissionsAsync()
      if (perm.status !== 'granted') {
        Alert.alert('Permiso requerido', 'Se requiere acceso al micrófono para grabar notas de voz.')
        return
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true
      })

      const { recording: newRecording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      )

      setRecording(newRecording)
      setIsRecording(true)
      setRecordingSeconds(0)

      timerRef.current = setInterval(() => {
        setRecordingSeconds(s => s + 1)
      }, 1000)
    } catch {
      Alert.alert('Error', 'No se pudo iniciar la grabación de audio')
    }
  }

  const toggleThorVoiceRecording = async () => {
    if (isTranscribingThor || thorLoading) return
    if (!isRecordingThor) {
      try {
        const perm = await Audio.requestPermissionsAsync()
        if (perm.status !== 'granted') {
          Alert.alert('Permiso requerido', 'Se requiere acceso al micrófono para dictarle a Thor.')
          return
        }
        await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true })
        const { recording: newRec } = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY
        )
        thorRecordingRef.current = newRec
        setIsRecordingThor(true)
      } catch {
        Alert.alert('Error', 'No se pudo iniciar la grabación de voz para Thor.')
      }
      return
    }

    setIsRecordingThor(false)
    setIsTranscribingThor(true)
    try {
      const rec = thorRecordingRef.current
      thorRecordingRef.current = null
      if (!rec) {
        setIsTranscribingThor(false)
        return
      }
      await rec.stopAndUnloadAsync()
      const uri = rec.getURI()
      if (!uri) {
        setIsTranscribingThor(false)
        return
      }
      const res = await transcribeThorAudio(uri)
      if (res?.text) {
        await handleSendThor(res.text)
      } else if (res?.missingKey) {
        thorInputRef.current?.focus()
        Alert.alert(
          'Falta API Key de voz en el backend',
          'Agrega Groq:ApiKey (gratis), OpenAI:ApiKey o Gemini:ApiKey en appsettings.json del backend. Mientras tanto puedes usar el micrófono del teclado.'
        )
      } else {
        Alert.alert('Transcripción', res?.error || 'No se pudo entender el audio. Intenta de nuevo.')
      }
    } catch {
      Alert.alert('Error', 'No se pudo procesar el audio para Thor.')
    } finally {
      setIsTranscribingThor(false)
    }
  }

  // Detener y enviar nota de voz
  const stopRecordingAndSend = async () => {
    if (!recording) return

    clearInterval(timerRef.current)
    setIsRecording(false)

    try {
      await recording.stopAndUnloadAsync()
      const uri = recording.getURI()
      const duration = recordingSeconds
      setRecording(null)

      if (duration < 1) {
        Alert.alert('Audio muy corto', 'La nota de voz debe durar al menos 1 segundo.')
        return
      }

      const citizenName = currentUser?.fullName || 'Ramsés Solano Calvo'

      // Subir audio al servidor para que pueda escucharse en Web y Móvil
      const uploaded = await uploadChatAudio(uri, ticketCode, duration)
      const audioContent = uploaded?.audioUrl || uri

      const sent = await sendChatMessage({
        ticketCode,
        senderName: citizenName,
        senderRole: 'Ciudadano',
        messageType: 'Audio',
        content: audioContent,
        audioUri: uploaded?.audioUrl ? null : uri,
        audioDurationSeconds: duration
      })

      if (sent) {
        setMessages(prev => {
          if (!prev.some(m => m.id === sent.id)) {
            return [...prev, sent]
          }
          return prev
        })
        setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 50)
      }
    } catch {
      Alert.alert('Error', 'Fallo al procesar la nota de voz grabada')
    }
  }

  // Adjuntar foto o video como evidencia en el chat
  const pickAndSendMedia = async (mode) => {
    try {
      let res = null
      if (mode === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync()
        if (perm.status !== 'granted') {
          Alert.alert('Permiso requerido', 'Necesitas dar permiso de cámara para tomar la foto.')
          return
        }
        res = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.78
        })
      } else if (mode === 'video') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
        if (perm.status !== 'granted') {
          Alert.alert('Permiso requerido', 'Necesitas dar permiso a tu galería para adjuntar videos.')
          return
        }
        res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Videos,
          quality: 0.7
        })
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
        if (perm.status !== 'granted') {
          Alert.alert('Permiso requerido', 'Necesitas dar permiso a tu galería para adjuntar fotos.')
          return
        }
        res = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 0.78
        })
      }

      if (!res || res.canceled || !res.assets?.[0]?.uri) return
      const asset = res.assets[0]
      const kind = mode === 'video' || asset.type === 'video' ? 'Video' : 'Photo'

      setIsSendingMedia(true)
      const uploaded = await uploadChatMedia(asset.uri, ticketCode, kind)
      const sent = await sendChatMessage({
        ticketCode,
        senderName: citizenName,
        senderRole: currentUser?.userType === 'Official' ? 'Cuadrilla Municipal' : 'Ciudadano',
        messageType: uploaded.mediaType || kind,
        content: uploaded.url
      })
      if (sent) {
        setMessages(prev => (!prev.some(m => m.id === sent.id) ? [...prev, sent] : prev))
        setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 50)
      }
    } catch (err) {
      Alert.alert('Adjunto', err?.message || 'No se pudo subir el archivo adjunto.')
    } finally {
      setIsSendingMedia(false)
    }
  }

  const handleOpenMediaMenu = () => {
    if (isSendingMedia) return
    Alert.alert(
      'Adjuntar evidencia',
      'Elige el tipo de prueba para enviar en el chat:',
      [
        { text: '📷 Tomar foto', onPress: () => pickAndSendMedia('camera') },
        { text: '🖼️ Foto de galería', onPress: () => pickAndSendMedia('photo') },
        { text: '🎥 Video de galería', onPress: () => pickAndSendMedia('video') },
        { text: 'Cancelar', style: 'cancel' }
      ]
    )
  }

  // Reproducir nota de voz
  const playAudio = async (msgId, uri) => {
    try {
      if (sound) {
        await sound.stopAsync()
        await sound.unloadAsync()
        setSound(null)
        if (playingId === msgId) {
          setPlayingId(null)
          setPlayProgress(0)
          setPlayCurrentSec(0)
          return
        }
      }

      if (!uri) {
        Alert.alert('Nota de voz', 'Reproducción de audio demostrativa.')
        return
      }

      const resolvedUri = await resolveAudioUrl(uri)
      if (!resolvedUri) {
        Alert.alert('Nota de voz', 'No hay archivo de audio disponible.')
        return
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true
      })

      setPlayProgress(0)
      setPlayCurrentSec(0)

      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri: resolvedUri },
        { shouldPlay: true, progressUpdateIntervalMillis: 100 }
      )
      setSound(newSound)
      setPlayingId(msgId)

      newSound.setOnPlaybackStatusUpdate(status => {
        if (status.isLoaded) {
          if (status.durationMillis && status.durationMillis > 0) {
            const pct = Math.min(100, Math.round((status.positionMillis / status.durationMillis) * 100))
            setPlayProgress(pct)
          }
          setPlayCurrentSec(Math.floor((status.positionMillis || 0) / 1000))
        }
        if (status.didJustFinish) {
          setPlayingId(null)
          setPlayProgress(0)
          setPlayCurrentSec(0)
        }
      })
    } catch {
      setPlayingId(null)
      setPlayProgress(0)
      setPlayCurrentSec(0)
      Alert.alert('Audio', 'No se pudo reproducir este archivo de audio.')
    }
  }

  const isAdmin = currentUser?.userType === 'Official'
  const availableChannels = useMemo(
    () => (isAdmin ? [ADMIN_CHANNEL, ...DIRECT_CHANNELS] : DIRECT_CHANNELS),
    [isAdmin]
  )
  const selectedChannel = availableChannels.find(c => c.code === ticketCode)
  const selectedTicket = allTickets.find(t => (t.ticketCode || String(t.id)).toUpperCase() === ticketCode.toUpperCase())
  const selectedTitle = selectedChannel ? selectedChannel.title : (selectedTicket ? `${selectedTicket.title} (${selectedTicket.status})` : 'Canal Comunitario')

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {/* Selector de modo: Thor Asistente vs Chat Vecinal (+ Admins si es administrador) */}
      <View style={styles.modeSwitcherBar}>
        <TouchableOpacity
          style={[styles.modeTab, chatMode === 'thor' && styles.modeTabActive]}
          onPress={() => setChatMode('thor')}
        >
          <Image source={require('../assets/thor-bot.jpg')} style={styles.modeTabAvatar} />
          <Text
            style={[styles.modeTabText, chatMode === 'thor' && styles.modeTabTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            Thor
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.modeTab, chatMode === 'community' && styles.modeTabActive]}
          onPress={() => {
            setChatMode('community')
            if (ticketCode === 'ADMIN-ONLY') {
              setTicketCode('GENERAL')
            }
          }}
        >
          <Ionicons
            name="chatbubbles-outline"
            size={16}
            color={chatMode === 'community' ? '#ffffff' : colors.textSecondary}
          />
          <Text
            style={[styles.modeTabText, chatMode === 'community' && styles.modeTabTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            Vecinal
          </Text>
        </TouchableOpacity>

        {isAdmin && (
          <TouchableOpacity
            style={[
              styles.modeTab,
              chatMode === 'admin' && { backgroundColor: '#6d28d9' }
            ]}
            onPress={() => {
              setChatMode('admin')
              setTicketCode('ADMIN-ONLY')
            }}
          >
            <Ionicons
              name="shield-checkmark"
              size={16}
              color={chatMode === 'admin' ? '#ffffff' : '#6d28d9'}
            />
            <Text
              style={[
                styles.modeTabText,
                { color: '#6d28d9' },
                chatMode === 'admin' && styles.modeTabTextActive
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              Admins
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {chatMode === 'thor' ? (
        <View style={styles.thorWrapper}>
          <View style={styles.thorHeroBanner}>
            <Image source={require('../assets/thor-mascot.png')} style={styles.thorHeroAvatar} />
            <View style={{ flex: 1 }}>
              <View style={styles.thorHeroTitleRow}>
                <Text style={styles.thorHeroTitle}>Thor • Perro Guardián</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={styles.thorLivePill}>
                    <Animated.View style={[styles.thorLiveDot, { opacity: livePulse }]} />
                    <Text style={styles.thorLiveText}>En línea</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.thorClearBtn}
                    onPress={handleClearThorHistory}
                    accessibilityLabel="Limpiar historial"
                  >
                    <Ionicons name="trash-outline" size={14} color="#ffffff" />
                  </TouchableOpacity>
                </View>
              </View>
              <Text style={styles.thorHeroSubtitle}>
                Consulta reportes, alertas activas o dicta un reporte
              </Text>
            </View>
          </View>

          <ScrollView
            ref={thorScrollRef}
            style={styles.messagesList}
            contentContainerStyle={styles.messagesContent}
            onContentSizeChange={() => thorScrollRef.current?.scrollToEnd({ animated: true })}
          >
            {thorMessages.map((msg) => {
              const isUser = msg.role === 'user'
              return (
                <View
                  key={msg.id}
                  style={[styles.msgRow, isUser ? styles.msgRowRight : styles.msgRowLeft]}
                >
                  {!isUser && (
                    <Image source={require('../assets/thor-bot.jpg')} style={styles.thorMsgAvatar} />
                  )}
                  <View
                    style={[
                      styles.msgBubble,
                      isUser ? styles.thorBubbleUser : styles.thorBubbleAssistant
                    ]}
                  >
                    <Text style={[styles.msgText, isUser && styles.textWhite]}>
                      {msg.text}
                    </Text>

                    {!isUser && Array.isArray(msg.actions) && msg.actions.length > 0 && (
                      <View style={styles.thorActionsWrap}>
                        {msg.actions.map((act) => (
                          <TouchableOpacity
                            key={`${msg.id}-${act.label}`}
                            style={styles.thorActionBtn}
                            onPress={() => handleThorAction(act, msg.reportDraft)}
                          >
                            <Text style={styles.thorActionBtnText}>{act.label}</Text>
                            <Ionicons name="arrow-forward" size={12} color="#5b21b6" />
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}

                    {!isUser && (
                      <TouchableOpacity
                        style={styles.thorSpeakBtn}
                        onPress={handleSpeakThor}
                      >
                        <Ionicons name="volume-high-outline" size={14} color="#6d28d9" />
                        <Text style={styles.thorSpeakBtnText}>¡Guau!</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              )
            })}
            {thorLoading && (
              <View style={[styles.msgRow, styles.msgRowLeft]}>
                <Image source={require('../assets/thor-bot.jpg')} style={styles.thorMsgAvatar} />
                <View style={[styles.msgBubble, styles.thorBubbleAssistant]}>
                  <Text style={styles.thorTypingText}>Thor está buscando...</Text>
                </View>
              </View>
            )}
          </ScrollView>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.thorChipsScroll}
            contentContainerStyle={styles.thorChipsContent}
          >
            {[
              { label: '🚨 Alertas activas', query: '¿Qué alertas hay activas?' },
              { label: '📋 Mis reportes', query: 'Mis reportes' },
              { label: '📰 Últimas noticias', query: 'Últimas noticias' },
              { label: '📝 ¿Cómo reporto?', query: '¿Cómo reporto un incidente?' }
            ].map((chip) => (
              <TouchableOpacity
                key={chip.label}
                style={styles.thorChip}
                onPress={() => handleSendThor(chip.query)}
                disabled={thorLoading}
              >
                <Text style={styles.thorChipText}>{chip.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.bottomBar}>
            {isRecordingThor && (
              <Text style={{ fontSize: 11.5, color: '#dc2626', fontWeight: '700', marginBottom: 6 }}>
                🎙️ Grabando para Thor... Toca el botón rojo para transcribir y enviar
              </Text>
            )}
            {isTranscribingThor && (
              <Text style={{ fontSize: 11.5, color: '#6d28d9', fontWeight: '700', marginBottom: 6 }}>
                ⏳ Transcribiendo audio...
              </Text>
            )}
            <View style={styles.inputRow}>
              <TouchableOpacity
                style={[styles.btnMic, { backgroundColor: isRecordingThor ? '#dc2626' : '#6d28d9' }]}
                onPress={toggleThorVoiceRecording}
                disabled={isTranscribingThor || thorLoading}
                accessibilityLabel="Dictar por voz a Thor"
              >
                {isTranscribingThor ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Ionicons name={isRecordingThor ? 'stop' : 'mic'} size={18} color="#ffffff" />
                )}
              </TouchableOpacity>
              <TextInput
                ref={thorInputRef}
                style={styles.chatTextInput}
                value={thorInput}
                placeholder="Pregúntale a Thor o usa el micrófono..."
                onChangeText={setThorInput}                placeholderTextColor={colors.textLight}
                multiline
                editable={!thorLoading}
              />
              <TouchableOpacity
                style={[styles.thorSendBtn, (!thorInput.trim() || thorLoading) && styles.btnSendDisabled]}
                onPress={() => handleSendThor()}
                disabled={!thorInput.trim() || thorLoading}
              >
                <Ionicons name="send" size={17} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : (
        <>
          {chatMode === 'admin' ? (
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              backgroundColor: '#4c1d95',
              paddingHorizontal: 14,
              paddingVertical: 11,
              borderBottomWidth: 1,
              borderBottomColor: '#6d28d9'
            }}>
              <View style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: 'rgba(255,255,255,0.18)',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Ionicons name="shield-checkmark" size={18} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 13.5 }}>
                  Chat Privado de Administradores
                </Text>
                <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>
                  Solo visible para funcionarios municipales autenticados
                </Text>
              </View>
            </View>
          ) : (
            <>
              {/* ComboBox Selector de Canal o Ticket Cantonal (Sin input manual) */}
              <View style={styles.topComboboxBar}>
        <View style={styles.topComboboxHeaderRow}>
          <Text style={styles.topComboboxLabel}>CANAL / TICKET (COMBOBOX):</Text>
          <Text style={styles.topComboboxHint}>Toca para cambiar</Text>
        </View>
        <TouchableOpacity
          style={styles.comboboxTriggerBtn}
          onPress={() => setShowPicker(true)}
          activeOpacity={0.8}
        >
          <View style={styles.comboboxTriggerContent}>
            <Ionicons
              name={selectedChannel ? selectedChannel.icon : 'pricetag'}
              size={18}
              color={colors.primary}
            />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.comboboxSelectedCode}>{ticketCode}</Text>
              <Text style={styles.comboboxSelectedSub} numberOfLines={1}>{selectedTitle}</Text>
            </View>
          </View>
          <Ionicons name="chevron-down-circle" size={20} color={colors.primary} />
        </TouchableOpacity>

        {/* Chips de selección rápida con 1 toque */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chatChipsRow}
          contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
        >
          {DIRECT_CHANNELS.map((ch, idx) => (
            <TouchableOpacity
              key={`chat-chip-dir-${ch.code}-${idx}`}
              style={[styles.chatChipBtn, ticketCode === ch.code && styles.chatChipBtnActive]}
              onPress={() => setTicketCode(ch.code)}
            >
              <Text style={[styles.chatChipText, ticketCode === ch.code && styles.chatChipTextActive]}>
                {ch.code === 'GENERAL' ? '📢 General' : ch.code.replace('EMERGENCIA-', '🚨 ')}
              </Text>
            </TouchableOpacity>
          ))}
          {allTickets.slice(0, 3).map((t, idx) => {
            const code = t.ticketCode || `#${t.id || idx}`
            return (
              <TouchableOpacity
                key={`chat-chip-tkt-${code}-${idx}`}
                style={[styles.chatChipBtn, ticketCode.toUpperCase() === code.toUpperCase() && styles.chatChipBtnActive]}
                onPress={() => setTicketCode(code)}
              >
                <Text style={[styles.chatChipText, ticketCode.toUpperCase() === code.toUpperCase() && styles.chatChipTextActive]}>
                  🎫 {code}
                </Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </View>
            </>
          )}

      {/* Modal Picker tipo ComboBox */}
      <Modal
        visible={showPicker}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Seleccionar Canal o Ticket</Text>
                <Text style={styles.modalSubtitle}>Elige un canal o ticket del ComboBox sin escribir</Text>
              </View>
              <TouchableOpacity onPress={() => setShowPicker(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color="#64748b" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll}>
              <Text style={styles.modalSectionTitle}>📡 Canales de Comunicación Directa</Text>
              {DIRECT_CHANNELS.map((ch, idx) => {
                const isSelected = ticketCode === ch.code
                return (
                  <TouchableOpacity
                    key={`modal-ch-${ch.code}-${idx}`}
                    style={[styles.modalItem, isSelected && styles.modalItemSelected]}
                    onPress={() => {
                      setTicketCode(ch.code)
                      setShowPicker(false)
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.modalItemAvatar, isSelected && { backgroundColor: colors.primary }]}>
                      <Ionicons name={ch.icon} size={18} color={isSelected ? '#ffffff' : colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.modalItemCode, isSelected && { color: colors.primary }]}>
                        {ch.code}
                      </Text>
                      <Text style={styles.modalItemTitle}>{ch.title}</Text>
                      <Text style={styles.modalItemSub}>{ch.subtitle}</Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
                  </TouchableOpacity>
                )
              })}

              <Text style={[styles.modalSectionTitle, { marginTop: 14 }]}>🎫 Tickets de Incidentes Comunitarios</Text>
              {allTickets.map((t, idx) => {
                const code = t.ticketCode || `#${t.id || idx}`
                const isSelected = ticketCode.toUpperCase() === code.toUpperCase()
                const rep = t.isAnonymous ? 'Anónimo Protegido' : (t.reporterName || 'Ramsés Solano')
                return (
                  <TouchableOpacity
                    key={`modal-tkt-${code}-${t.id || idx}`}
                    style={[styles.modalItem, isSelected && styles.modalItemSelected]}
                    onPress={() => {
                      setTicketCode(code)
                      setShowPicker(false)
                    }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.modalItemAvatar, isSelected && { backgroundColor: colors.primary }]}>
                      <Ionicons name="pricetag" size={18} color={isSelected ? '#ffffff' : colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.modalItemCode, isSelected && { color: colors.primary }]}>
                        {code}
                      </Text>
                      <Text style={styles.modalItemTitle} numberOfLines={1}>{t.title}</Text>
                      <Text style={styles.modalItemSub}>Reportado por: {rep} • {t.status}</Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Listado de Mensajes */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Cargando mensajes del canal...</Text>
        </View>
      ) : (
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesList}
          contentContainerStyle={styles.messagesContent}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: false })}
        >
          {messages.map((msg, idx) => {
            const isCitizen = msg.senderRole === 'Ciudadano'
            const isAudio = msg.messageType === 'Audio'

            return (
              <View
                key={`chat-msg-${msg.id || 'm'}-${msg.sentAt || ''}-${idx}`}
                style={[
                  styles.msgRow,
                  isCitizen ? styles.msgRowRight : styles.msgRowLeft
                ]}
              >
                <View
                  style={[
                    styles.msgBubble,
                    isCitizen ? styles.msgBubbleCitizen : styles.msgBubbleOfficial
                  ]}
                >
                  <View style={styles.msgHeader}>
                    <Text style={[styles.msgSenderName, isCitizen && styles.textWhite]}>
                      {msg.senderName}
                    </Text>
                    <Text style={[styles.msgRoleBadge, isCitizen ? styles.roleCitizen : styles.roleOfficial]}>
                      {msg.senderRole}
                    </Text>
                  </View>

                  {msg.messageType === 'Photo' ? (
                    (() => {
                      const raw = msg.content || ''
                      const fullUrl = raw.startsWith('http') || raw.startsWith('file://') ? raw : `${apiOrigin}${raw}`
                      return (
                        <TouchableOpacity onPress={() => setPreviewPhotoUrl(fullUrl)} activeOpacity={0.9}>
                          <Image
                            source={{ uri: fullUrl }}
                            style={{ width: 205, height: 155, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.12)' }}
                            resizeMode="cover"
                          />
                        </TouchableOpacity>
                      )
                    })()
                  ) : msg.messageType === 'Video' ? (
                    (() => {
                      const raw = msg.content || ''
                      const fullUrl = raw.startsWith('http') || raw.startsWith('file://') ? raw : `${apiOrigin}${raw}`
                      return (
                        <TouchableOpacity
                          onPress={() => Linking.openURL(fullUrl)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                            paddingVertical: 8,
                            paddingHorizontal: 10,
                            borderRadius: 10,
                            backgroundColor: isCitizen ? 'rgba(255,255,255,0.18)' : 'rgba(2,132,199,0.12)'
                          }}
                        >
                          <Ionicons name="videocam" size={20} color={isCitizen ? '#ffffff' : colors.primary} />
                          <Text style={[{ fontSize: 12.5, fontWeight: '700' }, isCitizen ? styles.textWhite : { color: colors.textMain }]}>
                            Ver video adjunto
                          </Text>
                          <Ionicons name="open-outline" size={14} color={isCitizen ? '#ffffff' : colors.primary} />
                        </TouchableOpacity>
                      )
                    })()
                  ) : isAudio ? (
                    <View style={styles.audioBubble}>
                      <TouchableOpacity
                        style={[styles.btnPlayAudio, isCitizen && { backgroundColor: '#ffffff' }]}
                        onPress={() => playAudio(msg.id, msg.audioUri || msg.content)}
                      >
                        <Ionicons
                          name={playingId === msg.id ? 'pause' : 'play'}
                          size={18}
                          color={isCitizen ? colors.primary : '#ffffff'}
                        />
                      </TouchableOpacity>
                      <View style={styles.audioWaveProgressWrap}>
                        <View style={styles.audioWaveform}>
                          {[12, 20, 16, 22, 14, 18, 12, 16].map((h, wIdx) => {
                            const barPct = ((wIdx + 1) / 8) * 100
                            const active = playingId === msg.id && playProgress >= barPct - 10
                            return (
                              <View
                                key={`mwave-${wIdx}`}
                                style={[
                                  styles.waveLine,
                                  {
                                    height: h,
                                    backgroundColor: isCitizen
                                      ? (active ? '#ffffff' : 'rgba(255,255,255,0.45)')
                                      : (active ? colors.primary : '#94a3b8')
                                  }
                                ]}
                              />
                            )
                          })}
                        </View>
                        <View
                          style={[
                            styles.audioProgressTrack,
                            isCitizen && { backgroundColor: 'rgba(255,255,255,0.3)' }
                          ]}
                        >
                          <View
                            style={[
                              styles.audioProgressFill,
                              {
                                width: `${playingId === msg.id ? playProgress : 0}%`,
                                backgroundColor: isCitizen ? '#ffffff' : colors.primary
                              }
                            ]}
                          />
                        </View>
                      </View>
                      <Text style={[styles.audioDurationText, isCitizen && styles.textWhite]}>
                        {playingId === msg.id
                          ? `0:${String(playCurrentSec).padStart(2, '0')}`
                          : `0:${String(msg.audioDurationSeconds || 0).padStart(2, '0')}`}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.msgText, isCitizen && styles.textWhite]}>
                      {msg.content}
                    </Text>
                  )}

                  <View style={styles.msgMetaRow}>
                    <Text style={[styles.msgTime, isCitizen && styles.timeWhite]}>
                      {new Date(msg.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                    {isCitizen && (
                      <Ionicons
                        name={msg.isLocalPending ? 'checkmark' : 'checkmark-done'}
                        size={15}
                        color={msg.isRead ? '#4ade80' : 'rgba(255,255,255,0.75)'}
                        style={{ marginTop: 3 }}
                      />
                    )}
                  </View>
                </View>
              </View>
            )
          })}
        </ScrollView>
      )}

      {/* Barra de Entrada / Grabación de Voz */}
      <View style={styles.bottomBar}>
        {isRecording ? (
          <View style={styles.recordingRow}>
            <Animated.View style={[styles.recordingDot, { opacity: livePulse }]} />
            <Text style={styles.recordingTimerText}>
              Grabando nota de voz: 0:{String(recordingSeconds).padStart(2, '0')}
            </Text>
            <TouchableOpacity style={styles.btnStopSendRecording} onPress={stopRecordingAndSend}>
              <Ionicons name="checkmark" size={20} color="#ffffff" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.inputRow}>
            <TouchableOpacity
              style={[styles.btnMic, { backgroundColor: colors.bgSubtle, borderWidth: 1, borderColor: colors.border }]}
              onPress={handleOpenMediaMenu}
              disabled={isSendingMedia}
            >
              {isSendingMedia ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="attach" size={20} color={colors.primary} />
              )}
            </TouchableOpacity>

            <TextInput
              style={styles.chatTextInput}
              value={inputText}
              onChangeText={setInputText}              placeholderTextColor={colors.textLight}
              multiline
            />

            <TouchableOpacity style={styles.btnMic} onPress={startRecording}>
              <Ionicons name="mic" size={20} color="#ffffff" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.btnSend, !inputText.trim() && styles.btnSendDisabled]}
              onPress={handleSendText}
              disabled={!inputText.trim()}
            >
              <Ionicons name="send" size={17} color="#ffffff" />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Visor de foto ampliada */}
      <Modal
        visible={!!previewPhotoUrl}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewPhotoUrl(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
          <TouchableOpacity
            onPress={() => setPreviewPhotoUrl(null)}
            style={{ position: 'absolute', top: 48, right: 20, zIndex: 10, padding: 8 }}
          >
            <Ionicons name="close-circle" size={34} color="#ffffff" />
          </TouchableOpacity>
          {previewPhotoUrl && (
            <Image
              source={{ uri: previewPhotoUrl }}
              style={{ width: '100%', height: '80%' }}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
        </>
      )}
    </KeyboardAvoidingView>
  )
}

const createStyles = (colors, shadows) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f1f5f9',
  },
  topComboboxBar: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.border,
    ...shadows.sm,
  },
  topComboboxHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  topComboboxLabel: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  topComboboxHint: {
    fontSize: 10.5,
    color: colors.primary,
    fontWeight: '700',
  },
  chatChipsRow: {
    marginTop: 8,
  },
  chatChipBtn: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  chatChipBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chatChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  chatChipTextActive: {
    color: '#ffffff',
  },
  comboboxTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f8fafc',
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  comboboxTriggerContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  comboboxSelectedCode: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
  },
  comboboxSelectedSub: {
    fontSize: 11.5,
    color: '#475569',
    fontWeight: '600',
    marginTop: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.bgCard,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '82%',
    ...shadows.md,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: colors.textMain,
  },
  modalSubtitle: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: 6,
  },
  modalScroll: {
    maxHeight: 380,
  },
  modalSectionTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.primary,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    marginBottom: 8,
    gap: 10,
    backgroundColor: colors.bgSubtle,
  },
  modalItemSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary + '14',
  },
  modalItemAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalItemCode: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textMain,
  },
  modalItemTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.textMain,
    marginTop: 1,
  },
  modalItemSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 8,
    fontSize: 12.5,
    color: colors.textMuted,
  },
  messagesList: {
    flex: 1,
  },
  messagesContent: {
    padding: 14,
    gap: 10,
  },
  msgRow: {
    flexDirection: 'row',
  },
  msgRowRight: {
    justifyContent: 'flex-end',
  },
  msgRowLeft: {
    justifyContent: 'flex-start',
  },
  msgBubble: {
    maxWidth: '84%',
    borderRadius: 14,
    padding: 12,
    overflow: 'hidden',
    ...shadows.sm,
  },
  msgBubbleCitizen: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: 2,
  },
  msgBubbleOfficial: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 2,
  },
  msgHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    rowGap: 4,
    marginBottom: 4,
  },
  msgSenderName: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textMain,
    flexShrink: 1,
  },
  msgRoleBadge: {
    fontSize: 9.5,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    flexShrink: 1,
  },
  roleCitizen: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    color: '#ffffff',
  },
  roleOfficial: {
    backgroundColor: colors.urgencyLowBg,
    color: colors.urgencyLow,
  },
  msgText: {
    fontSize: 13.5,
    color: colors.textMain,
    lineHeight: 18,
  },
  textWhite: {
    color: '#ffffff',
  },
  msgMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 4,
  },
  msgTime: {
    fontSize: 10,
    color: colors.textLight,
    textAlign: 'right',
  },
  timeWhite: {
    color: 'rgba(255,255,255,0.7)',
  },
  audioBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  btnPlayAudio: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  audioWaveProgressWrap: {
    flexDirection: 'column',
    gap: 5,
    minWidth: 92,
  },
  audioWaveform: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 22,
  },
  waveLine: {
    width: 3,
    backgroundColor: '#94a3b8',
    borderRadius: 2,
  },
  audioProgressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(2, 132, 199, 0.2)',
    overflow: 'hidden',
  },
  audioProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  audioDurationText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.textMain,
  },
  bottomBar: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chatTextInput: {
    flex: 1,
    backgroundColor: colors.bgSubtle,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    fontSize: 13.5,
    maxHeight: 80,
    color: colors.textMain,
  },
  btnMic: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.electric,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnSend: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnSendDisabled: {
    backgroundColor: '#cbd5e1',
  },
  recordingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.urgencyHighBg,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  recordingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.cne,
  },
  recordingTimerText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.cne,
  },
  btnStopSendRecording: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.cne,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modeSwitcherBar: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    padding: 6,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
  },
  modeTabActive: {
    backgroundColor: '#6d28d9',
  },
  modeTabAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modeTabTextActive: {
    color: '#ffffff',
  },
  thorWrapper: {
    flex: 1,
  },
  thorHeroBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#5b21b6',
    marginHorizontal: 12,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    ...shadows.sm,
  },
  thorHeroAvatar: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 2.5,
    borderColor: '#ffffff',
    backgroundColor: '#ffffff',
  },
  thorHeroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 3,
  },
  thorHeroTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
    flexShrink: 1,
  },
  thorLivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  thorLiveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#4ade80',
  },
  thorLiveText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  thorHeroSubtitle: {
    fontSize: 12,
    color: '#ede9fe',
    lineHeight: 16,
  },
  thorMsgAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    marginRight: 6,
    alignSelf: 'flex-end',
    borderWidth: 1.5,
    borderColor: '#7c3aed',
  },
  thorBubbleAssistant: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderLeftWidth: 3.5,
    borderLeftColor: '#7c3aed',
  },
  thorBubbleUser: {
    backgroundColor: '#6d28d9',
  },
  thorSendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#6d28d9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  thorTypingText: {
    fontSize: 13,
    fontStyle: 'italic',
    color: '#6d28d9',
  },
  thorChipsScroll: {
    maxHeight: 44,
    backgroundColor: '#f8fafc',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  thorChipsContent: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
    alignItems: 'center',
  },
  thorChip: {
    backgroundColor: '#ede9fe',
    borderWidth: 1,
    borderColor: '#c4b5fd',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  thorChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#5b21b6',
  },
  thorClearBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    padding: 5,
    borderRadius: 999,
  },
  thorActionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  thorActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ede9fe',
    borderWidth: 1,
    borderColor: '#c4b5fd',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  thorActionBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#5b21b6',
  },
  thorSpeakBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  thorSpeakBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6d28d9',
  },
})
