import { describe, expect, it } from 'vitest'
import { appRoutes, navItemsFor } from './routeRegistry.js'

// Guards the auto-discovery: every folder in src/pages must be found by the shell.
describe('pages registered by the shell', () => {
  it('finds the verification routes with the right roles', () => {
    const paths = appRoutes.map((r) => r.path)
    expect(paths).toEqual(expect.arrayContaining(['/verify', '/verify/:batchId', '/batches/:batchId/documents']))
    expect(navItemsFor(appRoutes, 'pharmacy').map((i) => i.label)).toContain('Verify a batch')
    expect(navItemsFor(appRoutes, 'sensor')).toEqual([]) // the sensor role has no UI pages
  })
})
