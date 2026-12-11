import React, { useState, useEffect } from 'react'
import { Linking } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native'
import AppNavigator from './src/navigation/AppNavigator'
import IntroVideoOverlay from './src/components/IntroVideoOverlay'
import EmailVerificationModal from './src/components/EmailVerificationModal'
import { useAppTheme } from './src/theme/colors'

export default function App() {
  const [showIntro, setShowIntro] = useState(true)
  const { isDark, colors } = useAppTheme()

  useEffect(() => {
    const sub = Linking.addEventListener('url', () => {
      setShowIntro(true)
    })
    return () => sub.remove()
  }, [])
  const navTheme = isDark
    ? { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.bgPage, card: colors.bgCard, text: colors.textMain, border: colors.border } }
    : { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bgPage, card: colors.bgCard, text: colors.textMain, border: colors.border } }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" backgroundColor={isDark ? colors.darkHeader : colors.primary} />
      <NavigationContainer theme={navTheme}>
        <AppNavigator />
      </NavigationContainer>
      {showIntro && <IntroVideoOverlay onFinish={() => setShowIntro(false)} />}
      <EmailVerificationModal ready={!showIntro} />
    </SafeAreaProvider>
  )
}
