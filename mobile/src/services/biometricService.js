import * as LocalAuthentication from 'expo-local-authentication'
import * as SecureStore from 'expo-secure-store'

const BIOMETRIC_CREDS_KEY = 'barrio_biometric_creds_v1'

export const getBiometricStatus = async () => {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync()
    const isEnrolled = hasHardware ? await LocalAuthentication.isEnrolledAsync() : false
    const types = hasHardware ? await LocalAuthentication.supportedAuthenticationTypesAsync() : []

    const hasFace = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
    const hasFinger = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)

    let label = 'Huella o Face ID'
    let iconName = 'finger-print'
    if (hasFace && !hasFinger) {
      label = 'Face ID'
      iconName = 'scan-outline'
    } else if (hasFinger && !hasFace) {
      label = 'Huella Digital'
      iconName = 'finger-print'
    }

    const raw = await SecureStore.getItemAsync(BIOMETRIC_CREDS_KEY)
    let savedIdentifier = ''
    if (raw) {
      try {
        savedIdentifier = JSON.parse(raw)?.identifier || ''
      } catch {
        savedIdentifier = ''
      }
    }

    return {
      supported: hasHardware,
      enrolled: isEnrolled,
      hasCredentials: !!savedIdentifier,
      savedIdentifier,
      label,
      iconName,
    }
  } catch {
    return {
      supported: false,
      enrolled: false,
      hasCredentials: false,
      savedIdentifier: '',
      label: 'Huella o Face ID',
      iconName: 'finger-print',
    }
  }
}

export const saveBiometricCredentials = async (identifier, password) => {
  if (!identifier || !password) return false
  try {
    await SecureStore.setItemAsync(
      BIOMETRIC_CREDS_KEY,
      JSON.stringify({ identifier, password })
    )
    return true
  } catch {
    return false
  }
}

export const clearBiometricCredentials = async () => {
  try {
    await SecureStore.deleteItemAsync(BIOMETRIC_CREDS_KEY)
    return true
  } catch {
    return false
  }
}

export const authenticateAndGetCredentials = async (label = 'Huella o Face ID') => {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: `Ingresar a Barrio al Día con ${label}`,
      cancelLabel: 'Cancelar',
      fallbackLabel: 'Usar contraseña',
      disableDeviceFallback: false,
    })

    if (!result.success) {
      return { success: false, cancelled: true }
    }

    const raw = await SecureStore.getItemAsync(BIOMETRIC_CREDS_KEY)
    if (!raw) {
      return { success: false, error: 'No hay credenciales biométricas guardadas.' }
    }

    const parsed = JSON.parse(raw)
    if (!parsed?.identifier || !parsed?.password) {
      return { success: false, error: 'Credenciales biométricas incompletas.' }
    }

    return {
      success: true,
      identifier: parsed.identifier,
      password: parsed.password,
    }
  } catch {
    return { success: false, error: 'No se pudo completar la verificación biométrica.' }
  }
}
