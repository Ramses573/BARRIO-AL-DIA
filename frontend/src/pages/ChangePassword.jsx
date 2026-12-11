import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, KeyRound, AlertCircle, ShieldCheck } from 'lucide-react'
import { changePassword, logout } from '../services/authService'
import { useToast } from '../components/Toast'
import './Login.css'

export default function ChangePassword() {
  const navigate = useNavigate()
  const { addToast } = useToast()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')

    if (!currentPassword || !newPassword || !confirmPassword) {
      setErrorMsg('Completa todos los campos.')
      return
    }
    const cleanPass = newPassword.trim()
    if (cleanPass.length < 8 || !/[A-Za-z]/.test(cleanPass) || !/[0-9]/.test(cleanPass)) {
      setErrorMsg('La nueva contraseña debe tener al menos 8 caracteres, incluyendo una letra y un número.')
      return
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Las contraseñas nuevas no coinciden.')
      return
    }

    setLoading(true)
    const res = await changePassword(currentPassword, newPassword.trim())
    setLoading(false)

    if (res.success) {
      try {
        sessionStorage.setItem('barrio_welcome_pending', '1')
      } catch {
        // ignore
      }
      addToast('¡Contraseña actualizada correctamente!', 'success')
      navigate('/', { replace: true })
    } else {
      setErrorMsg(res.message || 'No se pudo actualizar la contraseña.')
    }
  }

  return (
    <div className="login-page-wrapper">
      <div className="login-card-container">
        <div className="login-header">
          <div className="login-badge">
            <ShieldCheck size={14} className="inline-icon" /> Cambio de Contraseña Obligatorio
          </div>
          <h1>Crea tu nueva contraseña</h1>
          <p>
            Ingresaste con una contraseña temporal. Por seguridad, debes definir tu contraseña personal antes de continuar.
          </p>
        </div>

        {errorMsg && (
          <div className="login-error-alert">
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="login-input-group">
            <label htmlFor="curr-pass">
              <KeyRound size={14} className="inline-icon text-blue" /> Contraseña Temporal Actual *
            </label>
            <input
              id="curr-pass"
              type="password"
              value={currentPassword}
              placeholder="Ingresa la contraseña temporal recibida"
              onChange={(e) => setCurrentPassword(e.target.value)}              required
            />
          </div>

          <div className="login-input-group">
            <label htmlFor="new-pass">
              <Lock size={14} className="inline-icon text-blue" /> Nueva Contraseña *
            </label>
            <input
              id="new-pass"
              type="password"
              value={newPassword}
              placeholder="Mín. 8 caracteres, 1 letra y 1 número"
              onChange={(e) => setNewPassword(e.target.value)}              required
            />
            <span
              className={`field-validation-hint ${
                !newPassword
                  ? ''
                  : (newPassword.trim().length >= 8 && /[A-Za-z]/.test(newPassword) && /[0-9]/.test(newPassword)
                    ? 'is-valid'
                    : 'is-warn')
              }`}
            >
              {newPassword && newPassword.trim().length >= 8 && /[A-Za-z]/.test(newPassword) && /[0-9]/.test(newPassword)
                ? '✓ Cumple con los requisitos de seguridad'
                : 'Requisitos: mínimo 8 caracteres, al menos 1 letra y 1 número'}
            </span>
          </div>

          <div className="login-input-group">
            <label htmlFor="conf-pass">
              <Lock size={14} className="inline-icon text-blue" /> Confirmar Nueva Contraseña *
            </label>
            <input
              id="conf-pass"
              type="password"
              value={confirmPassword}
              placeholder="Repite tu nueva contraseña"
              onChange={(e) => setConfirmPassword(e.target.value)}              required
            />
          </div>

          <button type="submit" className="btn-login-submit" disabled={loading}>
            {loading ? 'Guardando...' : 'Guardar Nueva Contraseña y Entrar'}
          </button>

          <button
            type="button"
            className="btn-demo-account"
            style={{ marginTop: '0.75rem', width: '100%', justifyContent: 'center' }}
            onClick={() => {
              logout()
              navigate('/login', { replace: true })
            }}
          >
            Cancelar y cerrar sesión
          </button>
        </form>
      </div>
    </div>
  )
}
