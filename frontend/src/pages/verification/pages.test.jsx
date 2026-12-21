import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../app/auth/AuthContext.jsx'
import { session } from '../../app/api/client.js'
import VerdictPage from './VerdictPage.jsx'
import ScanPage from './ScanPage.jsx'
import DocumentsPage from './DocumentsPage.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }

const BATCH = { batchId: 'BATCH-2026-0001', drugName: 'Insulin glargine 100 IU/mL', lotNumber: 'LOT-A4821', gtin: '034', manufactureDate: '2026-11-20', expiryDate: '2028-11-19', storageMinC: 2, storageMaxC: 8, quantity: 5000, status: 'IN_STOCK', currentOwnerOrg: 'PharmacyMSP' }
const verdict = (over = {}) => ({
  batchId: 'BATCH-2026-0001', verdict: 'AUTHENTIC', reasons: [], checkedAt: '2026-12-14T13:00:00Z',
  summary: { status: 'IN_STOCK', currentOwnerOrg: 'PharmacyMSP', certified: true, excursionCount: 0, expired: false, documentsVerified: 2, documentsTotal: 2 }, ...over,
})
const DOC = { docId: 'DOC-0001', batchId: 'BATCH-2026-0001', documentType: 'CERTIFICATE_OF_ANALYSIS', filename: 'coa.pdf', mimeType: 'application/pdf', sizeBytes: 2048, cid: 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi', sha256: 'a'.repeat(64), uploadedBy: 'manufacturer1', uploadedAt: '2026-12-14T09:10:00Z' }

let container, root
function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname}</div> }
async function mount(path, routePath, element) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes>
            <Route path={routePath} element={element} />
            <Route path="*" element={<Where />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
  })
  await flush()
}

beforeEach(() => {
  session.save('t', { username: 'pharmacy1', role: 'pharmacy', org: 'PharmacyMSP' })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  session.clear()
  vi.unstubAllGlobals()
})

const route = (table) => (url) => {
  const u = new URL(url)
  const hit = Object.entries(table).find(([p]) => u.pathname.endsWith(p))
  return Promise.resolve(hit ? hit[1]() : json({ error: { code: 'ERR_NOT_FOUND', message: 'nope' } }, 404))
}

describe('VerdictPage', () => {
  it('shows the verdict, the checks and the batch label', async () => {
    fetch.mockImplementation(route({ '/verify': () => json(verdict()), '/batches/BATCH-2026-0001': () => json(BATCH) }))
    await mount('/verify/BATCH-2026-0001', '/verify/:batchId', <VerdictPage />)
    const text = container.textContent
    expect(text).toContain('Authentic')
    expect(text).toContain('Cold chain intact')
    expect(text).toContain('Insulin glargine 100 IU/mL')
    expect(text).toContain('LOT-A4821')
    expect(container.querySelector('a[href="/batches/BATCH-2026-0001/documents"]')).toBeTruthy()
    expect(container.querySelector('svg title, .qr-card svg')).toBeTruthy()
  })

  it('shows NOT_FOUND without asking for batch details', async () => {
    fetch.mockImplementation(route({ '/verify': () => json(verdict({ verdict: 'NOT_FOUND', summary: {} })) }))
    await mount('/verify/BATCH-2026-9999', '/verify/:batchId', <VerdictPage />)
    expect(container.textContent).toContain('Not registered')
    expect(container.textContent).toContain('may be counterfeit')
    expect(fetch.mock.calls.some(([u]) => /\/batches\/BATCH-2026-9999$/.test(u))).toBe(false)
  })

  it('shows reasons for a suspicious batch', async () => {
    fetch.mockImplementation(route({ '/verify': () => json(verdict({ verdict: 'SUSPICIOUS', reasons: ['DOCUMENT_HASH_MISMATCH'], summary: { ...verdict().summary, documentsVerified: 1 } })), '/batches/BATCH-2026-0001': () => json(BATCH) }))
    await mount('/verify/BATCH-2026-0001', '/verify/:batchId', <VerdictPage />)
    expect(container.textContent).toContain('Suspicious')
    expect(container.textContent).toContain('does not match the hash')
  })

  it('says the check failed, and does not show a verdict, when the API is unreachable', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await mount('/verify/BATCH-2026-0001', '/verify/:batchId', <VerdictPage />)
    expect(container.textContent).toContain('could not be completed')
    expect(container.textContent).not.toContain('Authentic')
  })
})

describe('ScanPage', () => {
  it('goes to the verdict page for a typed batch ID or a pasted URL', async () => {
    await mount('/verify', '/verify', <ScanPage />)
    const input = container.querySelector('#batchId')
    const submit = async (value) => {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
        setter.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => container.querySelector('form.manual').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    }
    await submit('https://pharma.example/verify/batch-2026-0042')
    expect(container.querySelector('[data-testid=where]').textContent).toBe('/verify/BATCH-2026-0042')
  })

  it('explains why the camera is off outside a secure context', async () => {
    await mount('/verify', '/verify', <ScanPage />)
    // jsdom has no camera: the typed form must still be there
    expect(container.querySelector('#batchId')).toBeTruthy()
    expect(container.textContent).toContain('Type the batch ID')
  })
})

describe('DocumentsPage', () => {
  it('lists documents and marks each one as matching the blockchain', async () => {
    fetch.mockImplementation(route({
      '/documents': () => json({ items: [DOC], total: 1, limit: 20, offset: 0 }),
      '/documents/DOC-0001/verify': () => json({ docId: 'DOC-0001', cid: DOC.cid, onChainSha256: DOC.sha256, computedSha256: DOC.sha256, valid: true, checkedAt: 'x' }),
    }))
    await mount('/batches/BATCH-2026-0001/documents', '/batches/:batchId/documents', <DocumentsPage />)
    expect(container.textContent).toContain('coa.pdf')
    expect(container.textContent).toContain('Certificate of analysis')
    expect(container.textContent).toContain('Matches the blockchain')
    expect(container.textContent).not.toContain('Add a document') // the pharmacy cannot upload
  })

  it('flags a document that does not match, and lets a manufacturer upload', async () => {
    session.save('t', { username: 'manufacturer1', role: 'manufacturer', org: 'ManufacturerMSP' })
    fetch.mockImplementation(route({
      '/documents': () => json({ items: [DOC], total: 1, limit: 20, offset: 0 }),
      '/documents/DOC-0001/verify': () => json({ docId: 'DOC-0001', cid: DOC.cid, onChainSha256: DOC.sha256, computedSha256: 'b'.repeat(64), valid: false, checkedAt: 'x' }),
    }))
    await mount('/batches/BATCH-2026-0001/documents', '/batches/:batchId/documents', <DocumentsPage />)
    expect(container.textContent).toContain('Does not match the blockchain')
    expect(container.textContent).toContain('Add a document')
  })

  it('shows an empty state', async () => {
    fetch.mockImplementation(route({ '/documents': () => json({ items: [], total: 0, limit: 20, offset: 0 }) }))
    await mount('/batches/BATCH-2026-0001/documents', '/batches/:batchId/documents', <DocumentsPage />)
    expect(container.textContent).toContain('No documents yet')
  })
})
