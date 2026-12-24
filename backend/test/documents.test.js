import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, PDF } from './helpers/harness.js'
import { sha256Hex } from '../src/services/verify.js'

let app
before(async () => { app = await startApp() })
after(async () => { await app.close() })
beforeEach(() => {
  app.fabric.batches.clear()
  app.fabric.docs.clear()
  app.fabric.calls.length = 0
  app.kubo.store.clear()
  app.kubo.state.down = false
  app.kubo.state.requests.length = 0
  app.fabric.addBatch({ batchId: 'BATCH-2026-0001', status: 'CREATED', certified: false })
})

const upload = (role = 'manufacturer', buffer = PDF, name = 'coa.pdf', type, headers) =>
  app.call('/batches/BATCH-2026-0001/documents', { role, method: 'POST', form: app.uploadForm(buffer, name, type), headers })

describe('POST /batches/:id/documents', () => {
  it('hashes the file, stores it on IPFS and records CID and SHA-256 with AddDocument', async () => {
    const res = await upload()
    assert.equal(res.status, 201)
    assert.match(res.body.txId, /^tx1/)
    const doc = res.body.document
    assert.equal(doc.sha256, sha256Hex(PDF))
    assert.equal(doc.filename, 'coa.pdf')
    assert.equal(doc.mimeType, 'application/pdf')
    assert.equal(doc.sizeBytes, PDF.length)
    assert.equal(doc.uploadedBy, 'manufacturer1')
    assert.ok(app.kubo.store.get(doc.cid).equals(PDF))
    const submit = app.fabric.calls.find((c) => c[0] === 'submit')
    assert.deepEqual(Object.keys(JSON.parse(submit[2])).sort(), ['batchId', 'cid', 'documentType', 'filename', 'mimeType', 'sha256', 'sizeBytes'])
  })

  it('lets the regulator upload and refuses the pharmacy and the distributor (403)', async () => {
    assert.equal((await upload('regulator')).status, 201)
    assert.equal((await upload('pharmacy')).status, 403)
    assert.equal((await upload('distributor')).status, 403)
    assert.equal((await upload(null)).status, 401)
  })

  it('rejects bad input with 400 and stores nothing', async () => {
    const cases = [
      ['no file', () => upload('manufacturer', null, null)],
      ['unknown documentType', () => upload('manufacturer', PDF, 'a.pdf', 'NOPE')],
      ['missing documentType', () => upload('manufacturer', PDF, 'a.pdf', '')],
      ['extension not accepted', () => upload('manufacturer', Buffer.from('MZ...'), 'virus.exe')],
      ['html file', () => upload('manufacturer', Buffer.from('<script>alert(1)</script>'), 'x.html')],
      ['content does not match extension', () => upload('manufacturer', Buffer.from('just text'), 'fake.pdf')],
      ['empty file', () => upload('manufacturer', Buffer.alloc(0), 'a.pdf')],
    ]
    for (const [name, run] of cases) {
      const res = await run()
      assert.equal(res.status, 400, name)
      assert.equal(res.body.error.code, 'ERR_VALIDATION', name)
    }
    assert.equal(app.kubo.store.size, 0)
    assert.equal(app.fabric.calls.filter((c) => c[0] === 'submit').length, 0)
  })

  it('answers 404 for an unknown batch before anything goes to IPFS', async () => {
    const res = await app.call('/batches/BATCH-2026-9999/documents', { role: 'manufacturer', method: 'POST', form: app.uploadForm(PDF, 'a.pdf') })
    assert.equal(res.status, 404)
    assert.equal(res.body.error.code, 'ERR_NOT_FOUND')
    assert.equal(app.kubo.state.requests.length, 0)
  })

  it('answers 502 when IPFS is down', async () => {
    app.kubo.state.down = true
    const res = await upload()
    assert.equal(res.status, 502)
    assert.equal(res.body.error.code, 'ERR_UPSTREAM')
    assert.equal(app.fabric.calls.filter((c) => c[0] === 'submit').length, 0)
  })

  it('keeps the UTF-8 file name', async () => {
    const res = await upload('manufacturer', PDF, 'certificat-é.pdf')
    assert.equal(res.body.document.filename, 'certificat-é.pdf')
  })

  it('refuses a file over the size limit', async () => {
    const small = await startApp({ maxUploadBytes: 100 })
    try {
      const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(500, 65)])
      small.fabric.addBatch({ batchId: 'BATCH-2026-0001' })
      const res = await small.call('/batches/BATCH-2026-0001/documents', { role: 'manufacturer', method: 'POST', form: small.uploadForm(big, 'big.pdf') })
      assert.equal(res.status, 400)
      assert.match(res.body.error.message, /larger than/)
    } finally {
      await small.close()
    }
  })

  it('ignores X-Demo-Tamper unless DEMO_MODE is on', async () => {
    const res = await upload('manufacturer', PDF, 'a.pdf', undefined, { 'x-demo-tamper': 'true' })
    assert.equal(res.body.document.sha256, sha256Hex(PDF))
  })
})

