import React, { useState, useEffect } from 'react'
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Alert,
  DeviceEventEmitter,
  KeyboardAvoidingView,
  Platform
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../theme/colors'
import {
  verifyEmail,
  getPendingVerificationEmail,
  clearPendingVerificationEmail
} from '../services/authService'

export default function EmailVerificationModal({ ready = true }) {
  const { colors, shadows } = useAppTheme()
  const [visible, setVisible] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!ready) return
    getPendingVerificationEmail().then((pending) => {
      if (pending) {
        setEmail(pending)
        setVisible(true)
      }
    })
  }, [ready])

  useEffect(() => {
    const subOpen = DeviceEventEmitter.addListener('barrio:pending-verification', (pendingEmail) => {
      if (pendingEmail) setEmail(String(pendingEmail))
      setCode('')
      setVisible(true)
    })
    const subDone = DeviceEventEmitter.addListener('barrio:verified', () => {
      setVisible(false)
      setCode('')
    })
    return () => {
      subOpen.remove()
      subDone.remove()
    }
  }, [])

  const handleVerify = async () => {
    if (!email.trim() || !code.trim()) {
      Alert.alert('Datos requeridos', 'Ingresa tu correo y el código de 6 dígitos.')
      return
    }
    setSubmitting(true)
    try {
      const res = await verifyEmail(email, code)
      if (res.success) {
        setVisible(false)
        setCode('')
        Alert.alert('¡Correo verificado!', 'Tu cuenta ya está verificada. Ya puedes iniciar sesión y usar toda la app.')
      } else {
        Alert.alert('Código inválido', res.error || 'Verifica el código enviado a tu correo.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleDismiss = async () => {
    setVisible(false)
    await clearPendingVerificationEmail()
  }

  if (!visible) return null

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleDismiss}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.card, { backgroundColor: colors.bgCard, borderColor: colors.border }, shadows.md]}>
          <View style={styles.headerRow}>
            <View style={[styles.iconBadge, { backgroundColor: `${colors.primary}18` }]}>
              <Ionicons name="mail-unread" size={24} color={colors.primary} />
            </View>
            <TouchableOpacity onPress={handleDismiss} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.title, { color: colors.textMain }]}>
            Verifica tu correo electrónico
          </Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Para acceder completamente a reportes, reacciones, noticias y chat, ingresa el código de 6 dígitos enviado a tu correo.
          </Text>

          <Text style={[styles.label, { color: colors.textMuted }]}>Correo electrónico</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.bgSubtle, borderColor: colors.border, color: colors.textMain }]}
            value={email}
            onChangeText={setEmail}
            placeholder="correo@ejemplo.com"
            placeholderTextColor={colors.textLight}
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <Text style={[styles.label, { color: colors.textMuted }]}>Código de verificación</Text>
          <TextInput
            style={[styles.input, styles.codeInput, { backgroundColor: colors.bgSubtle, borderColor: colors.border, color: colors.textMain }]}
            value={code}
            onChangeText={setCode}
            placeholder="000000"
            placeholderTextColor={colors.textLight}
            keyboardType="number-pad"
            maxLength={6}
          />

          <TouchableOpacity
            style={[styles.btnPrimary, { backgroundColor: colors.primary }, submitting && { opacity: 0.7 }]}
            onPress={handleVerify}
            disabled={submitting}
            activeOpacity={0.85}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={18} color="#ffffff" />
                <Text style={styles.btnPrimaryText}>Verificar correo</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.btnLater} onPress={handleDismiss}>
            <Text style={[styles.btnLaterText, { color: colors.textMuted }]}>Cerrar / Hacerlo luego</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  iconBadge: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '700',
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 12,
  },
  codeInput: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 6,
    textAlign: 'center',
  },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 4,
  },
  btnPrimaryText: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '800',
  },
  btnLater: {
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: 4,
  },
  btnLaterText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
})
