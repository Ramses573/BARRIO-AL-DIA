import { Platform, Vibration } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { apiGet, apiPost } from './api'

const ALERTS_STORAGE_KEY = '@barrio_alerts_v1'
const ANDROID_CHANNEL_ID = 'barrio-alerts'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
})

export const setupLocalNotificationsAsync = async () => {
  if (Platform.OS === 'web') return false
  try {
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
