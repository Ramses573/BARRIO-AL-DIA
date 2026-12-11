import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Animated
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as signalR from '@microsoft/signalr'
import { useAppTheme } from '../theme/colors'
import { getNotifications } from '../services/notificationService'
import { DEV_PC_IP, PUBLIC_HTTPS_URL } from '../config'

const RISK_FILTERS = ['Todas', 'RIESGO ALTO', 'RIESGO MEDIO', 'RIESGO BAJO']

export default function AlertsScreen({ navigation }) {
  const { colors, shadows } = useAppTheme()
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows])

  const [alerts, setAlerts] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [riskFilter, setRiskFilter] = useState('Todas')
  const livePulse = useRef(new Animated.Value(1)).current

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

  const loadAlerts = useCallback(async () => {
    try {
      const data = await getNotifications()
      if (Array.isArray(data)) {
        setAlerts(data)
      }
    } catch {
      // Fallback silencioso
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAlerts()

    const unsubscribeFocus = navigation?.addListener?.('focus', () => {
      loadAlerts()
    })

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
        .withAutomaticReconnect([0, 1000, 2000, 5000, 10000])
        .build()

      connection.on('NotificationsUpdated', () => {
        loadAlerts()
      })
      connection.onreconnected(() => {
        loadAlerts()
      })

      connection.start().catch(() => {})
    } catch {
      // Silencioso en modo offline
    }

    return () => {
      if (typeof unsubscribeFocus === 'function') unsubscribeFocus()
      if (connection) {
        connection.stop().catch(() => {})
      }
    }
  }, [loadAlerts, navigation])

  const onRefresh = async () => {
    setRefreshing(true)
    await loadAlerts()
    setRefreshing(false)
  }

  const getRiskStyle = (riskLevel) => {
    const upper = (riskLevel || '').toUpperCase()
    if (upper.includes('ALTO')) {
      return { bg: colors.urgencyHighBg, text: colors.cne, icon: 'alert-circle' }
    }
    if (upper.includes('BAJO')) {
      return { bg: colors.urgencyLowBg, text: colors.urgencyLow, icon: 'information-circle' }
    }
    return { bg: colors.urgencyMediumBg, text: colors.vial, icon: 'warning' }
  }

  const filtered = alerts.filter((a) => {
    if (riskFilter === 'Todas') return true
    return (a.riskLevel || '').toUpperCase() === riskFilter
  })

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
    >
      <View style={styles.headerRow}>
        <View style={styles.headerTextCol}>
          <Text style={styles.title}>Alertas Comunitarias</Text>
          <Text style={styles.subtitle}>Avisos preventivos y despacho en tiempo real</Text>
        </View>
        <View style={styles.liveBadge}>
          <Animated.View style={[styles.liveDot, { opacity: livePulse }]} />
          <Text style={styles.liveText}>EN VIVO</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {RISK_FILTERS.map((rf) => {
          const active = riskFilter === rf
          return (
            <TouchableOpacity
              key={rf}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setRiskFilter(rf)}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                {rf === 'Todas' ? 'Todas' : rf.replace('RIESGO ', '')}
              </Text>
            </TouchableOpacity>
          )
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Cargando alertas...</Text>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="notifications-off-outline" size={38} color={colors.textLight} />
          <Text style={styles.emptyTitle}>Sin alertas activas</Text>
          <Text style={styles.emptyDesc}>
            Cuando la municipalidad emita una alerta comunitaria, aparecerá aquí al instante.
          </Text>
        </View>
      ) : (
        filtered.map((item) => {
          const risk = getRiskStyle(item.riskLevel)
          return (
            <View key={String(item.id)} style={styles.alertCard}>
              <View style={styles.cardTop}>
                <View style={[styles.riskBadge, { backgroundColor: risk.bg }]}>
                  <Ionicons name={risk.icon} size={13} color={risk.text} />
                  <Text style={[styles.riskText, { color: risk.text }]}>
                    {item.riskLevel || 'RIESGO MEDIO'}
                  </Text>
                </View>
                <Text style={styles.timeText}>{item.time || item.date || ''}</Text>
              </View>

              <Text style={styles.alertTitle}>{item.title}</Text>

              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={14} color={colors.primary} />
                <Text style={styles.locationText}>{item.location}</Text>
              </View>

              {!!item.description && (
                <Text style={styles.descText}>{item.description}</Text>
              )}

              {!!item.recommendation && (
                <View style={styles.recBox}>
                  <Text style={styles.recLabel}>Recomendación:</Text>
                  <Text style={styles.recText}>{item.recommendation}</Text>
                </View>
              )}
            </View>
          )
        })
      )}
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
      paddingBottom: 30,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    headerTextCol: {
      flex: 1,
      paddingRight: 10,
    },
    title: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textMain,
    },
    subtitle: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
    },
    liveBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
      gap: 5,
      backgroundColor: colors.urgencyHighBg,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
    },
    liveDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: colors.cne,
    },
    liveText: {
      fontSize: 10.5,
      fontWeight: '800',
      color: colors.cne,
    },
    filterRow: {
      gap: 8,
      paddingBottom: 12,
    },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: colors.bgCard,
      borderWidth: 1,
      borderColor: colors.border,
    },
    filterChipActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    filterChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMain,
    },
    filterChipTextActive: {
      color: '#ffffff',
    },
    centerBox: {
      paddingVertical: 50,
      alignItems: 'center',
      gap: 10,
    },
    loadingText: {
      fontSize: 13,
      color: colors.textMuted,
      fontWeight: '600',
    },
    emptyCard: {
      backgroundColor: colors.bgCard,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 28,
      alignItems: 'center',
      marginTop: 10,
      ...shadows.sm,
    },
    emptyTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textMain,
      marginTop: 10,
    },
    emptyDesc: {
      fontSize: 12.5,
      color: colors.textMuted,
      textAlign: 'center',
      marginTop: 6,
      lineHeight: 18,
    },
    alertCard: {
      backgroundColor: colors.bgCard,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
      marginBottom: 12,
      ...shadows.sm,
    },
    cardTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    riskBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    riskText: {
      fontSize: 10.5,
      fontWeight: '800',
    },
    timeText: {
      fontSize: 11.5,
      color: colors.textMuted,
      fontWeight: '600',
    },
    alertTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.textMain,
      marginBottom: 5,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginBottom: 8,
    },
    locationText: {
      fontSize: 12.5,
      color: colors.primary,
      fontWeight: '600',
      flex: 1,
    },
    descText: {
      fontSize: 13,
      color: colors.textMain,
      lineHeight: 18,
      marginBottom: 8,
    },
    recBox: {
      backgroundColor: colors.bgSubtle,
      borderRadius: 9,
      padding: 10,
    },
    recLabel: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.textMuted,
      marginBottom: 2,
    },
    recText: {
      fontSize: 12,
      color: colors.textMain,
      lineHeight: 17,
    },
  })
