// Each feature folder registers its pages by exporting `routes` from src/pages/<folder>/routes.jsx.
// The shell finds those files automatically, so nobody edits a shared router file.
//
//   export const routes = [
//     { path: '/batches', element: <BatchListPage />, roles: ['manufacturer', 'regulator'],
//       nav: { label: 'Batches', order: 10 } },          // nav is optional: no nav = no sidebar link
//     { path: '/batches/:batchId', element: <BatchDetailPage /> },   // roles omitted = any signed-in user
//   ]

const modules = import.meta.glob('../pages/*/routes.jsx', { eager: true })

export function collectRoutes(mods = modules) {
  const all = []
  for (const [file, mod] of Object.entries(mods)) {
    if (!Array.isArray(mod.routes)) {
      console.warn(`[routes] ${file} does not export a "routes" array`)
      continue
    }
    for (const r of mod.routes) {
      if (!r?.path || !r?.element) {
        console.warn(`[routes] ${file}: a route needs "path" and "element"`, r)
        continue
      }
      all.push(r)
    }
  }
  return all
}

export function canAccess(route, role) {
  return !route.roles || route.roles.length === 0 || route.roles.includes(role)
}

export function navItemsFor(routes, role) {
  return routes
    .filter((r) => r.nav && canAccess(r, role))
    .map((r) => ({ path: r.path, label: r.nav.label, order: r.nav.order ?? 100 }))
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
}

export const appRoutes = collectRoutes()
