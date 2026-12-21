import express from 'express'
import { createFakeFabric } from './fakeFabric.js'
import { startFakeKubo } from './fakeKubo.js'
import { createIpfsClient } from '../../src/services/ipfs.js'
import { documentsRouter } from '../../src/routes/documents.js'
import { verificationRouter } from '../../src/routes/verification.js'
import { HttpError, forbidden } from '../../src/utils/httpError.js'

export const USERS = {
  manufacturer: { username: 'manufacturer1', role: 'manufacturer', org: 'ManufacturerMSP' },
  distributor: { username: 'distributor1', role: 'distributor', org: 'DistributorMSP' },
  pharmacy: { username: 'pharmacy1', role: 'pharmacy', org: 'PharmacyMSP' },
  regulator: { username: 'regulator1', role: 'regulator', org: 'RegulatorMSP' },
  sensor: { username: 'sensor1', role: 'sensor', org: 'ManufacturerMSP' },
}

export const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n')

// Fake of Person 2's auth middleware: the role comes from the header x-test-role.
const auth = {
  requireRole: (...roles) => (req, res, next) => {
    const role = req.get('x-test-role')
    if (!role) return next(new HttpError(401, 'ERR_UNAUTHORIZED', 'Missing or invalid token'))
    req.user = USERS[role]
    return roles.includes(role) ? next() : next(forbidden(`Role ${role} is not allowed`))
  },
}

export async function startApp({ demoMode = false, maxUploadBytes } = {}) {
  const fabric = createFakeFabric()
  const kubo = await startFakeKubo()
  const ipfs = createIpfsClient({ apiUrl: kubo.url, timeoutMs: 2000 })

  const app = express()
  app.use('/api/v1', documentsRouter({ fabric, ipfs, auth, demoMode, maxUploadBytes }))
  app.use('/api/v1', verificationRouter({ fabric, ipfs, auth }))
  // Fake of Person 2's error middleware.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || 500
    res.status(status).json({ error: { code: err.code || 'ERR_INTERNAL', message: err.message, details: err.details || {} } })
  })

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const base = `http://127.0.0.1:${server.address().port}/api/v1`

  async function call(path, { role, method = 'GET', form, headers = {} } = {}) {
    const h = { ...headers }
    if (role) h['x-test-role'] = role
    const res = await fetch(base + path, { method, headers: h, body: form })
    const type = res.headers.get('content-type') || ''
    const body = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer())
    return { status: res.status, body, headers: res.headers }
  }

  function uploadForm(buffer, filename, documentType = 'CERTIFICATE_OF_ANALYSIS') {
    const form = new FormData()
    if (buffer) form.append('file', new Blob([buffer]), filename)
    if (documentType) form.append('documentType', documentType)
    return form
  }

  return {
    fabric,
    kubo,
    call,
    uploadForm,
    async close() {
      await new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve) })
      await kubo.close()
    },
  }
}
