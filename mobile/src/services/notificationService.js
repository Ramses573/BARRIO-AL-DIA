import { Platform, Vibration, LogBox } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiGet, apiPost } from './api'

const ALERTS_STORAGE_KEY = '@barrio_alerts_v1'
const ANDROID_CHANNEL_ID = 'barrio-alerts'

LogBox.ignoreLogs([
  'expo-notifications',
  '`expo-notifications` functionality is not fully supported in Expo Go',
])

let NotificationsMod = null
const loadNotificationsModule = () => {
  if (NotificationsMod) return NotificationsMod
  const origWarn = console.warn
  const origError = console.error
  const isExpoGoNotifNotice = (args) => {
    const first = typeof args[0] === 'string' ? args[0] : ''
    return (
      first.includes('[expo-notifications]') ||
      first.includes('expo-notifications` functionality is not fully supported in Expo Go')
    )
  }
  console.warn = (...args) => {
    if (!isExpoGoNotifNotice(args)) origWarn(...args)
  }
  console.error = (...args) => {
    if (!isExpoGoNotifNotice(args)) origError(...args)
  }
  try {
    NotificationsMod = require('expo-notifications')
  } finally {
    console.warn = origWarn
    console.error = origError
  }
  return NotificationsMod
}

export const setupLocalNotificationsAsync = async () => {
  if (Platform.OS === 'web') return false
  try {
    const Notifications = loadNotificationsModule()
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    })
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: 'Alertas Comunitarias',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 150, 250],
        lightColor: '#dc2626',
        sound: 'default',
        enableVibrate: true,
        showBadge: true,
      })
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync()
    let finalStatus = existingStatus
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync()
      finalStatus = status
    }
    return finalStatus === 'granted'
  } catch {
    return false
  }
}

export const triggerLocalAlertNotification = async (alertItem) => {
  if (!alertItem || Platform.OS === 'web') return
  try {
    const Notifications = loadNotificationsModule()
    Vibration.vibrate([0, 250, 120, 250])
    const risk = alertItem.riskLevel ? `[${alertItem.riskLevel}] ` : ''
    const title = `${risk}${alertItem.title || 'Nueva alerta comunitaria'}`
    const body = alertItem.location
      ? `${alertItem.location}${alertItem.description ? ` — ${alertItem.description}` : ''}`
      : (alertItem.description || 'Revisa los detalles en Barrio al Día.')

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: { alertId: alertItem.id },
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
      trigger: null,
    })
  } catch {
    // Fallback silencioso
  }
}

export const getNotifications = async () => {
  try {
    const apiData = await apiGet('/notifications')
    if (Array.isArray(apiData)) {
      await AsyncStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(apiData))
      return apiData
    }
  } catch {
    // Fallback a almacenamiento local
  }

  try {
    const raw = await AsyncStorage.getItem(ALERTS_STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export const createNotification = async (payload) => {
  return await apiPost('/notifications', payload)
}
