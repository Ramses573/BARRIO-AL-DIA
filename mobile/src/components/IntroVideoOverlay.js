import React, { useEffect, useRef, useState } from 'react'
import { StyleSheet, View, TouchableOpacity, Text } from 'react-native'
import { useVideoPlayer, VideoView } from 'expo-video'
import { setAudioModeAsync } from 'expo-audio'
import { SafeAreaView } from 'react-native-safe-area-context'

const INTRO_VIDEO_SOURCE = require('../assets/intro.mp4')

export default function IntroVideoOverlay({ onFinish }) {
  const finishedRef = useRef(false)
  const [closing, setClosing] = useState(false)

  const player = useVideoPlayer(INTRO_VIDEO_SOURCE, (p) => {
    p.loop = false
    p.muted = false
    p.volume = 1.0
    p.play()
  })

  const handleDone = () => {
    if (finishedRef.current) return
    finishedRef.current = true
    try {
      player.pause()
    } catch {
      // Ignorar si ya fue liberado
    }
    setClosing(true)
    setTimeout(() => {
      onFinish?.()
    }, 40)
  }

  useEffect(() => {
    Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      shouldDuckAndroid: false,
      staysActiveInBackground: false,
    }).catch(() => {})

    const timer = setTimeout(handleDone, 15000)
    return () => clearTimeout(timer)
  }, [])

  const handleReadyForDisplay = (event) => {
    const natW = event?.naturalSize?.width
    const natH = event?.naturalSize?.height
    if (!natW || !natH || !width || !height) return

    const videoAspect = natW / natH
    const screenAspect = width / height
    const ratioDiff = Math.max(videoAspect / screenAspect, screenAspect / videoAspect)

    // Llena toda la pantalla si la proporción es cercana; si difiere mucho, evita recortar contenido
    setResizeMode(ratioDiff <= 1.35 ? ResizeMode.COVER : ResizeMode.CONTAIN)
  }

  return (
    <View style={styles.container}>
      {!closing && (
        <VideoView
          player={player}
          style={styles.video}
          contentFit="contain"
          nativeControls={false}
        />
      )}

      <SafeAreaView style={styles.overlayControls} pointerEvents="box-none">
        <TouchableOpacity style={styles.skipButton} onPress={handleDone} activeOpacity={0.85}>
          <Text style={styles.skipText}>Saltar</Text>
        </TouchableOpacity>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0b0718',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  video: {
    width: '100%',
    height: '100%',
  },
  overlayControls: {
    position: 'absolute',
    right: 18,
    bottom: 24,
  },
  skipButton: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
  },
  skipText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
})
