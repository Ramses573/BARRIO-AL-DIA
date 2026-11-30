import React from 'react'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native'
import AppNavigator from './src/navigation/AppNavigator'
import { useAppTheme } from './src/theme/colors'

export default function App() {
  const { isDark, colors } = useAppTheme()
  const navTheme = isDark
    ? { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.bgPage, card: colors.bgCard, text: colors.textMain, border: colors.border } }
    : { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bgPage, card: colors.bgCard, text: colors.textMain, border: colors.border } }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" backgroundColor={isDark ? colors.darkHeader : colors.primary} />
      <NavigationContainer theme={navTheme}>
        <AppNavigator />
      </NavigationContainer>
    </SafeAreaProvider>
  )
}
