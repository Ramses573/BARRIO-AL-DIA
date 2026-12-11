import React, { useState, useEffect, useRef } from 'react'
import { View, Text, ActivityIndicator, Platform, Image } from 'react-native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { Ionicons } from '@expo/vector-icons'
import * as signalR from '@microsoft/signalr'
import { useAppTheme } from '../theme/colors'
import OfflineSyncBanner from '../components/OfflineSyncBanner'
import WelcomeModal from '../components/WelcomeModal'
import { isAuthenticated, logout, getCurrentUser } from '../services/authService'
import {
  getNotifications,
  setupLocalNotificationsAsync,
  triggerLocalAlertNotification
} from '../services/notificationService'
import { DEV_PC_IP, PUBLIC_HTTPS_URL } from '../config'

import NewsFeedScreen from '../screens/NewsFeedScreen'
import AlertsScreen from '../screens/AlertsScreen'
import MapScreen from '../screens/MapScreen'
import ReportScreen from '../screens/ReportScreen'
import TrackScreen from '../screens/TrackScreen'
import ChatScreen from '../screens/ChatScreen'
import ProfileScreen from '../screens/ProfileScreen'

const Tab = createBottomTabNavigator()

export default function AppNavigator() {
  const { colors, isDark } = useAppTheme()
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [authenticated, setAuthenticated] = useState(false)
  const [unreadAlerts, setUnreadAlerts] = useState(0)
  const [showWelcome, setShowWelcome] = useState(false)
  const [welcomeUser, setWelcomeUser] = useState(null)
  const lastAlertIdRef = useRef(0)

  const handleAuthChange = async (status) => {
    const nextAuth = !!status
    setAuthenticated(nextAuth)
    if (nextAuth) {
      const user = await getCurrentUser()
      setWelcomeUser(user)
      setShowWelcome(true)
    } else {
      setShowWelcome(false)
      setWelcomeUser(null)
    }
  }

  useEffect(() => {
    // Exigir inicio de sesión en cada apertura de la app móvil
    logout()
      .catch(() => {})
      .finally(() => {
        setAuthenticated(false)
        setCheckingAuth(false)
      })
  }, [])

  useEffect(() => {
    if (!authenticated) return

    let active = true
    let connection = null

    const checkLatestNotifications = async () => {
      try {
        const list = await getNotifications()
        if (!active || !Array.isArray(list) || list.length === 0) return
        const latest = list[0]
        const latestId = Number(latest?.id) || 0
        if (latestId > lastAlertIdRef.current) {
          lastAlertIdRef.current = latestId
          setUnreadAlerts((c) => c + 1)
          await triggerLocalAlertNotification(latest)
        }
      } catch {
        // Ignorar fallos temporales
      }
    }

    setupLocalNotificationsAsync().catch(() => {})

    getNotifications()
      .then((list) => {
        if (active && Array.isArray(list) && list.length > 0) {
          lastAlertIdRef.current = Math.max(...list.map((n) => Number(n.id) || 0))
        }
      })
      .catch(() => {})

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

      connection.on('NotificationsUpdated', checkLatestNotifications)
      connection.onreconnected(checkLatestNotifications)

      connection.start().catch(() => {})
    } catch {
      // Silencioso en modo offline
    }

    const pollInterval = setInterval(checkLatestNotifications, 8000)

    return () => {
      active = false
      clearInterval(pollInterval)
      if (connection) {
        connection.stop().catch(() => {})
      }
    }
  }, [authenticated])

  if (checkingAuth) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bgPage }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    )
  }

  if (!authenticated) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bgPage }}>
        <View style={{
          backgroundColor: isDark ? colors.darkHeader : colors.primary,
          paddingTop: 44,
          paddingBottom: 14,
          paddingHorizontal: 16,
        }}>
          <Text style={{ color: '#ffffff', fontSize: 18, fontWeight: '800' }}>
            Barrio al Día • Iniciar Sesión
          </Text>
        </View>
        <ProfileScreen onAuthChange={handleAuthChange} />
      </View>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgPage }}>
      <OfflineSyncBanner />
      <WelcomeModal
        visible={showWelcome}
        user={welcomeUser}
        onClose={() => setShowWelcome(false)}
      />
      <Tab.Navigator
        initialRouteName="Noticias"
        screenOptions={({ route }) => ({
          headerStyle: {
            backgroundColor: isDark ? colors.darkHeader : colors.primary,
            elevation: 0,
            shadowOpacity: 0,
          },
          headerTintColor: '#ffffff',
          headerTitleStyle: {
            fontWeight: '800',
            fontSize: 17,
          },
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: {
            backgroundColor: colors.bgCard,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            height: 62,
            paddingBottom: 6,
            paddingTop: 5,
          },
        tabBarItemStyle: {
          paddingHorizontal: 0,
        },
        tabBarLabelStyle: {
          fontSize: 9.5,
          fontWeight: '700',
        },
        tabBarIcon: ({ focused, color, size }) => {
          let iconName
          if (route.name === 'Noticias') {
            iconName = focused ? 'newspaper' : 'newspaper-outline'
          } else if (route.name === 'Alertas') {
            iconName = focused ? 'notifications' : 'notifications-outline'
          } else if (route.name === 'Mapa') {
            iconName = focused ? 'map' : 'map-outline'
          } else if (route.name === 'Reportar') {
            iconName = focused ? 'add-circle' : 'add-circle-outline'
          } else if (route.name === 'Rastrear') {
            iconName = focused ? 'search' : 'search-outline'
          } else if (route.name === 'Chat') {
            return (
              <Image
                source={require('../assets/thor-bot.jpg')}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  borderWidth: focused ? 2 : 1,
                  borderColor: focused ? '#6d28d9' : color,
                }}
              />
            )
          } else if (route.name === 'Perfil') {
            iconName = focused ? 'person-circle' : 'person-circle-outline'
          }
          return <Ionicons name={iconName} size={22} color={color} />
        },
      })}
    >
      <Tab.Screen
        name="Noticias"
        component={NewsFeedScreen}
        options={{
          title: 'Boletín Cantonal',
          tabBarLabel: 'Noticias'
        }}
      />
      <Tab.Screen
        name="Alertas"
        component={AlertsScreen}
        options={{
          title: 'Alertas en Vivo',
          tabBarLabel: 'Alertas',
          tabBarBadge: unreadAlerts > 0 ? unreadAlerts : undefined,
          tabBarBadgeStyle: { backgroundColor: '#dc2626', color: '#ffffff', fontSize: 10, fontWeight: '800' }
        }}
        listeners={{
          tabPress: () => setUnreadAlerts(0),
          focus: () => setUnreadAlerts(0)
        }}
      />
      <Tab.Screen
        name="Mapa"
        component={MapScreen}
        options={{
          title: 'Mapa en Tiempo Real',
          tabBarLabel: 'Mapa'
        }}
      />
      <Tab.Screen
        name="Reportar"
        component={ReportScreen}
        options={{
          title: 'Reporte Ciudadano',
          tabBarLabel: 'Reportar'
        }}
      />
      <Tab.Screen
        name="Rastrear"
        component={TrackScreen}
        options={{
          title: 'Seguimiento de Ticket',
          tabBarLabel: 'Rastrear'
        }}
      />
      <Tab.Screen
        name="Chat"
        component={ChatScreen}
        options={{
          title: 'Asistencia y Chat',
          tabBarLabel: 'Chat'
        }}
      />
      <Tab.Screen
        name="Perfil"
        options={{
          title: 'Perfil Comunitario',
          tabBarLabel: 'Perfil'
        }}
      >
        {(props) => <ProfileScreen {...props} onAuthChange={handleAuthChange} />}
      </Tab.Screen>
      </Tab.Navigator>
    </View>
  )
}
