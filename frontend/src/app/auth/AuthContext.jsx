import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, session, setUnauthorizedHandler } from '../api/client.js'

const AuthContext = createContext(null)

// Reads the "exp" claim of a JWT. Returns null when the token is not a readable JWT (for example the mock token).
export function jwtExpiry(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const { exp } = JSON.parse(atob(part))
    return typeof exp === 'number' ? exp * 1000 : null
  } catch {
    return null
  }
}

function loadInitialUser() {
  const token = session.getToken()
  const user = session.getUser()
  if (!token || !user) return null
  const exp = jwtExpiry(token)
  if (exp && exp < Date.now()) {
    session.clear()
    return null
  }
  return user
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(loadInitialUser)
  const [notice, setNotice] = useState('')

  const logout = useCallback((message = '') => {
    session.clear()
    setUser(null)
    setNotice(message)
  }, [])

  const login = useCallback(async (username, password) => {
    const res = await api.post('/auth/login', { username, password }, { public: true, mockExample: username })
    session.save(res.token, res.user)
    setNotice('')
    setUser(res.user)
    return res.user
  }, [])

  // A 401 from any call means the token is missing, invalid or expired.
  useEffect(() => {
    setUnauthorizedHandler(() => logout('Your session has expired. Sign in again.'))
  }, [logout])

  const value = useMemo(() => ({ user, role: user?.role ?? null, login, logout, notice }), [user, login, logout, notice])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
