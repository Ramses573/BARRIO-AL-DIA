import React, { useState, useRef } from 'react'
import {
  User,
  Building2,
  Briefcase,
  Mail,
  Lock,
  BadgeCheck,
  Save,
  X,
  ShieldCheck,
  KeyRound,
  Camera,
  Phone,
  MapPin,
  Clock,
  FileText
} from 'lucide-react'
import { updateOfficialProfile, uploadAvatar, resolveAvatarUrl, verifyEmail } from '../services/authService'
import { compressImageFile } from '../utils/imageUtils'
import { useToast } from './Toast'
import { MUNICIPAL_ROLE_GROUPS, ALL_MUNICIPAL_ROLES } from '../constants/municipalRoles'
import './ProfileModal.css'

export default function ProfileModal({ official, isOpen, onClose, onProfileUpdated }) {
  const { addToast } = useToast()
  const fileInputRef = useRef(null)
  const isOfficial = official?.userType === 'Official'

  const [fullName, setFullName] = useState(official?.fullName || '')
  const [role, setRole] = useState(official?.role || '')
  const [entity, setEntity] = useState(official?.entity || 'Municipalidad de Cartago')
  const [email, setEmail] = useState(official?.email || '')
  const [badgeNumber, setBadgeNumber] = useState(official?.badgeNumber || '')
  const [phoneNumber, setPhoneNumber] = useState(official?.phoneNumber || '')
  const [canton, setCanton] = useState(official?.canton || 'Cartago')
  const [district, setDistrict] = useState(official?.district || '')
  const [workSchedule, setWorkSchedule] = useState(official?.workSchedule || '')
  const [bio, setBio] = useState(official?.bio || '')
  const [avatarUrl, setAvatarUrl] = useState(official?.avatarUrl || '')
  const [avatarPreview, setAvatarPreview] = useState(resolveAvatarUrl(official?.avatarUrl || ''))
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('')
  const [verifyCode, setVerifyCode] = useState('')
  const [verifyingCode, setVerifyingCode] = useState(false)

  if (!isOpen) return null

  const handleAvatarChange = async (e) => {
    const rawFile = e.target.files?.[0]
    if (!rawFile) return

    setUploadingPhoto(true)
    const { file, previewUrl } = await compressImageFile(rawFile, { maxDimension: 512, quality: 0.82 })
    setAvatarPreview(previewUrl)

    const uploaded = await uploadAvatar(file)
    setUploadingPhoto(false)

    if (uploaded?.avatarUrl) {
      setAvatarUrl(uploaded.avatarUrl)
      addToast('Foto de perfil subida correctamente.', 'success')
    } else {
      // Fallback DataURL para modo offline
      const reader = new FileReader()
      reader.onloadend = () => {
        setAvatarUrl(reader.result)
      }
      reader.readAsDataURL(file)
      addToast('Foto cargada localmente.', 'info')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (newPassword.trim()) {
      const cleanPass = newPassword.trim()
      if (cleanPass.length < 8 || !/[A-Za-z]/.test(cleanPass) || !/[0-9]/.test(cleanPass)) {
        addToast('La nueva contraseña debe tener al menos 8 caracteres, una letra y un número.', 'warning')
        return
      }
    }
    setLoading(true)

    try {
      const payload = {
        id: official?.id,
        username: official?.username,
        fullName: fullName.trim(),
        role: role.trim(),
        entity,
        email: email.trim(),
        badgeNumber: badgeNumber.trim(),
        phoneNumber: phoneNumber.trim(),
        canton,
        district: district.trim(),
        workSchedule: workSchedule.trim(),
        bio: bio.trim(),
        avatarUrl: avatarUrl || official?.avatarUrl || '',
        userType: official?.userType || 'Official'
      }

      if (newPassword.trim()) {
        payload.password = newPassword.trim()
      }

      const res = await updateOfficialProfile(payload)
      setLoading(false)

      if (res.success) {
        if (onProfileUpdated) {
          onProfileUpdated(res.official)
        }
        if (res.official?.requiresEmailVerification) {
          setPendingVerifyEmail(res.official.email)
          setVerifyCode('')
          addToast(
            res.official.emailVerificationSent
              ? `Te enviamos un código de 6 dígitos a ${res.official.email}. Verifícalo para confirmar el cambio.`
              : `Correo actualizado a ${res.official.email}. Ingresa el código de verificación.`,
            'info'
          )
        } else {
          addToast('¡Perfil y credenciales actualizadas correctamente!', 'success')
          onClose()
        }
      } else {
        addToast(res.message || 'Error al actualizar el perfil.', 'error')
      }
    } catch {
      setLoading(false)
      addToast('Error al conectar con el servicio.', 'error')
    }
  }

  const handleVerifyNewEmail = async (e) => {
    e.preventDefault()
    if (!verifyCode.trim()) {
      addToast('Ingresa el código de 6 dígitos enviado a tu correo.', 'warning')
      return
    }
    setVerifyingCode(true)
    const res = await verifyEmail(pendingVerifyEmail, verifyCode.trim())
    setVerifyingCode(false)
    if (res.success) {
      addToast('¡Nuevo correo verificado correctamente!', 'success')
      if (onProfileUpdated) {
        onProfileUpdated({ ...official, email: pendingVerifyEmail, emailVerified: true })
      }
      setPendingVerifyEmail('')
      onClose()
    } else {
      addToast(res.message || 'Código inválido o expirado.', 'error')
    }
  }

  return (
    <div className="profile-modal-backdrop" onClick={onClose}>
      <div className="profile-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="profile-modal-header">
          <div className="profile-header-title">
            <div className="profile-header-icon-box">
              <ShieldCheck size={22} className="text-blue" />
            </div>
            <div>
              <h3>
                {pendingVerifyEmail
                  ? 'Verificar Nuevo Correo'
                  : (isOfficial ? 'Personalizar Perfil de Administrador' : 'Mi Perfil Ciudadano')}
              </h3>
              <p className="profile-header-subtitle">
                {pendingVerifyEmail
                  ? `Confirmación requerida para ${pendingVerifyEmail}`
                  : `Gestión de identidad y credenciales para @${official?.username}`}
              </p>
            </div>
          </div>
          <button type="button" className="btn-close-modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {pendingVerifyEmail ? (
          <form onSubmit={handleVerifyNewEmail} className="profile-modal-form">
            <div className="profile-input-group">
              <label htmlFor="prof-verify-code">
                <Mail size={14} className="inline-icon text-blue" /> Código de 6 dígitos enviado a {pendingVerifyEmail}
              </label>
              <input
                id="prof-verify-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Ej. 482910"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                autoFocus
              />
            </div>
            <div className="profile-modal-actions">
              <button
                type="button"
                className="btn-profile-cancel"
                onClick={() => { setPendingVerifyEmail(''); onClose() }}
                disabled={verifyingCode}
              >
                Verificar después
              </button>
              <button type="submit" className="btn-profile-save" disabled={verifyingCode}>
                {verifyingCode ? 'Verificando...' : (
                  <>
                    <ShieldCheck size={15} /> Verificar Correo
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
        <form onSubmit={handleSubmit} className="profile-modal-form">
          {/* Foto de Perfil y Resumen */}
          <div className="profile-avatar-upload-row">
            <div
              className="profile-avatar-circle"
              onClick={() => fileInputRef.current?.click()}
              title="Cambiar foto de perfil"
            >
              {avatarPreview ? (
                <img src={avatarPreview} alt="Foto de perfil" className="profile-avatar-img" />
              ) : (
                <User size={28} className="text-blue" />
              )}
              <span className="profile-avatar-cam-badge">
                <Camera size={12} />
              </span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden-file-input"
              onChange={handleAvatarChange}
            />
            <div className="profile-avatar-meta">
              <strong>{fullName || official?.username}</strong>
              <span>{uploadingPhoto ? 'Subiendo foto...' : 'Clic en el círculo para cambiar foto de perfil'}</span>
              {isOfficial && (
                <div className="profile-badge-summary">
                  <BadgeCheck size={14} className="text-blue" />
                  <span>Placa: <strong>{badgeNumber || 'MC-4921'}</strong></span>
                </div>
              )}
            </div>
          </div>

          <div className="profile-input-group">
            <label htmlFor="prof-fullname">
              <User size={14} className="inline-icon text-blue" /> Nombre y Apellidos
            </label>
            <input
              id="prof-fullname"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          {isOfficial && (
          <div className="profile-form-row">
            <div className="profile-input-group">
              <label htmlFor="prof-entity">
                <Building2 size={14} className="inline-icon text-blue" /> Cantón / Entidad
              </label>
              <select
                id="prof-entity"
                value={entity}
                onChange={(e) => setEntity(e.target.value)}
                className="profile-select"
              >
                <option value="Municipalidad de Cartago">Municipalidad de Cartago</option>
                <option value="Municipalidad de Turrialba">Municipalidad de Turrialba</option>
                <option value="Municipalidad de Tarrazú">Municipalidad de Tarrazú</option>
                <option value="Fuerza Pública de Cartago">Fuerza Pública de Cartago</option>
              </select>
            </div>

            <div className="profile-input-group">
              <label htmlFor="prof-role">
                <Briefcase size={14} className="inline-icon text-blue" /> Cargo Institucional
              </label>
              <select
                id="prof-role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="profile-select"
                required
              >
                {role && !ALL_MUNICIPAL_ROLES.includes(role) && (
                  <option value={role}>{role}</option>
                )}
                {MUNICIPAL_ROLE_GROUPS.map((grp) => (
                  <optgroup key={grp.group} label={grp.group}>
                    {grp.roles.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
          )}

          <div className="profile-form-row">
            <div className="profile-input-group">
              <label htmlFor="prof-email">
                <Mail size={14} className="inline-icon text-blue" /> {isOfficial ? 'Correo Institucional' : 'Correo Electrónico'}
              </label>
              <input
                id="prof-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            {isOfficial && (
            <div className="profile-input-group">
              <label htmlFor="prof-badge">
                <BadgeCheck size={14} className="inline-icon text-blue" /> Placa / Folio
              </label>
              <input
                id="prof-badge"
                type="text"
                value={badgeNumber}
                onChange={(e) => setBadgeNumber(e.target.value)}
              />
            </div>
            )}
          </div>

          <div className="profile-form-row">
            <div className="profile-input-group">
              <label htmlFor="prof-phone">
                <Phone size={14} className="inline-icon text-blue" /> Teléfono / WhatsApp
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
            </div>

            <div className="profile-input-group">
              <label htmlFor="prof-schedule">
                <Clock size={14} className="inline-icon text-blue" /> Turno / Horario
              </label>
              <input
                id="prof-schedule"
                type="text"
                value={workSchedule}
                onChange={(e) => setWorkSchedule(e.target.value)}
              />
            </div>
          </div>

          <div className="profile-form-row">
            <div className="profile-input-group">
              <label htmlFor="prof-canton">
                <MapPin size={14} className="inline-icon text-blue" /> Cantón Asignado
              </label>
              <select
                id="prof-canton"
                value={canton}
                onChange={(e) => setCanton(e.target.value)}
                className="profile-select"
              >
                <option value="Cartago">Cartago</option>
                <option value="Turrialba">Turrialba</option>
                <option value="Tarrazú">Tarrazú</option>
              </select>
            </div>

            <div className="profile-input-group">
              <label htmlFor="prof-district">
                <MapPin size={14} className="inline-icon text-blue" /> Distrito / Sector
              </label>
              <input
                id="prof-district"
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
              />
            </div>
          </div>

          <div className="profile-input-group">
            <label htmlFor="prof-bio">
              <FileText size={14} className="inline-icon text-blue" /> Biografía / Especialidad Operativa
            </label>
            <input
              id="prof-bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>

          <div className="profile-password-section">
            <div className="profile-password-header">
              <KeyRound size={14} className="text-amber" />
              <span>Actualizar Contraseña de Seguridad (opcional)</span>
            </div>
            <div className="profile-input-group">
              <label htmlFor="prof-newpwd">
                <Lock size={14} className="inline-icon text-blue" /> Nueva Contraseña
              </label>
              <input
                id="prof-newpwd"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Dejar vacío para no cambiar"
              />
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem', display: 'block' }}>
                {newPassword.trim()
                  ? (newPassword.trim().length >= 8 && /[A-Za-z]/.test(newPassword) && /[0-9]/.test(newPassword)
                    ? '✓ Cumple: mínimo 8 caracteres, letra y número'
                    : 'Debe tener mínimo 8 caracteres, al menos 1 letra y 1 número')
                  : 'Si la cambias: mínimo 8 caracteres, al menos 1 letra y 1 número'}
              </span>
            </div>
          </div>

          <div className="profile-modal-actions">
            <button type="button" className="btn-profile-cancel" onClick={onClose} disabled={loading}>
              Cancelar
            </button>
            <button type="submit" className="btn-profile-save" disabled={loading}>
              {loading ? 'Guardando cambios...' : (
                <>
                  <Save size={15} /> Guardar Credenciales
                </>
              )}
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  )
}
