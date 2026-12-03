import React, { useEffect, useRef } from 'react'
import { StyleSheet, View, TouchableOpacity, Text } from 'react-native'
import { Video, ResizeMode } from 'expo-av'
import { SafeAreaView } from 'react-native-safe-area-context'

export default function IntroVideoOverlay({ onFinish }) {
  const finishedRef = useRef(false)

  const handleDone = () => {
    if (finishedRef.current) return
    finishedRef.current = true
    onFinish?.()
  }

  useEffect(() => {
    const timer = setTimeout(handleDone, 12000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <View style={styles.container}>
      <Video
        source={require('../assets/intro.mp4')}
        style={styles.video}
        resizeMode={ResizeMode.CONTAIN}
        shouldPlay
        isLooping={false}
        onPlaybackStatusUpdate={(status) => {
          if (status?.didJustFinish) {
            handleDone()
          }
        }}
        onError={handleDone}
      />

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
