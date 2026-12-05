import React, { useEffect, useState } from 'react'
import { Modal, View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../theme/colors'

const AUTO_CLOSE_SECONDS = 5

export default function WelcomeModal({ visible, user, onClose }) {
  const { colors } = useAppTheme()
  const [secondsLeft, setSecondsLeft] = useState(AUTO_CLOSE_SECONDS)

  useEffect(() => {
    if (visible) {
      setSecondsLeft(AUTO_CLOSE_SECONDS)
    }
  }, [visible])

  useEffect(() => {
    if (!visible) return undefined
    if (secondsLeft <= 0) {
      onClose?.()
      return undefined
    }
    const timer = setTimeout(() => setSecondsLeft((prev) => prev - 1), 1000)
    return () => clearTimeout(timer)
  }, [visible, secondsLeft, onClose])

  if (!visible) return null

  const roleText = (user?.role || '').toLowerCase()
  const isAdmin =
    user?.userType === 'Official' ||
    roleText.includes('admin') ||
    roleText.includes('municipal') ||
    roleText.includes('inspector')

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
          <View style={styles.badge}>
            <Ionicons name={isAdmin ? 'shield-checkmark' : 'sparkles'} size={14} color="#6d28d9" />
            <Text style={styles.badgeText}>
              {isAdmin ? 'Acceso Administrativo' : 'Comunidad BarrioAlDía'}
            </Text>
          </View>

          <Image source={require('../assets/thor-mascot.png')} style={styles.logo} />

          <Text style={[styles.title, { color: colors.textMain }]}>
            {isAdmin ? '¡Bienvenido, Administrador!' : '¡Bienvenido a BarrioAlDía!'}
          </Text>

          {!!user?.fullName && (
            <Text style={styles.name}>{user.fullName}</Text>
          )}

          <Text style={[styles.desc, { color: colors.textMuted }]}>
            {isAdmin
              ? '¡Hola! Soy Thor 🐶🔍. Ya tengo todo listo para que revises reportes ciudadanos, veas el mapa en vivo y coordines con la comunidad.'
              : '¡Hola! Soy Thor 🐶🔍, tu perro guardián. Ya puedes reportar incidencias con GPS, ver el mapa en tiempo real y recibir alertas de tu cantón.'}
          </Text>

          <Text style={[styles.timer, { color: colors.textMuted }]}>
            Se cerrará automáticamente en {secondsLeft}s
          </Text>

          <TouchableOpacity style={styles.btn} onPress={onClose} activeOpacity={0.85}>
            <Text style={styles.btnText}>Listo</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ede9fe',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 12,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#5b21b6',
  },
  logo: {
    width: 102,
    height: 102,
    borderRadius: 51,
    borderWidth: 3,
    borderColor: '#7c3aed',
    backgroundColor: '#ffffff',
    marginBottom: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: '#6d28d9',
    marginTop: 4,
    marginBottom: 8,
    textAlign: 'center',
  },
  desc: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 14,
  },
  timer: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 12,
  },
  btn: {
    width: '100%',
    backgroundColor: '#6d28d9',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  btnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
})
