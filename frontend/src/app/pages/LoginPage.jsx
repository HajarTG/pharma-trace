import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { IS_MOCK } from '../api/client.js'

const DEV_USERS = ['manufacturer1', 'distributor1', 'pharmacy1', 'regulator1', 'sensor1']

export default function LoginPage() {
  const { user, login, notice } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={location.state?.from || '/'} replace />

  async function onSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(username.trim(), password)
      navigate(location.state?.from || '/', { replace: true })
    } catch (err) {
      setError(err.status === 401 ? 'Wrong username or password.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <div className="login-panel">
        <h1>PharmaTrace</h1>
        <p className="muted">Sign in to track batches, check the cold chain and verify authenticity.</p>

        {notice && <p className="notice" role="status">{notice}</p>}

        <form onSubmit={onSubmit}>
          <label htmlFor="username">Username</label>
          <input id="username" name="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required={!IS_MOCK} />
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        {IS_MOCK && (
          <p className="hint">
            Mock server: any password works. The username picks the role. Try {DEV_USERS.join(', ')}.
          </p>
        )}
      </div>
    </div>
  )
}
