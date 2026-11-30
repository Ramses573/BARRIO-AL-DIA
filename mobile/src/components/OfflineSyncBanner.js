import React, { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View, ActivityIndicator } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { checkBackendHealth, subscribeConnectionStatus } from '../services/api'
import { useAppTheme } from '../theme/colors'

export default function OfflineSyncBanner() {
  const { isDark } = useAppTheme()
  const [isOnline, setIsOnline] = useState(true)
  const [showReconnected, setShowReconnected] = useState(false)
  const [checking, setChecking] = useState(false)
  const wasOfflineRef = useRef(false)

  useEffect(() => {
    const unsubscribe = subscribeConnectionStatus((reachable) => {
      setIsOnline(reachable)
      if (!reachable) {
        wasOfflineRef.current = true
        setShowReconnected(false)
      } else if (wasOfflineRef.current) {
        wasOfflineRef.current = false
        setShowReconnected(true)
        setTimeout(() => setShowReconnected(false), 4000)
      }
    })

    checkBackendHealth()
    const interval = setInterval(() => {
      checkBackendHealth()
    }, 30000)

    return () => {
      unsubscribe()
      clearInterval(interval)
    }
  }, [])

  const handleRetry = async () => {
    setChecking(true)
    await checkBackendHealth()
    setChecking(false)
  }

  if (isOnline && !showReconnected) {
    return null
  }

  if (!isOnline) {
    return (
      <View
        style={[
          styles.banner,
          { backgroundColor: isDark ? '#7f1d1d' : '#fef2f2', borderBottomColor: isDark ? '#991b1b' : '#fecaca' }
        ]}
      >
        <View style={styles.row}>
          <Ionicons name="cloud-offline" size={16} color={isDark ? '#fecaca' : '#dc2626'} />
          <Text style={[styles.text, { color: isDark ? '#fee2e2' : '#991b1b' }]}>
            Modo sin conexión: mostrando datos en caché local.
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.retryBtn, { backgroundColor: isDark ? '#991b1b' : '#dc2626' }]}
          onPress={handleRetry}
          disabled={checking}
        >
          {checking ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Text style={styles.retryText}>Reintentar</Text>
          )}
        </TouchableOpacity>
      </View>
    )
  }

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: isDark ? '#064e3b' : '#ecfdf5', borderBottomColor: isDark ? '#047857' : '#a7f3d0' }
      ]}
    >
      <View style={styles.row}>
        <Ionicons name="checkmark-circle" size={16} color={isDark ? '#6ee7b7' : '#059669'} />
        <Text style={[styles.text, { color: isDark ? '#d1fae5' : '#065f46' }]}>
          Conexión restablecida con el servidor municipal.
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  text: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    minWidth: 74,
    alignItems: 'center',
  },
  retryText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '700',
  },
})
