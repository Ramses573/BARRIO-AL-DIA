import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiGet, apiPost } from './api'

const ALERTS_STORAGE_KEY = '@barrio_alerts_v1'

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
