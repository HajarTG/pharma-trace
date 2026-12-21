#!/usr/bin/env node
// Runs the five acceptance scenarios of the specification against a running API (real network or not).
//   node demo/run-scenarios.mjs [--only 3,4] [--api http://localhost:4000/api/v1]
// Needs the seeded users and their passwords in .env (SEED_PASSWORD_MANUFACTURER1 ...), the API, Fabric and IPFS up.
// Scenario 4 part B needs DEMO_MODE=true on the API (it records a wrong hash on purpose).
import { ApiClient, Check, batchPayload, loadEnv, newBatchId, pdfForm, samplePdf } from './lib.mjs'

loadEnv()
const args = process.argv.slice(2)
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const only = opt('--only', '') ? opt('--only').split(',').map(Number) : [1, 2, 3, 4, 5]
const api = new ApiClient(opt('--api', process.env.SIM_API_URL || 'http://localhost:4000/api/v1'))

const M = 'manufacturer1', D = 'distributor1', P = 'pharmacy1', R = 'regulator1', S = 'sensor1'
const MSP = { distributor: 'DistributorMSP', pharmacy: 'PharmacyMSP' }

// Creates a batch with one document and certifies it. Returns the batch ID and the document.
async function certifiedBatch(c, label) {
  const batchId = newBatchId()
  c.step(await api.as(M, 'POST', '/batches', { body: batchPayload(batchId) }), `${label}: manufacturer creates ${batchId}`, 201)
  const up = c.step(await api.as(M, 'POST', `/batches/${batchId}/documents`, { form: pdfForm(samplePdf(batchId)) }), `${label}: manufacturer uploads the certificate`, 201)
  c.step(await api.as(R, 'POST', `/batches/${batchId}/certify`), `${label}: regulator certifies`, 200)
  return { batchId, doc: up.document }
}
const ship = (from, batchId, toOrg) => api.as(from, 'POST', `/batches/${batchId}/ship`, { body: { toOrg, location: 'Dock', notes: 'demo' } })
const receive = (who, batchId) => api.as(who, 'POST', `/batches/${batchId}/receive`, { body: { location: 'Warehouse', notes: 'demo' } })
const reading = (batchId, temperatureC, minutes) =>
  api.as(S, 'POST', `/batches/${batchId}/temperature`, { body: { sensorId: 'SENSOR-01', temperatureC, humidityPct: 45, measuredAt: new Date(Date.now() + minutes * 60000).toISOString(), location: 'Truck 12' } })

