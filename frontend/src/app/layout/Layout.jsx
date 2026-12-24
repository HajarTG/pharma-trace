import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import { ROLE_LABELS } from '../roles.js'
import { appRoutes, navItemsFor } from '../routeRegistry.js'

export default function Layout() {
  const { user, role, logout } = useAuth()
  const items = navItemsFor(appRoutes, role)

  return (
    <div className="shell">
      <aside className="sidebar no-print">
        <NavLink to="/" className="brand" aria-label="PharmaTrace home">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="#7FD1B9" />
            <path d="M9 17l5 5 9-12" fill="none" stroke="#14202B" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>PharmaTrace</span>
        </NavLink>

        <nav aria-label="Main">
          <NavLink to="/" end>
            Home
          </NavLink>
          {items.map((item) => (
            <NavLink key={item.path} to={item.path}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="who">
          <div>
            <strong>{user.username}</strong>
            <span className="muted-on-dark">
              {ROLE_LABELS[role] || role}
              {user.org ? `, ${user.org}` : ''}
            </span>
          </div>
          <button type="button" className="btn-ghost-dark" onClick={() => logout()}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
