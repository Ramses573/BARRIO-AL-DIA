import React, { useState } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { Mail, KeyRound, Lock, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react'
import { forgotPassword, resetPassword } from '../services/authService'
import { useToast } from '../components/Toast'
import './Login.css'

export default function ResetPassword() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { addToast } = useToast()

  const initialEmail = searchParams.get('email') || ''
  const initialCode = searchParams.get('code') || ''

  const [step, setStep] = useState(initialCode ? 'reset' : 'request')
  const [email, setEmail] = useState(initialEmail)
  const [code, setCode] = useState(initialCode)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [done, setDone] = useState(false)

  const handleRequestCode = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    if (!email.trim()) {
      setErrorMsg('Ingresa tu correo electrónico o usuario.')
      return
    }
    setLoading(true)
    const res = await forgotPassword(email.trim())
    setLoading(false)
    if (res.success) {
      addToast('Revisa tu correo para obtener el código de recuperación.', 'info')
      setStep('reset')
    } else {
      setErrorMsg(res.message || 'No se pudo procesar la solicitud.')
    }
  }

  const handleResetSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    if (!email.trim() || !code.trim() || !newPassword.trim()) {
      setErrorMsg('Completa todos los campos.')
      return
    }
    const cleanPass = newPassword.trim()
    if (cleanPass.length < 8 || !/[A-Za-z]/.test(cleanPass) || !/[0-9]/.test(cleanPass)) {
      setErrorMsg('La contraseña debe tener al menos 8 caracteres, incluyendo una letra y un número.')
      return
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.')
      return
    }
    setLoading(true)
    const res = await resetPassword(email.trim(), code.trim(), newPassword.trim())
    setLoading(false)
    if (res.success) {
      setDone(true)
      addToast('Contraseña restablecida correctamente.', 'success')
    } else {
      setErrorMsg(res.message || 'El código es incorrecto o ha expirado.')
    }
  }

  return (
    <div className="login-page-wrapper">
      <div className="login-card-container">
        <div className="login-header">
          <div className="login-badge">
            <KeyRound size={14} className="inline-icon" /> Recuperar Contraseña
          </div>
          <h1>¿Olvidó su contraseña?</h1>
          <p>
            {step === 'request'
              ? 'Ingresa tu correo electrónico o usuario y te enviaremos un código de recuperación.'
              : 'Ingresa el código de 6 dígitos que enviamos a tu correo y define tu nueva contraseña.'}
          </p>
        </div>

        {errorMsg && (
          <div className="login-error-alert">
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        {done ? (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <CheckCircle2 size={48} className="text-green" style={{ margin: '0 auto 0.75rem' }} />
            <h3 style={{ margin: '0 0 0.5rem' }}>¡Contraseña restablecida!</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem', marginBottom: '1.25rem' }}>
              Ya puedes iniciar sesión con tu nueva contraseña.
            </p>
            <button
              type="button"
              className="btn-login-submit"
              onClick={() => navigate('/login', { replace: true })}
            >
              Ir a Iniciar Sesión <ArrowRight size={16} />
            </button>
          </div>
        ) : step === 'request' ? (
          <form onSubmit={handleRequestCode} className="login-form">
            <div className="login-input-group">
              <label htmlFor="reset-email">
                <Mail size={14} className="inline-icon text-blue" /> Correo Electrónico o Usuario
              </label>
              <input
                id="reset-email"
                type="text"
                value={email}
                placeholder="Ej. usuario@gmail.com o marco.solano"
                onChange={(e) => setEmail(e.target.value)}                required
              />
            </div>

            <button type="submit" className="btn-login-submit" disabled={loading}>
              {loading ? 'Enviando código...' : 'Enviar Código de Recuperación'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '0.75rem' }}>
              <Link to="/login" style={{ color: 'var(--primary-color)', fontSize: '0.88rem', fontWeight: 600 }}>
                Volver a Iniciar Sesión
              </Link>
            </div>
          </form>
        ) : (
          <form onSubmit={handleResetSubmit} className="login-form">
            <div className="login-input-group">
              <label htmlFor="reset-email-2">
                <Mail size={14} className="inline-icon text-blue" /> Correo Electrónico
              </label>
              <input
                id="reset-email-2"
                type="email"
                value={email}
                placeholder="Ej. usuario@gmail.com o marco.solano"
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="login-input-group">
              <label htmlFor="reset-code">
                <KeyRound size={14} className="inline-icon text-blue" /> Código de Recuperación (6 dígitos) *
              </label>
              <input
                id="reset-code"
                type="text"
                value={code}
                placeholder="Ej. 123456"
                onChange={(e) => setCode(e.target.value)}                maxLength={10}
                required
              />
            </div>

            <div className="login-input-group">
              <label htmlFor="reset-new-pass">
                <Lock size={14} className="inline-icon text-blue" /> Nueva Contraseña *
              </label>
              <input
                id="reset-new-pass"
                type="password"
                value={newPassword}
                placeholder="Mín. 8 caracteres, 1 letra y 1 número"
                onChange={(e) => setNewPassword(e.target.value)}                required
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
              <label htmlFor="reset-conf-pass">
                <Lock size={14} className="inline-icon text-blue" /> Confirmar Nueva Contraseña *
              </label>
              <input
                id="reset-conf-pass"
                type="password"
                value={confirmPassword}
                placeholder="Repite tu nueva contraseña"
                onChange={(e) => setConfirmPassword(e.target.value)}                required
              />
            </div>

            <button type="submit" className="btn-login-submit" disabled={loading}>
              {loading ? 'Restableciendo...' : 'Restablecer Contraseña'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '0.75rem' }}>
              <Link to="/login" style={{ color: 'var(--primary-color)', fontSize: '0.88rem', fontWeight: 600 }}>
                Volver a Iniciar Sesión
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
