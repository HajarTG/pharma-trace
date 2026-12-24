import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAsync } from '../hooks.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { ROLE_LABELS } from '../roles.js'
import { appRoutes, navItemsFor } from '../routeRegistry.js'

function Status({ name, value }) {
  const ok = value === 'ok'
  return (
    <li className={ok ? 'status ok' : 'status bad'}>
      <span className="dot" aria-hidden="true" />
      {name}: {value ?? 'unknown'}
    </li>
  )
}

export default function HomePage() {
  const { user, role } = useAuth()
  const items = navItemsFor(appRoutes, role)
  const health = useAsync(() => api.get('/health', { public: true }), [])

  return (
    <div className="page">
      <h1>Hello, {user.username}</h1>
      <p className="muted">You are signed in as {ROLE_LABELS[role] || role}.</p>

      <section>
        <h2>Your pages</h2>
        {items.length === 0 ? (
          <p className="muted">No pages are available for your role yet.</p>
        ) : (
          <ul className="link-list">
            {items.map((i) => (
              <li key={i.path}>
                <Link to={i.path}>{i.label}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>System status</h2>
        {health.loading && <p className="muted">Checking…</p>}
        {health.error && <p className="error">API unreachable: {health.error.message}</p>}
        {health.data && (
          <ul className="status-list">
            <Status name="API" value={health.data.api} />
            <Status name="Fabric network" value={health.data.fabric} />
            <Status name="IPFS" value={health.data.ipfs} />
          </ul>
        )}
      </section>
    </div>
  )
}
