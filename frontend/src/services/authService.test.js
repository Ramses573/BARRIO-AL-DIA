import { login, getCurrentOfficial, logout, isAuthenticated } from './authService'

const mockStorage = {}
global.window = {
  localStorage: {
    getItem: (key) => mockStorage[key] || null,
    setItem: (key, val) => { mockStorage[key] = String(val) },
    removeItem: (key) => { delete mockStorage[key] },
    clear: () => { Object.keys(mockStorage).forEach(k => delete mockStorage[k]) }
  }
}

describe('authService', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    global.window.localStorage.clear()
  })

  afterAll(() => {
    global.fetch = originalFetch
  })

  test('returns null when no official is logged in', () => {
    const official = getCurrentOfficial()
    expect(official).toBeNull()
  })

  test('successfully logs in via API and stores JWT session', async () => {
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        token: 'jwt_real_test_token',
        official: { username: 'usuario.test', fullName: 'Usuario Prueba', entity: 'Municipalidad de Cartago' }
      })
    })

    const result = await login('usuario.test', 'ClaveSegura#2026!')
    expect(result.success).toBe(true)
    expect(result.official.fullName).toBe('Usuario Prueba')
    expect(isAuthenticated()).toBe(true)
  })

  test('fails login when API rejects credentials', async () => {
    global.fetch = async () => ({
      ok: false,
      json: async () => ({ message: 'Credenciales inválidas.' })
    })

    const result = await login('usuario_desconocido', 'clave_invalida')
    expect(result.success).toBe(false)
    expect(isAuthenticated()).toBe(false)
  })

  test('logs out correctly', async () => {
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        token: 'jwt_real_test_token',
        official: { username: 'usuario.test', fullName: 'Usuario Prueba' }
      })
    })

    await login('usuario.test', 'ClaveSegura#2026!')
    expect(isAuthenticated()).toBe(true)
    logout()
    expect(isAuthenticated()).toBe(false)
  })
})
