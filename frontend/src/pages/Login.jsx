import React, { useState, useEffect } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import {
  Building2,
  Lock,
  User,
  KeyRound,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  Sparkles,
  UserPlus,
  Mail,
  Briefcase,
  PlusCircle,
  Search
} from 'lucide-react'
import { login, register, isAuthenticated } from '../services/authService'
import { MUNICIPAL_ROLE_GROUPS } from '../constants/municipalRoles'
import { useToast } from '../components/Toast'
import './Login.css'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { addToast } = useToast()

  const [activeTab, setActiveTab] = useState('login') // 'login' | 'register'

  // Login form state
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  // Register form state
  const [regFullName, setRegFullName] = useState('')
  const [regUsername, setRegUsername] = useState('')
  const [regRole, setRegRole] = useState('Administrador Municipal')
  const [regEntity, setRegEntity] = useState('Municipalidad de Cartago')
  const [regEmail, setRegEmail] = useState('')

  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Si ya está autenticado, redirigir automáticamente
  useEffect(() => {
    if (isAuthenticated()) {
      const destination = location.state?.from?.pathname || '/'
      navigate(destination, { replace: true })
    }
  }, [navigate, location])

  const handleLoginSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setLoading(true)

    try {
      const result = await login(username, password)
      setLoading(false)

      if (result.success) {
        if (result.official?.mustChangePassword) {
          navigate('/change-password', { replace: true })
        } else {
          try {
            sessionStorage.setItem('barrio_welcome_pending', '1')
          } catch {
            // ignore
          }
          const destination = location.state?.from?.pathname || '/'
          navigate(destination, { replace: true })
        }
      } else if (result.requiresVerification) {
        addToast('Debes verificar tu correo antes de iniciar sesión.', 'warning')
        navigate(`/verify?email=${encodeURIComponent(result.email || username.trim())}`)
      } else {
        setErrorMsg(result.message || 'Credenciales institucionales incorrectas.')
        addToast('No se pudo iniciar sesión. Verifica tus credenciales.', 'error')
      }
    } catch {
      setLoading(false)
      setErrorMsg('Error al conectar con el servidor de autenticación.')
    }
  }

  const handleRegisterSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')

    if (!regUsername || !regFullName || !regEmail) {
      setErrorMsg('Por favor completa todos los campos obligatorios, incluido el correo.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(regEmail.trim())) {
      setErrorMsg('Ingresa un correo electrónico con dominio válido (ej. usuario@gmail.com).')
      return
    }

    setLoading(true)

    try {
      const result = await register({
        username: regUsername.trim(),
        fullName: regFullName.trim(),
        role: regRole.trim(),
        entity: regEntity,
        email: regEmail.trim()
      })
      setLoading(false)

      if (result.success) {
        addToast('Cuenta creada. Revisa tu correo para verificarla y obtener tu contraseña temporal.', 'success')
        navigate(`/verify?email=${encodeURIComponent(result.email || regEmail.trim())}`)
      } else {
        setErrorMsg(result.message || 'No se pudo registrar la cuenta.')
        addToast('Error al registrar cuenta.', 'error')
      }
    } catch {
      setLoading(false)
      setErrorMsg('Error al conectar con el servidor.')
    }
  }

  return (
    <div className="login-page-wrapper">
      <div className="login-card-container">
        {/* Cabecera del Portal Institucional */}
        <div className="login-header">
          <img
            src="/logo.jpg"
            alt="BarrioAlDía"
            style={{ width: 92, height: 92, borderRadius: 18, objectFit: 'cover', margin: '0 auto 10px', display: 'block' }}
          />
          <div className="login-badge">
            <ShieldCheck size={13} className="inline-icon" /> SISTEMA PROTEGIDO CON ACCESO EXCLUSIVO
          </div>
          <h2>Barrio al Día</h2>
          <p className="login-subtitle">
            Para acceder a las funciones del aplicativo debe iniciar sesión con una cuenta de administrador municipal.
          </p>
        </div>

        {/* Selector de Pestañas: Ingreso vs Registro */}
        <div className="login-tabs">
          <button
            type="button"
            className={`login-tab-btn ${activeTab === 'login' ? 'active' : ''}`}
            onClick={() => { setActiveTab('login'); setErrorMsg('') }}
          >
            <KeyRound size={15} /> Iniciar Sesión
          </button>
          <button
            type="button"
            className={`login-tab-btn ${activeTab === 'register' ? 'active' : ''}`}
            onClick={() => { setActiveTab('register'); setErrorMsg('') }}
          >
            <UserPlus size={15} /> Crear Administrador
          </button>
        </div>

        {errorMsg && (
          <div className="login-error-banner">
            <AlertCircle size={16} className="inline-icon" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Modo Login */}
        {activeTab === 'login' && (
          <>
            <form onSubmit={handleLoginSubmit} className="login-form">
              <div className="login-input-group">
                <label htmlFor="username">
                  <User size={14} className="inline-icon text-blue" /> Usuario o Correo Municipal *
                </label>
                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej. marco.solano o usuario@gmail.com"
                  required
                  autoFocus
                />
              </div>

              <div className="login-input-group">
                <label htmlFor="password">
                  <Lock size={14} className="inline-icon text-blue" /> Contraseña de Seguridad *
                </label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Ingresa tu contraseña"
                  required
                />
              </div>

              <button type="submit" className="btn-login-submit" disabled={loading}>
                {loading ? (
                  'Verificando credenciales...'
                ) : (
                  <>
                    <KeyRound size={16} className="inline-icon" /> Ingresar al Sistema <ArrowRight size={15} />
                  </>
                )}
              </button>

              <div style={{ textAlign: 'center', marginTop: '0.5rem' }}>
                <Link
                  to="/reset-password"
                  style={{ color: 'var(--primary-color)', fontSize: '0.88rem', fontWeight: 600, textDecoration: 'none' }}
                >
                  ¿Olvidó su contraseña?
                </Link>
              </div>
            </form>
          </>
        )}

        {/* Modo Registro de Administrador */}
        {activeTab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="login-form">
            <div className="login-input-group">
              <label htmlFor="reg-fullname">
                <User size={14} className="inline-icon text-blue" /> Nombre y Apellidos Completos *
              </label>
              <input
                id="reg-fullname"
                type="text"
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
                placeholder="Ej. María Fernanda Rojas"
                required
                autoFocus
              />
            </div>

            <div className="login-form-row">
              <div className="login-input-group">
                <label htmlFor="reg-username">
                  <User size={14} className="inline-icon text-blue" /> Usuario *
                </label>
                <input
                  id="reg-username"
                  type="text"
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="Ej. maria.rojas"
                  required
                />
              </div>

              <div className="login-input-group">
                <label htmlFor="reg-entity">
                  <Building2 size={14} className="inline-icon text-blue" /> Cantón / Entidad *
                </label>
                <select
                  id="reg-entity"
                  value={regEntity}
                  onChange={(e) => setRegEntity(e.target.value)}
                  className="login-select"
                  required
                >
                  <option value="Municipalidad de Cartago">Municipalidad de Cartago</option>
                  <option value="Municipalidad de Turrialba">Municipalidad de Turrialba</option>
                  <option value="Municipalidad de Tarrazú">Municipalidad de Tarrazú</option>
                </select>
              </div>
            </div>

            <div className="login-input-group">
              <label htmlFor="reg-role">
                <Briefcase size={14} className="inline-icon text-blue" /> Cargo o Rol *
              </label>
              <select
                id="reg-role"
                value={regRole}
                onChange={(e) => setRegRole(e.target.value)}
                className="login-select"
                required
              >
                {MUNICIPAL_ROLE_GROUPS.map((grp) => (
                  <optgroup key={grp.group} label={grp.group}>
                    {grp.roles.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="login-input-group">
              <label htmlFor="reg-email">
                <Mail size={14} className="inline-icon text-blue" /> Correo Electrónico *
              </label>
              <input
                id="reg-email"
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="Ej. usuario@gmail.com o nombre@outlook.com"
                required
              />
              <span className="field-validation-hint">
                Usa un correo real (Gmail, Outlook, iCloud, CUC, etc.) para recibir tu código.
              </span>
            </div>

            <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', background: 'var(--bg-page)', padding: '0.65rem 0.85rem', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              Recibirás un enlace/código de verificación y una <strong>contraseña temporal</strong> en tu correo. Al iniciar sesión deberás cambiarla.
            </div>

            <button type="submit" className="btn-login-submit" disabled={loading}>
              {loading ? (
                'Creando cuenta...'
              ) : (
                <>
                  <UserPlus size={16} className="inline-icon" /> Crear Cuenta y Enviar Código <ArrowRight size={15} />
                </>
              )}
            </button>
          </form>
        )}

        {/* Acceso Comunitario Público para Ciudadanos */}
        <div className="login-citizen-card">
          <div className="citizen-card-content">
            <span className="citizen-badge">CANAL CIUDADANO ABIERTO</span>
            <strong>¿Sos vecino de la comunidad?</strong>
            <p>
              Reportá huecos en la calle, postes sin luz, fugas de agua o emergencias de inmediato sin crear una cuenta.
            </p>
          </div>
          <div className="citizen-card-actions">
            <Link to="/report" className="btn-citizen-direct-report">
              <PlusCircle size={15} /> Reportar Incidente Comunitario
            </Link>
            <Link to="/track" className="btn-citizen-direct-track">
              <Search size={15} /> Consultar Estado de Ticket
            </Link>
          </div>
        </div>

        {/* Pie informativo */}
        <div className="login-footer">
          <span className="login-security-tag">
            <Lock size={11} className="inline-icon" /> Token JWT cifrado conforme al estándar de seguridad CUC TI-155.
          </span>
        </div>
      </div>
    </div>
  )
}
