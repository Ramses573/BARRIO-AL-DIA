import React, { useState, useEffect } from 'react'
import { Linking, DeviceEventEmitter } from 'react-native'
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
  const { isDark, colors } = useAppTheme()

  useEffect(() => {
    const subUrl = Linking.addEventListener('url', (event) => {
      const url = event?.url || ''
      if (url.startsWith('exp://') || url.startsWith('exps://')) {
        setIntroKey((k) => k + 1)
        setShowIntro(true)
      }
    })
    const subReplay = DeviceEventEmitter.addListener('barrio:replay-intro', () => {
      setIntroKey((k) => k + 1)
      setShowIntro(true)
    })
    return () => {
      subUrl.remove()
      subReplay.remove()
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
