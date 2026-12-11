import React, { useState, useEffect, useMemo } from 'react'
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Image,
  Modal
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as ImagePicker from 'expo-image-picker'
import { useAppTheme } from '../theme/colors'
import { MUNICIPAL_ROLE_GROUPS } from '../constants/municipalRoles'
import {
  getCurrentUser,
  getRegisteredCitizens,
  login,
  registerCitizen,
  verifyEmail,
  changePassword,
  forgotPassword,
  resetPassword,
  logout,
  updateUserProfile,
  uploadAvatar,
  resolveAvatarUrl
} from '../services/authService'
import {
  getBiometricStatus,
  saveBiometricCredentials,
  clearBiometricCredentials,
  authenticateAndGetCredentials
} from '../services/biometricService'

export default function ProfileScreen({ navigation, onAuthChange }) {
  const { colors, shadows } = useAppTheme()
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows])
  const [currentUser, setCurrentUser] = useState(null)
  const [resolvedAvatar, setResolvedAvatar] = useState('')
  const [citizens, setCitizens] = useState([])
  const [activeTab, setActiveTab] = useState('perfil') // 'perfil' | 'login' | 'register'
  const [isEditing, setIsEditing] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)

  // Campos de edición de perfil
  const [editFullName, setEditFullName] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editCanton, setEditCanton] = useState('Cartago')
  const [editDistrict, setEditDistrict] = useState('')
  const [editNeighborhood, setEditNeighborhood] = useState('')
  const [editBio, setEditBio] = useState('')
  const [editEmergencyContact, setEditEmergencyContact] = useState('')
  const [editWorkSchedule, setEditWorkSchedule] = useState('')
  const [editBadgeNumber, setEditBadgeNumber] = useState('')
  const [editRole, setEditRole] = useState('')
  const [showRolePicker, setShowRolePicker] = useState(false)

  // Formulario Login
  const [loginIdentifier, setLoginIdentifier] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loadingLogin, setLoadingLogin] = useState(false)

  // Formulario Registro
  const [regFullName, setRegFullName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regCanton, setRegCanton] = useState('Cartago')
  const [regBarrio, setRegBarrio] = useState('')
  const [regPhone, setRegPhone] = useState('')
  const [loadingReg, setLoadingReg] = useState(false)

  // Verificación de correo y cambio obligatorio de contraseña temporal
  const [verifyEmailAddr, setVerifyEmailAddr] = useState('')
  const [verifyCode, setVerifyCode] = useState('')
  const [loadingVerify, setLoadingVerify] = useState(false)
  const [currTempPass, setCurrTempPass] = useState('')
  const [newPersonalPass, setNewPersonalPass] = useState('')
  const [confirmPersonalPass, setConfirmPersonalPass] = useState('')
  const [loadingPassChange, setLoadingPassChange] = useState(false)

  // Recuperación de contraseña ("¿Olvidó su contraseña?")
  const [forgotStep, setForgotStep] = useState('request') // 'request' | 'reset'
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotCode, setForgotCode] = useState('')
  const [forgotNewPass, setForgotNewPass] = useState('')
  const [forgotConfirmPass, setForgotConfirmPass] = useState('')
  const [loadingForgot, setLoadingForgot] = useState(false)

  // Autenticación biométrica (Huella / Face ID)
  const [biometricStatus, setBiometricStatus] = useState({
    supported: false,
    enrolled: false,
    hasCredentials: false,
    savedIdentifier: '',
    label: 'Huella o Face ID',
    iconName: 'finger-print',
  })

  const refreshBiometrics = async () => {
    const bio = await getBiometricStatus()
    setBiometricStatus(bio)
    return bio
  }

  useEffect(() => {
    loadUserData()
  }, [])

  const syncEditFields = async (u) => {
    if (!u) return
    setEditFullName(u.fullName || '')
    setEditEmail(u.email || '')
    setEditPhone(u.phoneNumber || u.phone || '')
    setEditCanton(u.canton || 'Cartago')
    setEditDistrict(u.district || '')
    setEditNeighborhood(u.neighborhood || u.barrio || '')
    setEditBio(u.bio || '')
    setEditEmergencyContact(u.emergencyContact || '')
    setEditWorkSchedule(u.workSchedule || '')
    setEditBadgeNumber(u.badgeNumber || '')
    setEditRole(u.role || 'Administrador Municipal')
    const av = await resolveAvatarUrl(u.avatarUrl || '')
    setResolvedAvatar(av)
  }

  const loadUserData = async () => {
    const user = await getCurrentUser()
    const allCitizens = await getRegisteredCitizens()
    setCitizens(allCitizens)
    await refreshBiometrics()

    if (user) {
      setCurrentUser(user)
      await syncEditFields(user)
      if (user.mustChangePassword) {
        setActiveTab('change_password')
      }
    } else {
      setCurrentUser(null)
      setActiveTab('login')
    }
  }

  const handlePickAvatar = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!perm.granted) {
        Alert.alert('Permiso requerido', 'Se requiere acceso a tu galería para elegir una foto de perfil.')
        return
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75
      })

      if (result.canceled || !result.assets?.[0]?.uri) return

      const localUri = result.assets[0].uri
      setResolvedAvatar(localUri)

      const uploaded = await uploadAvatar(localUri)
      const finalAvatarUrl = uploaded?.avatarUrl || localUri

      const res = await updateUserProfile({
        avatarUrl: finalAvatarUrl
      })
      if (res.success) {
        setCurrentUser(res.user)
        const resolved = await resolveAvatarUrl(res.user.avatarUrl || finalAvatarUrl)
        setResolvedAvatar(resolved)
        Alert.alert('Foto actualizada', 'Tu foto de perfil se guardó correctamente.')
      }
    } catch {
      Alert.alert('Error', 'No se pudo actualizar la foto de perfil.')
    }
  }

  const handleSaveProfile = async () => {
    if (!editFullName.trim()) {
      Alert.alert('Campo requerido', 'El nombre completo es obligatorio.')
      return
    }
    setSavingProfile(true)
    try {
      const res = await updateUserProfile({
        fullName: editFullName.trim(),
        email: editEmail.trim(),
        phoneNumber: editPhone.trim(),
        phone: editPhone.trim(),
        canton: editCanton.trim() || 'Cartago',
        district: editDistrict.trim(),
        neighborhood: editNeighborhood.trim(),
        barrio: editNeighborhood.trim(),
        bio: editBio.trim(),
        emergencyContact: editEmergencyContact.trim(),
        workSchedule: editWorkSchedule.trim(),
        badgeNumber: editBadgeNumber.trim(),
        role: currentUser.userType === 'Official' ? editRole : currentUser.role
      })
      if (res.success) {
        setCurrentUser(res.user)
        const updated = await getRegisteredCitizens()
        setCitizens(updated)
        if (typeof onAuthChange === 'function') onAuthChange(true)
        setIsEditing(false)
        if (res.user?.requiresEmailVerification) {
          Alert.alert(
            'Verifica tu nuevo correo',
            `Te enviamos un código de 6 dígitos a ${res.user.email}. Ingrésalo para confirmar tu nuevo correo.`
          )
        } else {
          Alert.alert('Perfil actualizado', 'Tus datos personales se guardaron correctamente.')
        }
      } else {
        Alert.alert('Error', res.error || 'No se pudo actualizar el perfil.')
      }
    } finally {
      setSavingProfile(false)
    }
  }

  const handleSelectCitizen = async (citizen) => {
    const res = await login(citizen.username, citizen.password || '123')
    if (res.success) {
      setCurrentUser(res.user)
      await syncEditFields(res.user)
      setIsEditing(false)
      Alert.alert('Perfil activado', `Iniciaste como ${res.user.fullName} (${res.user.canton}). Los próximos reportes se firmarán con tu nombre.`)
      setActiveTab('perfil')
    } else {
      Alert.alert('Aviso', res.error || 'No se pudo activar el usuario.')
    }
  }

  const handleLoginSubmit = async () => {
    if (!loginIdentifier.trim()) {
      Alert.alert('Campo requerido', 'Ingresa tu usuario, correo o teléfono.')
      return
    }
    setLoadingLogin(true)
    try {
      const enteredId = loginIdentifier.trim()
      const enteredPass = loginPassword.trim()
      const res = await login(enteredId, enteredPass)
      if (res.success) {
        setCurrentUser(res.user)
        setLoginIdentifier('')
        setLoginPassword('')
        if (res.user?.mustChangePassword) {
          setActiveTab('change_password')
          Alert.alert('Cambio obligatorio', 'Ingresaste con una contraseña temporal. Define tu nueva contraseña para continuar.')
        } else {
          const bio = await refreshBiometrics()
          const finishSuccess = () => {
            if (typeof onAuthChange === 'function') onAuthChange(true)
            setActiveTab('perfil')
          }

          if (bio.enrolled && (!bio.hasCredentials || bio.savedIdentifier.toLowerCase() !== enteredId.toLowerCase())) {
            Alert.alert(
              `Activar ${bio.label}`,
              `¿Deseas activar el inicio de sesión rápido con ${bio.label} para tu próxima visita?`,
              [
                { text: 'Ahora no', style: 'cancel', onPress: finishSuccess },
                {
                  text: 'Activar',
                  onPress: async () => {
                    await saveBiometricCredentials(enteredId, enteredPass)
                    await refreshBiometrics()
                    finishSuccess()
                  }
                }
              ]
            )
          } else {
            Alert.alert('¡Bienvenido!', `Has iniciado sesión como ${res.user.fullName}`)
            finishSuccess()
          }
        }
      } else if (res.requiresVerification) {
        setVerifyEmailAddr(res.email || loginIdentifier.trim())
        setActiveTab('verify')
        Alert.alert('Verificación pendiente', res.error || 'Ingresa el código de verificación enviado a tu correo.')
      } else {
        Alert.alert('Error de acceso', res.error || 'Credenciales inválidas.')
      }
    } catch {
      Alert.alert('Error', 'Ocurrió un fallo de conexión.')
    } finally {
      setLoadingLogin(false)
    }
  }

  const handleBiometricLogin = async () => {
    setLoadingLogin(true)
    try {
      const bioRes = await authenticateAndGetCredentials(biometricStatus.label)
      if (!bioRes.success) {
        if (!bioRes.cancelled) {
          Alert.alert('Acceso biométrico', bioRes.error || 'No se pudo verificar tu identidad.')
        }
        return
      }

      const res = await login(bioRes.identifier, bioRes.password)
      if (res.success) {
        setCurrentUser(res.user)
        await syncEditFields(res.user)
        if (res.user?.mustChangePassword) {
          setActiveTab('change_password')
        } else {
          if (typeof onAuthChange === 'function') onAuthChange(true)
          setActiveTab('perfil')
        }
      } else {
        const isCredentialError = (res.error || '').toLowerCase().includes('credenciales')
        if (isCredentialError) {
          await clearBiometricCredentials()
          await refreshBiometrics()
          setLoginIdentifier(bioRes.identifier || '')
          Alert.alert(
            'Huella desactualizada',
            'La contraseña guardada en la huella ya no coincide con el servidor. Inicia sesión manualmente con tu usuario y contraseña para actualizarla.'
          )
        } else {
          Alert.alert('Sesión vencida', res.error || 'Ingresa tu contraseña nuevamente.')
        }
      }
    } catch {
      Alert.alert('Error', 'Ocurrió un fallo al iniciar sesión con biometría.')
    } finally {
      setLoadingLogin(false)
    }
  }

  const handleDisableBiometrics = async () => {
    await clearBiometricCredentials()
    await refreshBiometrics()
    Alert.alert('Biometría desactivada', `Se eliminó el acceso guardado con ${biometricStatus.label}.`)
  }

  const handleRegisterSubmit = async () => {
    if (!regFullName.trim()) {
      Alert.alert('Campo requerido', 'Por favor ingresa tu nombre y apellidos.')
      return
    }
    if (!regEmail.trim() || !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(regEmail.trim())) {
      Alert.alert('Correo inválido', 'Por favor ingresa un correo electrónico con dominio válido (ej. usuario@gmail.com).')
      return
    }
    if (!regBarrio.trim()) {
      Alert.alert('Campo requerido', 'Por favor ingresa tu barrio o comunidad.')
      return
    }
    if (regPhone.trim() && !/^\d{8}$/.test(regPhone.replace(/[\s\-()]+/g, ''))) {
      Alert.alert('Teléfono inválido', 'Si ingresas teléfono, debe tener 8 dígitos válidos de Costa Rica.')
      return
    }
    setLoadingReg(true)
    try {
      const res = await registerCitizen({
        fullName: regFullName.trim(),
        email: regEmail.trim().toLowerCase(),
        canton: regCanton,
        barrio: regBarrio.trim(),
        phone: regPhone.trim()
      })

      if (res.success) {
        setVerifyEmailAddr(res.email || regEmail.trim().toLowerCase())
        setVerifyCode('')
        setActiveTab('verify')
        Alert.alert(
          'Revisa tu correo',
          `Enviamos un código de verificación y tu contraseña temporal a ${res.email || regEmail}.`
        )
        setRegFullName('')
        setRegEmail('')
        setRegBarrio('')
        setRegPhone('')
      } else {
        Alert.alert('Error', res.error || 'No se pudo completar el registro.')
      }
    } catch {
      Alert.alert('Error', 'Error inesperado al registrar el vecino.')
    } finally {
      setLoadingReg(false)
    }
  }

  const handleVerifySubmit = async () => {
    if (!verifyEmailAddr.trim() || !verifyCode.trim()) {
      Alert.alert('Datos requeridos', 'Ingresa tu correo y el código de 6 dígitos.')
      return
    }
    setLoadingVerify(true)
    const res = await verifyEmail(verifyEmailAddr, verifyCode)
    setLoadingVerify(false)
    if (res.success) {
      Alert.alert('¡Cuenta verificada!', 'Ahora inicia sesión con tu correo/usuario y la contraseña temporal que llegó a tu correo.')
      setLoginIdentifier(verifyEmailAddr.trim())
      setLoginPassword('')
      setVerifyCode('')
      setActiveTab('login')
    } else {
      Alert.alert('Verificación fallida', res.error || 'Código incorrecto o expirado.')
    }
  }

  const handleChangeTempPassword = async () => {
    if (!currTempPass.trim() || !newPersonalPass.trim() || !confirmPersonalPass.trim()) {
      Alert.alert('Campos requeridos', 'Completa todos los campos.')
      return
    }
    const cleanNewPass = newPersonalPass.trim()
    if (cleanNewPass.length < 8 || !/[A-Za-z]/.test(cleanNewPass) || !/[0-9]/.test(cleanNewPass)) {
      Alert.alert('Contraseña débil', 'La nueva contraseña debe tener al menos 8 caracteres, incluyendo una letra y un número.')
      return
    }
    if (newPersonalPass !== confirmPersonalPass) {
      Alert.alert('No coinciden', 'La confirmación debe coincidir con tu nueva contraseña.')
      return
    }
    setLoadingPassChange(true)
    const res = await changePassword(currTempPass, newPersonalPass.trim())
    setLoadingPassChange(false)
    if (res.success) {
      setCurrentUser(res.user)
      await syncEditFields(res.user)
      setCurrTempPass('')
      setNewPersonalPass('')
      setConfirmPersonalPass('')
      setActiveTab('perfil')
      Alert.alert('¡Listo!', 'Tu contraseña ha sido actualizada.')
      if (typeof onAuthChange === 'function') onAuthChange(true)
    } else {
      Alert.alert('Error', res.error || 'No se pudo actualizar la contraseña.')
    }
  }

  const handleRequestResetCode = async () => {
    if (!forgotEmail.trim()) {
      Alert.alert('Campo requerido', 'Ingresa tu correo electrónico o usuario.')
      return
    }
    setLoadingForgot(true)
    const res = await forgotPassword(forgotEmail.trim())
    setLoadingForgot(false)
    if (res.success) {
      setForgotStep('reset')
      Alert.alert('Revisa tu correo', 'Si tu cuenta está registrada, enviamos un código de 6 dígitos para restablecer tu contraseña.')
    } else {
      Alert.alert('Error', res.error || 'No se pudo enviar el código.')
    }
  }

  const handleConfirmResetPassword = async () => {
    if (!forgotEmail.trim() || !forgotCode.trim() || !forgotNewPass.trim()) {
      Alert.alert('Campos requeridos', 'Completa todos los campos.')
      return
    }
    const cleanResetPass = forgotNewPass.trim()
    if (cleanResetPass.length < 8 || !/[A-Za-z]/.test(cleanResetPass) || !/[0-9]/.test(cleanResetPass)) {
      Alert.alert('Contraseña débil', 'La contraseña debe tener al menos 8 caracteres, incluyendo una letra y un número.')
      return
    }
    if (forgotNewPass !== forgotConfirmPass) {
      Alert.alert('No coinciden', 'Las contraseñas no coinciden.')
      return
    }
    setLoadingForgot(true)
    const res = await resetPassword(forgotEmail.trim(), forgotCode.trim(), forgotNewPass.trim())
    setLoadingForgot(false)
    if (res.success) {
      Alert.alert('¡Contraseña restablecida!', 'Ya puedes iniciar sesión con tu nueva contraseña.')
      setLoginIdentifier(forgotEmail.trim())
      setLoginPassword('')
      setForgotCode('')
      setForgotNewPass('')
      setForgotConfirmPass('')
      setForgotStep('request')
      setActiveTab('login')
    } else {
      Alert.alert('Error', res.error || 'El código es incorrecto o ha expirado.')
    }
  }

  const handleLogout = async () => {
    setActiveTab('login')
    setCurrentUser(null)
    if (typeof onAuthChange === 'function') onAuthChange(false)
    await logout()
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={true}
    >
      {/* Pestañas Superiores */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'perfil' && styles.tabBtnActive]}
          onPress={() => setActiveTab('perfil')}
        >
          <Ionicons
            name="person-circle"
            size={15}
            color={activeTab === 'perfil' ? colors.primary : colors.textMuted}
          />
          <Text
            style={[styles.tabBtnText, activeTab === 'perfil' && styles.tabBtnTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            Mi Perfil
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'login' && styles.tabBtnActive]}
          onPress={() => setActiveTab('login')}
        >
          <Ionicons
            name="log-in"
            size={15}
            color={activeTab === 'login' ? colors.primary : colors.textMuted}
          />
          <Text
            style={[styles.tabBtnText, activeTab === 'login' && styles.tabBtnTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            Ingresar
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'register' && styles.tabBtnActive]}
          onPress={() => setActiveTab('register')}
        >
          <Ionicons
            name="person-add"
            size={15}
            color={activeTab === 'register' ? colors.primary : colors.textMuted}
          />
          <Text
            style={[styles.tabBtnText, activeTab === 'register' && styles.tabBtnTextActive]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            Crear Cuenta
          </Text>
        </TouchableOpacity>
      </View>

      {/* 1. VISTA DE PERFIL ACTIVO */}
      {activeTab === 'perfil' && (
        <View>
          {currentUser ? (
            <View style={styles.profileCard}>
              <TouchableOpacity
                style={styles.avatarCircle}
                onPress={handlePickAvatar}
                activeOpacity={0.8}
              >
                {resolvedAvatar ? (
                  <Image source={{ uri: resolvedAvatar }} style={styles.avatarImg} />
                ) : (
                  <Ionicons name="person" size={42} color="#ffffff" />
                )}
                <View style={styles.avatarCamBadge}>
                  <Ionicons name="camera" size={14} color="#ffffff" />
                </View>
              </TouchableOpacity>
              <Text style={styles.avatarHint}>Toca la foto para cambiarla</Text>
              <Text style={styles.profileName}>{currentUser.fullName}</Text>
              <Text style={styles.profileRole}>{currentUser.role || 'Vecino Comunitario'}</Text>

              <View style={styles.badgeLocation}>
                <Ionicons name="location" size={14} color={colors.primary} />
                <Text style={styles.badgeLocationText}>
                  {currentUser.neighborhood || currentUser.barrio || 'Centro'}
                  {currentUser.district ? `, ${currentUser.district}` : ''}
                  {`, ${currentUser.canton || 'Cartago'}`}
                </Text>
              </View>

              {isEditing ? (
                <View style={styles.editFormWrap}>
                  <Text style={styles.editFieldLabel}>Nombre y Apellidos</Text>
                  <TextInput
                    style={styles.editInput}
                    value={editFullName}
                    onChangeText={setEditFullName}
                  />

                  <Text style={styles.editFieldLabel}>Correo Electrónico</Text>
                  <TextInput
                    style={styles.editInput}
                    value={editEmail}
                    onChangeText={setEditEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />

                  <Text style={styles.editFieldLabel}>Teléfono / WhatsApp</Text>
                  <TextInput
                    style={styles.editInput}
                    value={editPhone}
                    onChangeText={setEditPhone}
                    keyboardType="phone-pad"
                  />

                  <Text style={styles.editFieldLabel}>Cantón</Text>
                  <TextInput
                    style={styles.editInput}
                    value={editCanton}
                    onChangeText={setEditCanton}
                  />

                  <Text style={styles.editFieldLabel}>Distrito</Text>
                  <TextInput
                    style={styles.editInput}
                    value={editDistrict}
                    onChangeText={setEditDistrict}
                  />

                  <Text style={styles.editFieldLabel}>Barrio / Comunidad</Text>
                  <TextInput
                    style={styles.editInput}
                    value={editNeighborhood}
                    onChangeText={setEditNeighborhood}
                  />

                  <Text style={styles.editFieldLabel}>Biografía / Rol Comunitario</Text>
                  <TextInput
                    style={styles.editInput}
                    value={editBio}
                    onChangeText={setEditBio}
                  />

                  {currentUser.userType === 'Official' ? (
                    <>
                      <Text style={styles.editFieldLabel}>Cargo o Rol Municipal (ComboBox)</Text>
                      <TouchableOpacity
                        style={[styles.editInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
                        onPress={() => setShowRolePicker(true)}
                        activeOpacity={0.75}
                      >
                        <Text style={{ color: colors.textMain, fontSize: 13.5, flex: 1 }} numberOfLines={1}>
                          {editRole || 'Seleccionar cargo municipal...'}
                        </Text>
                        <Ionicons name="chevron-down" size={18} color={colors.primary} />
                      </TouchableOpacity>

                      <Text style={styles.editFieldLabel}>Placa / Folio Institucional</Text>
                      <TextInput
                        style={styles.editInput}
                        value={editBadgeNumber}
                        onChangeText={setEditBadgeNumber}
                      />
                      <Text style={styles.editFieldLabel}>Turno / Horario de Atención</Text>
                      <TextInput
                        style={styles.editInput}
                        value={editWorkSchedule}
                        onChangeText={setEditWorkSchedule}
                      />
                    </>
                  ) : (
                    <>
                      <Text style={styles.editFieldLabel}>Contacto de Emergencia (Opcional)</Text>
                      <TextInput
                        style={styles.editInput}
                        value={editEmergencyContact}
                        onChangeText={setEditEmergencyContact}
                      />
                    </>
                  )}

                  <View style={styles.editActionsRow}>
                    <TouchableOpacity
                      style={styles.btnCancelEdit}
                      onPress={() => {
                        syncEditFields(currentUser)
                        setIsEditing(false)
                      }}
                    >
                      <Text style={styles.btnCancelEditText}>Cancelar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.btnSaveEdit}
                      onPress={handleSaveProfile}
                      disabled={savingProfile}
                    >
                      {savingProfile ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <Text style={styles.btnSaveEditText}>Guardar Datos</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <>
                  <View style={styles.infoGrid}>
                    <View style={styles.infoItem}>
                      <Text style={styles.infoLabel}>Usuario:</Text>
                      <Text style={styles.infoValue}>{currentUser.username || 'vecino'}</Text>
                    </View>
                    <View style={styles.infoItem}>
                      <Text style={styles.infoLabel}>Correo:</Text>
                      <Text style={styles.infoValue}>{currentUser.email || 'No registrado'}</Text>
                    </View>
                    <View style={styles.infoItem}>
                      <Text style={styles.infoLabel}>Teléfono:</Text>
                      <Text style={styles.infoValue}>{currentUser.phoneNumber || currentUser.phone || '8888-0000'}</Text>
                    </View>
                    {currentUser.bio ? (
                      <View style={styles.infoItem}>
                        <Text style={styles.infoLabel}>Biografía:</Text>
                        <Text style={[styles.infoValue, { flex: 1, textAlign: 'right', marginLeft: 12 }]}>
                          {currentUser.bio}
                        </Text>
                      </View>
                    ) : null}
                    {currentUser.workSchedule ? (
                      <View style={styles.infoItem}>
                        <Text style={styles.infoLabel}>Horario:</Text>
                        <Text style={styles.infoValue}>{currentUser.workSchedule}</Text>
                      </View>
                    ) : null}
                    {currentUser.emergencyContact ? (
                      <View style={styles.infoItem}>
                        <Text style={styles.infoLabel}>Emergencia:</Text>
                        <Text style={styles.infoValue}>{currentUser.emergencyContact}</Text>
                      </View>
                    ) : null}
                    <View style={styles.infoItem}>
                      <Text style={styles.infoLabel}>Visibilidad:</Text>
                      <Text style={[styles.infoValue, { color: colors.primary, fontWeight: '800' }]}>
                        Firma pública en reportes
                      </Text>
                    </View>
                  </View>

                  <TouchableOpacity
                    style={styles.btnEditProfile}
                    onPress={() => {
                      syncEditFields(currentUser)
                      setIsEditing(true)
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="create-outline" size={18} color="#ffffff" />
                    <Text style={styles.btnEditProfileText}>Personalizar Datos y Foto</Text>
                  </TouchableOpacity>
                </>
              )}

              <View style={styles.helpNoteBox}>
                <Ionicons name="shield-checkmark" size={18} color={colors.primary} />
                <Text style={styles.helpNoteText}>
                  Cuando crees un reporte sin marcar "Anónimo", aparecerá tu nombre ({currentUser.fullName}) en el ticket del portal web municipal.
                </Text>
              </View>

              {biometricStatus.enrolled && (
                <View style={styles.biometricCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <Ionicons name={biometricStatus.iconName} size={22} color="#6d28d9" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.biometricCardTitle}>Acceso con {biometricStatus.label}</Text>
                      <Text style={styles.biometricCardSub}>
                        {biometricStatus.hasCredentials
                          ? `Activo para ${biometricStatus.savedIdentifier}`
                          : 'Inicia sesión con contraseña para activarlo'}
                      </Text>
                    </View>
                  </View>
                  {biometricStatus.hasCredentials && (
                    <TouchableOpacity style={styles.btnDisableBio} onPress={handleDisableBiometrics}>
                      <Text style={styles.btnDisableBioText}>Desactivar</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              <TouchableOpacity
                style={styles.btnLogout}
                onPress={handleLogout}
                activeOpacity={0.8}
              >
                <Ionicons name="log-out-outline" size={18} color="#dc2626" />
                <Text style={styles.btnLogoutText}>Cerrar Sesión</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.noUserBox}>
              <Ionicons name="alert-circle" size={48} color={colors.textMuted} />
              <Text style={styles.noUserTitle}>Sin sesión comunitaria activa</Text>
              <Text style={styles.noUserSub}>
                Elige un vecino de la lista rápida o ingresa con tu cuenta.
              </Text>
            </View>
          )}

          {/* Selector Rápido de Vecinos Comunitarios */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>
              <Ionicons name="people" size={18} color={colors.primary} /> Vecinos Registrados en la Comunidad
            </Text>
            <Text style={styles.sectionSubtitle}>
              Toca un vecino para cambiar de identidad inmediatamente:
            </Text>

            {citizens.map(c => {
              const isSelected = currentUser && (currentUser.id === c.id || currentUser.username === c.username)
              return (
                <TouchableOpacity
                  key={c.id || c.username}
                  style={[styles.citizenChoiceCard, isSelected && styles.citizenChoiceSelected]}
                  onPress={() => handleSelectCitizen(c)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.choiceAvatar, isSelected && { backgroundColor: colors.primary }]}>
                    <Ionicons name="person" size={20} color={isSelected ? '#ffffff' : colors.textMuted} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.choiceName, isSelected && { color: colors.primary, fontWeight: '800' }]}>
                      {c.fullName}
                    </Text>
                    <Text style={styles.choiceLocation}>
                      {c.barrio}, {c.canton} • {c.role}
                    </Text>
                  </View>
                  {isSelected ? (
                    <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  )}
                </TouchableOpacity>
              )
            })}
          </View>
        </View>
      )}

      {/* 2. VISTA DE INICIO DE SESIÓN */}
      {activeTab === 'login' && (
        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <Ionicons name="lock-closed" size={32} color={colors.primary} />
            <Text style={styles.formTitle}>Iniciar Sesión Ciudadana</Text>
            <Text style={styles.formSubtitle}>
              Ingresa tu usuario, correo electrónico o número telefónico registrado.
            </Text>
          </View>

          <Text style={styles.inputLabel}>Usuario, Correo o Teléfono:</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            value={loginIdentifier}
            onChangeText={setLoginIdentifier}
            autoCapitalize="none"
          />

          <Text style={styles.inputLabel}>Contraseña:</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            value={loginPassword}
            onChangeText={setLoginPassword}
            secureTextEntry
          />

          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={handleLoginSubmit}
            disabled={loadingLogin}
            activeOpacity={0.8}
          >
            {loadingLogin ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Ionicons name="log-in" size={18} color="#ffffff" />
                <Text style={styles.btnPrimaryText}>Ingresar al Sistema</Text>
              </>
            )}
          </TouchableOpacity>

          {biometricStatus.enrolled && biometricStatus.hasCredentials && (
            <TouchableOpacity
              style={styles.btnBiometricLogin}
              onPress={handleBiometricLogin}
              disabled={loadingLogin}
              activeOpacity={0.85}
            >
              <Ionicons name={biometricStatus.iconName} size={20} color="#6d28d9" />
              <Text style={styles.btnBiometricLoginText}>
                Ingresar con {biometricStatus.label}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={{ alignSelf: 'center', marginTop: 14, paddingVertical: 6 }}
            onPress={() => {
              setForgotEmail(loginIdentifier.trim())
              setForgotStep('request')
              setActiveTab('forgot')
            }}
          >
            <Text style={{ color: colors.primary, fontSize: 13.5, fontWeight: '700' }}>
              ¿Olvidó su contraseña?
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 3. VISTA DE CREAR CUENTA */}
      {activeTab === 'register' && (
        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <Ionicons name="person-add" size={32} color={colors.primary} />
            <Text style={styles.formTitle}>Registro de Vecino Comunitario</Text>
            <Text style={styles.formSubtitle}>
              Únete a la red vecinal de Cartago, Turrialba y Tarrazú para fiscalizar tu barrio.
            </Text>
          </View>

          <Text style={styles.inputLabel}>Nombre y Apellidos completos (*):</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            value={regFullName}
            onChangeText={setRegFullName}
          />

          <Text style={styles.inputLabel}>Correo Electrónico (*):</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            value={regEmail}
            onChangeText={setRegEmail}
          />

          <Text style={styles.inputLabel}>Cantón de Residencia (*):</Text>
          <View style={styles.cantonPickerRow}>
            {['Cartago', 'Turrialba', 'Tarrazú'].map(cant => {
              const isSelected = regCanton === cant
              return (
                <TouchableOpacity
                  key={cant}
                  style={[styles.cantonOptionBtn, isSelected && styles.cantonOptionBtnActive]}
                  onPress={() => setRegCanton(cant)}
                >
                  <Text style={[styles.cantonOptionText, isSelected && styles.cantonOptionTextActive]}>
                    {cant}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>

          <Text style={styles.inputLabel}>Barrio o Comunidad (*):</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            value={regBarrio}
            onChangeText={setRegBarrio}
          />

          <Text style={styles.inputLabel}>Teléfono Celular:</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
            value={regPhone}
            onChangeText={setRegPhone}
          />

          <Text style={[styles.formSubtitle, { marginBottom: 12, textAlign: 'left' }]}>
            Te enviaremos un enlace/código de verificación y una contraseña temporal a tu correo.
          </Text>

          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={handleRegisterSubmit}
            disabled={loadingReg}
            activeOpacity={0.8}
          >
            {loadingReg ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={18} color="#ffffff" />
                <Text style={styles.btnPrimaryText}>Crear Cuenta y Enviar Código</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* 4. VISTA DE VERIFICAR CORREO */}
      {activeTab === 'verify' && (
        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <Ionicons name="mail-open" size={32} color={colors.primary} />
            <Text style={styles.formTitle}>Verificar Correo</Text>
            <Text style={styles.formSubtitle}>
              Ingresa el código de 6 dígitos que enviamos a tu correo junto con tu contraseña temporal.
            </Text>
          </View>

          <Text style={styles.inputLabel}>Correo Electrónico (*):</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            value={verifyEmailAddr}
            onChangeText={setVerifyEmailAddr}
          />

          <Text style={styles.inputLabel}>Código de Verificación (*):</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            keyboardType="number-pad"
            maxLength={10}
            value={verifyCode}
            onChangeText={setVerifyCode}
          />

          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={handleVerifySubmit}
            disabled={loadingVerify}
            activeOpacity={0.8}
          >
            {loadingVerify ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Ionicons name="shield-checkmark" size={18} color="#ffffff" />
                <Text style={styles.btnPrimaryText}>Verificar Cuenta</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* 5. CAMBIO OBLIGATORIO DE CONTRASEÑA TEMPORAL */}
      {activeTab === 'change_password' && (
        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <Ionicons name="key" size={32} color={colors.primary} />
            <Text style={styles.formTitle}>Cambia tu contraseña temporal</Text>
            <Text style={styles.formSubtitle}>
              Por seguridad, define tu contraseña personal antes de usar la aplicación.
            </Text>
          </View>

          <Text style={styles.inputLabel}>Contraseña Temporal Actual (*):</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            value={currTempPass}
            onChangeText={setCurrTempPass}
          />

          <Text style={styles.inputLabel}>Nueva Contraseña (*):</Text>
          <TextInput
            style={styles.input}
            placeholder="Mín. 8 caracteres, 1 letra y 1 número"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            value={newPersonalPass}
            onChangeText={setNewPersonalPass}
          />
          <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: -6, marginBottom: 10 }}>
            Requisitos: mínimo 8 caracteres, al menos 1 letra y 1 número.
          </Text>

          <Text style={styles.inputLabel}>Confirmar Nueva Contraseña (*):</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            value={confirmPersonalPass}
            onChangeText={setConfirmPersonalPass}
          />

          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={handleChangeTempPassword}
            disabled={loadingPassChange}
            activeOpacity={0.8}
          >
            {loadingPassChange ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Ionicons name="save" size={18} color="#ffffff" />
                <Text style={styles.btnPrimaryText}>Guardar Contraseña y Entrar</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* 6. RECUPERAR CONTRASEÑA ("¿Olvidó su contraseña?") */}
      {activeTab === 'forgot' && (
        <View style={styles.formCard}>
          <View style={styles.formHeader}>
            <Ionicons name="help-circle" size={32} color={colors.primary} />
            <Text style={styles.formTitle}>¿Olvidó su contraseña?</Text>
            <Text style={styles.formSubtitle}>
              {forgotStep === 'request'
                ? 'Ingresa tu correo o usuario para enviarte un código de recuperación.'
                : 'Ingresa el código de 6 dígitos enviado a tu correo y tu nueva contraseña.'}
            </Text>
          </View>

          <Text style={styles.inputLabel}>Correo Electrónico o Usuario (*):</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            value={forgotEmail}
            onChangeText={setForgotEmail}
          />

          {forgotStep === 'reset' && (
            <>
              <Text style={styles.inputLabel}>Código de Recuperación (*):</Text>
              <TextInput
                style={styles.input}
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                maxLength={10}
                value={forgotCode}
                onChangeText={setForgotCode}
              />

              <Text style={styles.inputLabel}>Nueva Contraseña (*):</Text>
              <TextInput
                style={styles.input}
                placeholder="Mín. 8 caracteres, 1 letra y 1 número"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                value={forgotNewPass}
                onChangeText={setForgotNewPass}
              />
              <Text style={{ fontSize: 11.5, color: colors.textMuted, marginTop: -6, marginBottom: 10 }}>
                Requisitos: mínimo 8 caracteres, al menos 1 letra y 1 número.
              </Text>

              <Text style={styles.inputLabel}>Confirmar Nueva Contraseña (*):</Text>
              <TextInput
                style={styles.input}
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                value={forgotConfirmPass}
                onChangeText={setForgotConfirmPass}
              />
            </>
          )}

          <TouchableOpacity
            style={styles.btnPrimary}
            onPress={forgotStep === 'request' ? handleRequestResetCode : handleConfirmResetPassword}
            disabled={loadingForgot}
            activeOpacity={0.8}
          >
            {loadingForgot ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <>
                <Ionicons name="mail" size={18} color="#ffffff" />
                <Text style={styles.btnPrimaryText}>
                  {forgotStep === 'request' ? 'Enviar Código de Recuperación' : 'Restablecer Contraseña'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={{ alignSelf: 'center', marginTop: 14, paddingVertical: 6 }}
            onPress={() => setActiveTab('login')}
          >
            <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '700' }}>
              Volver a Iniciar Sesión
            </Text>
          </TouchableOpacity>
        </View>
      )}
      {/* Modal ComboBox de Cargos Municipales */}
      <Modal
        visible={showRolePicker}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowRolePicker(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: colors.bgCard, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '80%', paddingBottom: 24 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.textMain }}>Cargo o Rol Municipal</Text>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>Código Municipal (Ley N.º 7794 • Costa Rica)</Text>
              </View>
              <TouchableOpacity onPress={() => setShowRolePicker(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ paddingHorizontal: 16, paddingTop: 8 }}>
              {MUNICIPAL_ROLE_GROUPS.map((grp) => (
                <View key={grp.group} style={{ marginBottom: 14 }}>
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>
                    {grp.group}
                  </Text>
                  {grp.roles.map((r) => {
                    const selected = editRole === r
                    return (
                      <TouchableOpacity
                        key={r}
                        onPress={() => {
                          setEditRole(r)
                          setShowRolePicker(false)
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingVertical: 11,
                          paddingHorizontal: 12,
                          borderRadius: 10,
                          marginBottom: 4,
                          backgroundColor: selected ? colors.primary + '14' : colors.bgSubtle,
                          borderWidth: 1,
                          borderColor: selected ? colors.primary : colors.border,
                        }}
                      >
                        <Text style={{ fontSize: 13.5, fontWeight: selected ? '700' : '500', color: selected ? colors.primary : colors.textMain, flex: 1 }}>
                          {r}
                        </Text>
                        {selected && <Ionicons name="checkmark-circle" size={18} color={colors.primary} />}
                      </TouchableOpacity>
                    )
                  })}
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  )
}

const createStyles = (colors, shadows) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPage
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40
  },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: colors.bgCard,
    borderRadius: 12,
    padding: 4,
    gap: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm
  },
  tabBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 8,
    gap: 4
  },
  tabBtnActive: {
    backgroundColor: colors.primary + '14'
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    flexShrink: 1
  },
  tabBtnTextActive: {
    color: colors.primary
  },
  profileCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
    ...shadows.sm
  },
  avatarCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    position: 'relative',
  },
  avatarImg: {
    width: 84,
    height: 84,
    borderRadius: 42,
  },
  avatarCamBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  avatarHint: {
    fontSize: 11,
    color: '#64748b',
    marginBottom: 8,
  },
  btnEditProfile: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 11,
    borderRadius: 10,
    marginTop: 14,
  },
  btnEditProfileText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13.5,
  },
  editFormWrap: {
    width: '100%',
    gap: 8,
    marginTop: 6,
  },
  editFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    marginTop: 4,
  },
  editInput: {
    backgroundColor: colors.bgSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13.5,
    color: colors.textMain,
  },
  editActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  btnCancelEdit: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  btnCancelEditText: {
    color: colors.textMuted,
    fontWeight: '700',
    fontSize: 13,
  },
  btnSaveEdit: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  btnSaveEditText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  profileName: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.textMain,
    textAlign: 'center'
  },
  profileRole: {
    fontSize: 13,
    color: colors.primary,
    fontWeight: '700',
    marginTop: 2
  },
  badgeLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.bgSubtle,
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 20,
    marginTop: 8,
    marginBottom: 16
  },
  badgeLocationText: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '600'
  },
  infoGrid: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
    gap: 10
  },
  infoItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  infoLabel: {
    fontSize: 12.5,
    color: '#64748b',
    fontWeight: '600'
  },
  infoValue: {
    fontSize: 13,
    color: '#1e293b',
    fontWeight: '700'
  },
  helpNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.primary + '0d',
    borderRadius: 10,
    padding: 12,
    marginTop: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.primary + '20'
  },
  helpNoteText: {
    flex: 1,
    fontSize: 11.5,
    color: colors.primaryDark,
    lineHeight: 16
  },
  btnLogout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    backgroundColor: '#fee2e2'
  },
  btnLogoutText: {
    color: '#dc2626',
    fontWeight: '700',
    fontSize: 13
  },
  sectionCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    ...shadows.sm
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#1e293b',
    marginBottom: 4
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 14
  },
  citizenChoiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    marginBottom: 10,
    gap: 12,
    backgroundColor: '#f8fafc'
  },
  citizenChoiceSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary + '08'
  },
  choiceAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#e2e8f0',
    alignItems: 'center',
    justifyContent: 'center'
  },
  choiceName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1e293b'
  },
  choiceLocation: {
    fontSize: 11.5,
    color: '#64748b',
    marginTop: 2
  },
  formCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    ...shadows.sm
  },
  formHeader: {
    alignItems: 'center',
    marginBottom: 20
  },
  formTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1e293b',
    marginTop: 8
  },
  formSubtitle: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 16
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
    marginTop: 10
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#1e293b'
  },
  cantonPickerRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4
  },
  cantonOptionBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc'
  },
  cantonOptionBtnActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary + '12'
  },
  cantonOptionText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#475569'
  },
  cantonOptionTextActive: {
    color: colors.primary,
    fontWeight: '800'
  },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 10,
    gap: 8,
    marginTop: 20,
    ...shadows.sm
  },
  btnPrimaryText: {
    color: '#ffffff',
    fontWeight: '800',
    fontSize: 14
  },
  quickAccountsBox: {
    marginTop: 22,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 14
  },
  quickAccountsTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748b',
    marginBottom: 8
  },
  quickBtn: {
    backgroundColor: '#f1f5f9',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    marginBottom: 6
  },
  quickBtnText: {
    fontSize: 11.5,
    color: '#334155',
    fontWeight: '600'
  },
  noUserBox: {
    alignItems: 'center',
    padding: 30,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 16
  },
  noUserTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1e293b',
    marginTop: 10
  },
  noUserSub: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 4
  },
  btnBiometricLogin: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#f5f3ff',
    borderWidth: 1.5,
    borderColor: '#c4b5fd',
    paddingVertical: 12,
    borderRadius: 10,
  },
  btnBiometricLoginText: {
    color: '#5b21b6',
    fontWeight: '800',
    fontSize: 14,
  },
  biometricCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#f5f3ff',
    borderWidth: 1,
    borderColor: '#ddd6fe',
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
  },
  biometricCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#4c1d95',
  },
  biometricCardSub: {
    fontSize: 11.5,
    color: '#6d28d9',
    marginTop: 2,
  },
  btnDisableBio: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#c4b5fd',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  btnDisableBioText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#5b21b6',
  },
})
