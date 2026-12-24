import { useAuth } from './AuthContext.jsx'
import { canAccess } from '../routeRegistry.js'
import { ROLE_LABELS } from '../roles.js'

export default function RequireRole({ route, children }) {
  const { role } = useAuth()
  if (canAccess(route, role)) return children
  const needed = (route.roles || []).map((r) => ROLE_LABELS[r] || r).join(', ')
  return (
    <div className="page narrow">
      <h1>You can’t open this page</h1>
      <p className="muted">
        This page is for: {needed}. You are signed in as {ROLE_LABELS[role] || role}.
      </p>
    </div>
  )
}
