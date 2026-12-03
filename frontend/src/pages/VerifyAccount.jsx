import React, { useState, useEffect, useCallback } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { Mail, KeyRound, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react'
import { verifyEmail } from '../services/authService'
import { useToast } from '../components/Toast'
import './Login.css'

export default function VerifyAccount() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { addToast } = useToast()

  const [email, setEmail] = useState(searchParams.get('email') || '')
  const [code, setCode] = useState(searchParams.get('code') || '')
  const [loading, setLoading] = useState(false)
  const [verified, setVerified] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const runVerify = useCallback(async (targetEmail, targetCode) => {
    if (!targetEmail || !targetCode) return
    setLoading(true)
    setErrorMsg('')
    const res = await verifyEmail(targetEmail.trim(), targetCode.trim())
    setLoading(false)
    if (res.success) {
      setVerified(true)
      addToast('¡Cuenta verificada! Ya puedes iniciar sesión con tu contraseña temporal.', 'success')
    } else {
      setErrorMsg(res.message || 'Código inválido o expirado.')
    }
  }, [addToast])

  useEffect(() => {
    const qEmail = searchParams.get('email')
    const qCode = searchParams.get('code')
    if (qEmail && qCode) {
      runVerify(qEmail, qCode)
    }
  }, [searchParams, runVerify])

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!email.trim() || !code.trim()) {
      setErrorMsg('Ingresa tu correo y el código de 6 dígitos.')
      return
    }
    runVerify(email, code)
  }

  return (
    <div className="login-page-wrapper">
      <div className="login-card-container">
        <div className="login-header">
          <div className="login-badge">
            <Mail size={14} className="inline-icon" /> Verificación de Cuenta
          </div>
          <h1>Verifica tu correo electrónico</h1>
          <p>
            Revisa tu bandeja de entrada (o spam) e ingresa el código de 6 dígitos que enviamos a tu correo junto con tu contraseña temporal.
          </p>
        </div>

        {errorMsg && (
          <div className="login-error-alert">
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        {verified ? (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <CheckCircle2 size={48} className="text-green" style={{ margin: '0 auto 0.75rem' }} />
            <h3 style={{ margin: '0 0 0.5rem' }}>¡Cuenta verificada!</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem', marginBottom: '1.25rem' }}>
              Ahora inicia sesión con tu correo/usuario y la <strong>contraseña temporal</strong> que recibiste en el correo. Al entrar se te pedirá cambiarla.
            </p>
            <button
              type="button"
              className="btn-login-submit"
              onClick={() => navigate('/login', { replace: true })}
            >
              Ir a Iniciar Sesión <ArrowRight size={16} />
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="login-form">
            <div className="login-input-group">
              <label htmlFor="verify-email">
                <Mail size={14} className="inline-icon text-blue" /> Correo Electrónico
              </label>
              <input
                id="verify-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tucorreo@gmail.com"
                required
              />
            </div>

            <div className="login-input-group">
              <label htmlFor="verify-code">
                <KeyRound size={14} className="inline-icon text-blue" /> Código de Verificación (6 dígitos)
              </label>
              <input
                id="verify-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ej. 482910"
                maxLength={10}
                required
              />
            </div>

            <button type="submit" className="btn-login-submit" disabled={loading}>
              {loading ? 'Verificando...' : 'Verificar Cuenta'}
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
