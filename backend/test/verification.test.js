import { after, before, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { startApp, PDF } from './helpers/harness.js'
import { createIpfsClient } from '../src/services/ipfs.js'
import { sha256Hex } from '../src/services/verify.js'

let app
before(async () => { app = await startApp({ demoMode: true }) })
after(async () => { await app.close() })
beforeEach(() => {
  app.fabric.batches.clear()
  app.fabric.docs.clear()
  app.kubo.store.clear()
  app.kubo.state.down = false
  app.kubo.state.requests.length = 0
})

const addDocs = async (n = 2, headers) => {
  const out = []
  for (let i = 0; i < n; i++) {
    const res = await app.call('/batches/BATCH-2026-0001/documents', {
      role: 'manufacturer', method: 'POST', headers, form: app.uploadForm(Buffer.concat([PDF, Buffer.from(String(i))]), `doc${i}.pdf`),
    })
    assert.equal(res.status, 201)
    out.push(res.body.document)
  }
  return out
}
const verify = (id = 'BATCH-2026-0001', role = 'pharmacy') => app.call(`/batches/${id}/verify`, { role })

describe('GET /batches/:id/verify', () => {
  it('AUTHENTIC when the chain says so and every document matches (scenario 1)', async () => {
    app.fabric.addBatch()
    await addDocs(2)
    const res = await verify()
    assert.equal(res.status, 200)
    assert.equal(res.body.verdict, 'AUTHENTIC')
    assert.deepEqual(res.body.reasons, [])
    assert.deepEqual([res.body.summary.documentsVerified, res.body.summary.documentsTotal], [2, 2])
    assert.equal(res.body.summary.status, 'IN_STOCK')
    assert.ok(Date.parse(res.body.checkedAt))
  })

  it('NOT_FOUND with HTTP 200 for a batch that was never registered (scenario 3)', async () => {
    const res = await verify('BATCH-2026-9999')
    assert.equal(res.status, 200)
    assert.equal(res.body.verdict, 'NOT_FOUND')
    assert.equal(app.kubo.state.requests.length, 0)
  })

  it('NOT_FOUND, not an error, for an ID that cannot exist (random text in a fake QR code)', async () => {
    for (const id of ['FAKE%20CODE%20!!', 'x'.repeat(200), '..%2F..%2Fetc']) {
      const res = await verify(id)
      assert.equal(res.status, 200, id)
      assert.equal(res.body.verdict, 'NOT_FOUND', id)
    }
  })

  it('SUSPICIOUS when a stored file no longer matches its on-chain hash', async () => {
    app.fabric.addBatch()
    const [first] = await addDocs(2)
    app.kubo.store.set(first.cid, Buffer.from('%PDF-1.4 replaced'))
    const res = await verify()
    assert.equal(res.body.verdict, 'SUSPICIOUS')
    assert.deepEqual(res.body.reasons, ['DOCUMENT_HASH_MISMATCH'])
    assert.deepEqual([res.body.summary.documentsVerified, res.body.summary.documentsTotal], [1, 2])
  })

  it('SUSPICIOUS with the demo tamper header (wrong hash recorded on purpose, scenario 4)', async () => {
    app.fabric.addBatch()
    const [doc] = await addDocs(1, { 'x-demo-tamper': 'true' })
    assert.notEqual(doc.sha256, sha256Hex(Buffer.concat([PDF, Buffer.from('0')])))
    const res = await verify()
    assert.equal(res.body.verdict, 'SUSPICIOUS')
    assert.ok(res.body.reasons.includes('DOCUMENT_HASH_MISMATCH'))
  })

  it('keeps the chain reasons and adds the hash mismatch', async () => {
    app.fabric.addBatch({ certified: false, status: 'CREATED' })
    const [doc] = await addDocs(1)
    app.kubo.store.set(doc.cid, Buffer.from('%PDF-changed'))
    const res = await verify()
    assert.equal(res.body.verdict, 'SUSPICIOUS')
    assert.deepEqual(res.body.reasons.sort(), ['DOCUMENT_HASH_MISMATCH', 'NOT_CERTIFIED'])
  })

  it('never upgrades RECALLED or COMPROMISED, even if a document also mismatches', async () => {
    app.fabric.addBatch({ status: 'COMPROMISED', excursionCount: 1 })
    const [doc] = await addDocs(1)
    app.kubo.store.set(doc.cid, Buffer.from('%PDF-changed'))
    const res = await verify()
    assert.equal(res.body.verdict, 'COMPROMISED')
    assert.ok(res.body.reasons.includes('DOCUMENT_HASH_MISMATCH'))
    assert.ok(res.body.reasons.includes('TEMPERATURE_EXCURSION'))
  })

  it('RECALLED and COMPROMISED are still answered when IPFS is down; AUTHENTIC is not (502)', async () => {
    app.fabric.addBatch({ status: 'RECALLED' })
    await addDocs(1)
    app.kubo.state.down = true
    const recalled = await verify()
    assert.equal(recalled.status, 200)
    assert.equal(recalled.body.verdict, 'RECALLED')
    assert.equal(recalled.body.summary.documentsVerified, 0)

    app.fabric.batches.get('BATCH-2026-0001').status = 'IN_STOCK'
    const authentic = await verify()
    assert.equal(authentic.status, 502)
    assert.equal(authentic.body.error.code, 'ERR_UPSTREAM')
  })

  it('works for a batch without documents', async () => {
    app.fabric.addBatch({ status: 'CREATED', certified: false })
    const res = await verify()
    assert.equal(res.body.summary.documentsTotal, 0)
  })

  it('is closed to the sensor role and to anonymous calls', async () => {
    assert.equal((await verify('BATCH-2026-0001', 'sensor')).status, 403)
    assert.equal((await app.call('/batches/BATCH-2026-0001/verify')).status, 401)
  })
})

describe('IPFS client and hashing', () => {
  it('sha256Hex matches the standard test vector', () => {
    assert.equal(sha256Hex(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('add + cat round trip, ping, and refusal of malformed CIDs', async () => {
    const ipfs = createIpfsClient({ apiUrl: app.kubo.url, timeoutMs: 1000 })
    const { cid } = await ipfs.add(Buffer.from('hello'), 'hello.txt')
    assert.ok((await ipfs.cat(cid)).equals(Buffer.from('hello')))
    assert.equal(await ipfs.ping(), true)
    await assert.rejects(() => ipfs.cat('../../etc/passwd'), { status: 502 })
    await assert.rejects(() => ipfs.cat('bafkreimissingmissingmissingmissing'), { status: 502 })
  })
  it('ping is false and calls fail with 502 when the node is unreachable', async () => {
    const ipfs = createIpfsClient({ apiUrl: 'http://127.0.0.1:1', timeoutMs: 500 })
    assert.equal(await ipfs.ping(), false)
    await assert.rejects(() => ipfs.add(Buffer.from('x')), { status: 502, code: 'ERR_UPSTREAM' })
  })
})