const scenarios = {
  1: ['Normal batch', async (c) => {
    const { batchId } = await certifiedBatch(c, 'S1')
    c.step(await ship(M, batchId, MSP.distributor), 'ship to the distributor', 200)
    c.step(await reading(batchId, 4.6, 1), 'normal reading 4.6 C', 201)
    c.step(await receive(D, batchId), 'distributor receives', 200)
    c.step(await ship(D, batchId, MSP.pharmacy), 'ship to the pharmacy', 200)
    c.step(await reading(batchId, 5.1, 2), 'normal reading 5.1 C', 201)
    c.step(await receive(P, batchId), 'pharmacy receives', 200)
    const v = c.step(await api.as(P, 'GET', `/batches/${batchId}/verify`), 'pharmacy verifies', 200)
    c.expect('verdict is AUTHENTIC', v.verdict, 'AUTHENTIC')
  }],

  2: ['Cold-chain breach', async (c) => {
    const { batchId } = await certifiedBatch(c, 'S2')
    c.step(await ship(M, batchId, MSP.distributor), 'ship to the distributor', 200)
    const r = c.step(await reading(batchId, 11.2, 1), 'reading 11.2 C for a 2 to 8 C drug', 201)
    c.expect('reading is out of range', r.reading?.outOfRange, true)
    c.expect('an alert was created', r.alert?.alertType, 'TEMPERATURE_EXCURSION')
    c.expect('batch is COMPROMISED', r.batchStatus, 'COMPROMISED')
    const refused = await receive(D, batchId)
    c.expect('receiving is refused (409)', refused.status, 409)
    const v = c.step(await api.as(P, 'GET', `/batches/${batchId}/verify`), 'verify', 200)
    c.expect('verdict is COMPROMISED', v.verdict, 'COMPROMISED')
  }],

  3: ['Counterfeit (unregistered batch ID)', async (c) => {
    const v = c.step(await api.as(P, 'GET', '/batches/BATCH-2026-9999/verify'), 'pharmacist scans a never registered batch ID', 200)
    c.expect('verdict is NOT_FOUND', v.verdict, 'NOT_FOUND')
    const weird = c.step(await api.as(P, 'GET', `/batches/${encodeURIComponent('FAKE QR !!')}/verify`), 'QR code with random text', 200)
    c.expect('verdict is NOT_FOUND', weird.verdict, 'NOT_FOUND')
  }],

  4: ['Tampered document', async (c) => {
    // Part A: a copy of the file was changed. The pharmacist checks it against the on-chain hash.
    const { batchId, doc } = await certifiedBatch(c, 'S4a')
    const same = c.step(await api.as(P, 'POST', `/batches/${batchId}/documents/${doc.docId}/verify`, { form: pdfForm(samplePdf(batchId)) }), 'check an identical copy', 200)
    c.expect('identical copy is valid', same.valid, true)
    const edited = Buffer.concat([samplePdf(batchId), Buffer.from('% edited\n')])
    const bad = c.step(await api.as(P, 'POST', `/batches/${batchId}/documents/${doc.docId}/verify`, { form: pdfForm(edited) }), 'check a modified copy', 200)
    c.expect('modified copy is NOT valid', bad.valid, false)

    // Part B: the hash recorded on the blockchain does not match the stored file. The batch becomes SUSPICIOUS.
    const batchB = newBatchId()
    c.step(await api.as(M, 'POST', '/batches', { body: batchPayload(batchB) }), `S4b: manufacturer creates ${batchB}`, 201)
    const up = await api.as(M, 'POST', `/batches/${batchB}/documents`, { form: pdfForm(samplePdf(batchB)), headers: { 'X-Demo-Tamper': 'true' } })
    c.expect('upload with a wrong hash on purpose -> HTTP 201', up.status, 201)
    const check = c.step(await api.as(P, 'GET', `/batches/${batchB}/documents/${up.body.document.docId}/verify`), 'document check', 200)
    c.expect('document check fails', check.valid, false)
    c.step(await api.as(R, 'POST', `/batches/${batchB}/certify`), 'regulator certifies', 200)
    const v = c.step(await api.as(P, 'GET', `/batches/${batchB}/verify`), 'verify the batch', 200)
    c.expect('verdict is SUSPICIOUS', v.verdict, 'SUSPICIOUS')
    c.expect('reason is DOCUMENT_HASH_MISMATCH', v.reasons?.includes('DOCUMENT_HASH_MISMATCH'), true)
  }],

  5: ['Illegal actions', async (c) => {
    const { batchId } = await certifiedBatch(c, 'S5')
    const { batchId: other } = await certifiedBatch(c, 'S5b')
    c.expect('pharmacy tries to certify -> 403', (await api.as(P, 'POST', `/batches/${other}/certify`)).status, 403)
    c.step(await ship(M, batchId, MSP.distributor), 'ship to the distributor', 200)
    c.step(await receive(D, batchId), 'distributor receives', 200)
    c.step(await ship(D, batchId, MSP.pharmacy), 'distributor ships to the pharmacy', 200)
    c.expect('distributor tries to receive a batch addressed to the pharmacy -> 403', (await receive(D, batchId)).status, 403)
  }],
}

let failed = 0
for (const n of only) {
  const [title, run] = scenarios[n] || []
  if (!run) { console.log(`Scenario ${n}: unknown`); failed++; continue }
  console.log(`\nScenario ${n}: ${title}`)
  const c = new Check()
  try {
    await run(c)
  } catch (err) {
    console.log(`    FAIL scenario stopped: ${err.message}`)
    c.failures.push(err.message)
  }
  console.log(c.failures.length ? `  => scenario ${n} FAILED (${c.failures.length})` : `  => scenario ${n} passed`)
  failed += c.failures.length ? 1 : 0
}
console.log(failed ? `\n${failed} scenario(s) failed` : '\nAll scenarios passed')
process.exit(failed ? 1 : 0)
