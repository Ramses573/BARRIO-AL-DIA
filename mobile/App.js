import React, { useState, useEffect, useRef } from 'react'
import { Linking, AppState } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native'
import AppNavigator from './src/navigation/AppNavigator'
import IntroVideoOverlay from './src/components/IntroVideoOverlay'
import EmailVerificationModal from './src/components/EmailVerificationModal'
import { useAppTheme } from './src/theme/colors'

export default function App() {
  const [showIntro, setShowIntro] = useState(true)
  const [introKey, setIntroKey] = useState(1)
  const appStateRef = useRef(AppState.currentState)
  const { isDark, colors } = useAppTheme()

  const replayIntro = () => {
    setIntroKey((k) => k + 1)
    setShowIntro(true)
  }

  useEffect(() => {
    const subUrl = Linking.addEventListener('url', replayIntro)
    const subState = AppState.addEventListener('change', (nextState) => {
      if (appStateRef.current === 'background' && nextState === 'active') {
        replayIntro()
      }
      appStateRef.current = nextState
    })
    return () => {
      subUrl.remove()
      subState.remove()
    }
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
      {showIntro && <IntroVideoOverlay key={introKey} onFinish={() => setShowIntro(false)} />}
      <EmailVerificationModal ready={!showIntro} />
    </SafeAreaProvider>
  )
}
