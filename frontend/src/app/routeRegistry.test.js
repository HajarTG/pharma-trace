import { describe, expect, it, vi } from 'vitest'
import { canAccess, collectRoutes, navItemsFor } from './routeRegistry.js'
import { jwtExpiry } from './auth/AuthContext.jsx'

describe('route registry', () => {
  const mods = {
    '../pages/a/routes.jsx': {
      routes: [
        { path: '/batches', element: 'x', roles: ['manufacturer', 'regulator'], nav: { label: 'Batches', order: 10 } },
        { path: '/batches/:id', element: 'x' },
      ],
    },
    '../pages/b/routes.jsx': { routes: [{ path: '/alerts', element: 'x', nav: { label: 'Alerts', order: 20 } }] },
    '../pages/c/routes.jsx': { nothing: true },
  }

  it('collects routes from all feature folders and ignores broken ones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(collectRoutes(mods).map((r) => r.path)).toEqual(['/batches', '/batches/:id', '/alerts'])
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('filters by role', () => {
    const routes = collectRoutes(mods)
    expect(canAccess(routes[0], 'pharmacy')).toBe(false)
    expect(canAccess(routes[0], 'regulator')).toBe(true)
    expect(canAccess(routes[1], 'pharmacy')).toBe(true) // no roles = any signed-in user
  })

  it('builds the sidebar for a role, sorted, only routes with nav', () => {
    const routes = collectRoutes(mods)
    expect(navItemsFor(routes, 'pharmacy').map((i) => i.label)).toEqual(['Alerts'])
    expect(navItemsFor(routes, 'manufacturer').map((i) => i.label)).toEqual(['Batches', 'Alerts'])
  })
})

describe('jwtExpiry', () => {
  it('reads exp from a JWT and returns null for other tokens', () => {
    const payload = btoa(JSON.stringify({ exp: 2000000000 })).replace(/=/g, '')
    expect(jwtExpiry(`h.${payload}.s`)).toBe(2000000000 * 1000)
    expect(jwtExpiry('not-a-jwt')).toBeNull()
  })
})
