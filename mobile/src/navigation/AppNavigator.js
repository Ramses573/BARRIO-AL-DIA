import React, { useState, useEffect } from 'react'
import { View, Text, ActivityIndicator } from 'react-native'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../theme/colors'
import OfflineSyncBanner from '../components/OfflineSyncBanner'
import { isAuthenticated, logout } from '../services/authService'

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

  useEffect(() => {
    // Exigir inicio de sesión en cada apertura de la app móvil
    logout()
      .catch(() => {})
      .finally(() => {
        setAuthenticated(false)
        setCheckingAuth(false)
      })
  }, [])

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
        <ProfileScreen onAuthChange={(status) => setAuthenticated(!!status)} />
      </View>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgPage }}>
      <OfflineSyncBanner />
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
            height: 60,
            paddingBottom: 8,
            paddingTop: 6,
          },
        tabBarLabelStyle: {
          fontSize: 10.5,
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
            iconName = focused ? 'chatbubbles' : 'chatbubbles-outline'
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
          tabBarLabel: 'Alertas'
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
          tabBarLabel: 'Asistencia'
        }}
      />
      <Tab.Screen
        name="Perfil"
        options={{
          title: 'Perfil Comunitario',
          tabBarLabel: 'Perfil'
        }}
      >
        {(props) => <ProfileScreen {...props} onAuthChange={(status) => setAuthenticated(!!status)} />}
      </Tab.Screen>
      </Tab.Navigator>
    </View>
  )
}
