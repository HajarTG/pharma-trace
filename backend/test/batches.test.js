// Tests de la vie d'un lot. Lancer : npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startApi } from './helpers.js'

const { call, login } = startApi()
const NEW_BATCH = {
  batchId: 'BATCH-2026-0100', gtin: '03400930000001', drugName: 'Vaccine X', lotNumber: 'LOT-X', quantity: 10,
  manufactureDate: '2026-11-20', expiryDate: '2028-11-19', storageMinC: 2, storageMaxC: 8,
}
const act = async (who, batchId, action, body = {}) =>
  call('POST', `/batches/${batchId}/${action}`, { token: await login(who), body })

test('creer un lot : roles, doublon, champs ignores', async () => {
  const token = await login('manufacturer1')
  const res = await call('POST', '/batches', { token, body: { ...NEW_BATCH, status: 'CERTIFIED' } })
  assert.equal(res.status, 201)
  assert.equal(res.body.batch.status, 'CREATED')
  assert.ok(res.body.txId)
  assert.equal((await call('POST', '/batches', { token, body: NEW_BATCH })).body.error.code, 'ERR_ALREADY_EXISTS')
  assert.equal((await call('POST', '/batches', { token: await login('pharmacy1'), body: NEW_BATCH })).status, 403)
})

test('creer un lot : donnees invalides', async () => {
  const token = await login('manufacturer1')
  for (const bad of [{ batchId: 'X' }, { gtin: 'abc' }, { drugName: ' ' }, { quantity: 1.5 }, { expiryDate: '2026-02-31' }, { expiryDate: '2020-01-01' }, { storageMinC: 9 }, { storageMaxC: '8' }]) {
    assert.equal((await call('POST', '/batches', { token, body: { ...NEW_BATCH, ...bad } })).status, 400, JSON.stringify(bad))
  }
})

test('scenario 1 : certifier, expedier, recevoir, jusqu\'a la pharmacie', async () => {
  const id = 'BATCH-2026-0003'
  assert.equal((await act('regulator1', id, 'certify')).body.batch.status, 'CERTIFIED')
  assert.equal((await act('manufacturer1', id, 'ship', { toOrg: 'DistributorMSP', location: 'Casablanca' })).body.batch.status, 'IN_TRANSIT')
  assert.equal((await act('distributor1', id, 'receive')).body.batch.currentOwnerOrg, 'DistributorMSP')
  assert.equal((await act('distributor1', id, 'ship', { toOrg: 'PharmacyMSP' })).status, 200)
  const last = await act('pharmacy1', id, 'receive')
  assert.equal(last.body.batch.status, 'IN_STOCK')
  assert.equal(last.body.batch.currentOwnerOrg, 'PharmacyMSP')
  const history = await call('GET', `/batches/${id}/history`, { token: await login('pharmacy1') })
  assert.deepEqual(history.body.events.map((e) => e.type), [
    'BATCH_CREATED', 'BATCH_CERTIFIED', 'BATCH_SHIPPED', 'BATCH_RECEIVED', 'BATCH_SHIPPED', 'BATCH_RECEIVED'])
})

test('certifier sans document : refuse', async () => {
  await call('POST', '/batches', { token: await login('manufacturer1'), body: NEW_BATCH })
  assert.equal((await act('regulator1', NEW_BATCH.batchId, 'certify')).status, 409)
})

test('scenario 5 : actions interdites -> 403', async () => {
  assert.equal((await act('pharmacy1', 'BATCH-2026-0003', 'certify')).status, 403)
  await act('distributor1', 'BATCH-2026-0001', 'ship', { toOrg: 'PharmacyMSP' })
  const res = await act('distributor1', 'BATCH-2026-0001', 'receive')
  assert.equal(res.status, 403)
  assert.equal(res.body.error.code, 'ERR_FORBIDDEN')
})

test('scenario 2 : un lot compromis ne peut plus partir', async () => {
  await call('POST', '/batches/BATCH-2026-0001/temperature', {
    token: await login('sensor1'), body: { sensorId: 'S', temperatureC: 11.2, measuredAt: '2026-12-14T12:40:00Z' },
  })
  const res = await act('distributor1', 'BATCH-2026-0001', 'ship', { toOrg: 'PharmacyMSP' })
  assert.equal(res.status, 409)
  assert.equal(res.body.error.code, 'ERR_INVALID_STATE')
})

test('rappeler un lot : motif obligatoire, alerte creee', async () => {
  assert.equal((await act('regulator1', 'BATCH-2026-0001', 'recall')).status, 400)
  assert.equal((await act('regulator1', 'BATCH-2026-0001', 'recall', { reason: 'defaut' })).body.batch.status, 'RECALLED')
  const alerts = await call('GET', '/alerts', { token: await login('regulator1') })
  assert.equal(alerts.body.items[0].reason, 'defaut')
})

test('chercher des lots', async () => {
  const token = await login('regulator1')
  const total = async (query) => (await call('GET', `/batches${query}`, { token })).body.total
  assert.equal(await total(''), 3)
  assert.equal(await total('?status=CERTIFIED'), 1)
  assert.equal(await total('?ownerOrg=DistributorMSP'), 1)
  assert.equal(await total('?q=a4823'), 1)
  assert.equal((await call('GET', '/batches?limit=2', { token })).body.items.length, 2)
  assert.equal((await call('GET', '/batches?status=PERDU', { token })).status, 400)
  assert.equal((await call('GET', '/batches/BATCH-2026-0001', { token })).body.lotNumber, 'LOT-A4821')
  assert.equal((await call('GET', '/batches/BATCH-2026-9999', { token })).status, 404)
})