describe('GET documents, file and verify', () => {
  it('lists with pagination and rejects bad paging', async () => {
    for (let i = 0; i < 3; i++) await upload('manufacturer', Buffer.concat([PDF, Buffer.from(String(i))]), `d${i}.pdf`)
    const page = await app.call('/batches/BATCH-2026-0001/documents?limit=2&offset=1', { role: 'pharmacy' })
    assert.equal(page.status, 200)
    assert.deepEqual([page.body.total, page.body.limit, page.body.offset, page.body.items.length], [3, 2, 1, 2])
    assert.equal(page.body.items[0].filename, 'd1.pdf')
    assert.equal((await app.call('/batches/BATCH-2026-0001/documents?limit=500', { role: 'pharmacy' })).status, 400)
    assert.equal((await app.call('/batches/BATCH-2026-9999/documents', { role: 'pharmacy' })).status, 404)
    assert.equal((await app.call('/batches/BATCH-2026-0001/documents', { role: 'sensor' })).status, 403)
  })

  it('downloads the file with safe headers', async () => {
    const { body } = await upload()
    const res = await app.call(`/batches/BATCH-2026-0001/documents/${body.document.docId}/file`, { role: 'distributor' })
    assert.equal(res.status, 200)
    assert.ok(res.body.equals(PDF))
    assert.equal(res.headers.get('content-type'), 'application/pdf')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('x-document-integrity'), 'valid')
    assert.match(res.headers.get('content-disposition'), /^inline; filename="coa.pdf"/)
  })

  it('serves non-previewable types as attachments', async () => {
    const { body } = await upload('manufacturer', Buffer.from('lot,temp\n1,4.2\n'), 'readings.csv')
    const res = await app.call(`/batches/BATCH-2026-0001/documents/${body.document.docId}/file`, { role: 'regulator' })
    assert.match(res.headers.get('content-disposition'), /^attachment;/)
  })

  it('verify: valid, then invalid after the stored file changes', async () => {
    const { body } = await upload()
    const path = `/batches/BATCH-2026-0001/documents/${body.document.docId}/verify`
    const ok = await app.call(path, { role: 'pharmacy' })
    assert.equal(ok.status, 200)
    assert.equal(ok.body.valid, true)
    assert.equal(ok.body.onChainSha256, ok.body.computedSha256)

    app.kubo.store.set(body.document.cid, Buffer.concat([PDF, Buffer.from('tampered')]))
    const bad = await app.call(path, { role: 'pharmacy' })
    assert.equal(bad.body.valid, false)
    assert.notEqual(bad.body.onChainSha256, bad.body.computedSha256)
    const file = await app.call(`/batches/BATCH-2026-0001/documents/${body.document.docId}/file`, { role: 'pharmacy' })
    assert.equal(file.headers.get('x-document-integrity'), 'invalid')
  })

  it('verify: 404 for an unknown document, 502 when IPFS is down', async () => {
    const { body } = await upload()
    assert.equal((await app.call('/batches/BATCH-2026-0001/documents/DOC-9999/verify', { role: 'pharmacy' })).status, 404)
    app.kubo.state.down = true
    assert.equal((await app.call(`/batches/BATCH-2026-0001/documents/${body.document.docId}/verify`, { role: 'pharmacy' })).status, 502)
  })

  it('POST verify checks a local copy without storing it (scenario 4, tampered copy)', async () => {
    const { body } = await upload()
    const path = `/batches/BATCH-2026-0001/documents/${body.document.docId}/verify`
    const storedBefore = app.kubo.store.size
    const same = await app.call(path, { role: 'pharmacy', method: 'POST', form: app.uploadForm(PDF, 'copy.pdf', undefined) })
    assert.equal(same.body.valid, true)
    const changed = await app.call(path, { role: 'pharmacy', method: 'POST', form: app.uploadForm(Buffer.concat([PDF, Buffer.from(' ')]), 'copy.pdf', undefined) })
    assert.equal(changed.body.valid, false)
    assert.equal(changed.body.onChainSha256, body.document.sha256)
    assert.equal(app.kubo.store.size, storedBefore)
    assert.equal((await app.call(path, { role: 'pharmacy', method: 'POST', form: new FormData() })).status, 400)
  })
})
