// Tests de la connexion et de la chaine du froid. Lancer : npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadConfig } from '../src/config/index.js'
import { createAuth } from '../src/middleware/auth.js'
import { toHttpError } from '../src/services/fabric.js'
import { startApi } from './helpers.js'

const { call, login, fabric } = startApi()
const LOT = '/batches/BATCH-2026-0001'
const reading = (temperatureC, measuredAt = '2026-12-14T12:40:00Z') => ({ sensorId: 'SENSOR-01', temperatureC, measuredAt })

test('connexion : bon et mauvais mot de passe', async () => {
  const ok = await call('POST', '/auth/login', { body: { username: 'sensor1', password: 'test-pass' } })
  assert.equal(ok.status, 200)
  assert.deepEqual(ok.body.user, { username: 'sensor1', role: 'sensor', org: 'ManufacturerMSP' })
  for (const body of [{ username: 'sensor1', password: 'faux' }, { username: 'inconnu', password: 'x' }]) {
    assert.equal((await call('POST', '/auth/login', { body })).status, 401)
  }
  assert.equal((await call('POST', '/auth/login', { body: { username: 'sensor1', password: '' } })).status, 400)
})

test('sans badge ou avec un faux badge : 401', async () => {
  assert.equal((await call('GET', '/alerts')).status, 401)
  assert.equal((await call('GET', '/alerts', { token: 'nimporte.quoi.ici' })).status, 401)
})

test('mesure normale : pas d\'alerte', async () => {
  const res = await call('POST', `${LOT}/temperature`, { token: await login('sensor1'), body: reading(5) })
  assert.equal(res.status, 201)
  assert.equal(res.body.alert, null)
  assert.equal(res.body.batchStatus, 'IN_STOCK')
  assert.ok(res.body.txId)
})

test('scenario 2 : 11.2 C -> alerte, lot COMPROMISED, historique', async () => {
  const res = await call('POST', `${LOT}/temperature`, { token: await login('sensor1'), body: reading(11.2) })
  assert.equal(res.body.batchStatus, 'COMPROMISED')
  assert.equal(res.body.alert.temperatureC, 11.2)

  const token = await login('pharmacy1')
  const alerts = await call('GET', '/alerts?batchId=BATCH-2026-0001', { token })
  assert.equal(alerts.body.total, 1)
  assert.equal((await call('GET', '/alerts?since=2099-01-01T00:00:00Z', { token })).body.total, 0)
  const history = await call('GET', `${LOT}/history`, { token })
  assert.deepEqual(history.body.events.map((e) => e.type).slice(-2), ['TEMPERATURE_READING', 'TEMPERATURE_ALERT'])
})

test('droits : le capteur ne lit pas, la pharmacie ne detient pas ce lot', async () => {
  assert.equal((await call('GET', '/alerts', { token: await login('sensor1') })).status, 403)
  const res = await call('POST', `${LOT}/temperature`, { token: await login('pharmacy1'), body: reading(5) })
  assert.equal(res.status, 403)
  assert.equal(res.body.error.code, 'ERR_FORBIDDEN')
})

test('donnees invalides : 400, lot inconnu : 404', async () => {
  const token = await login('sensor1')
  for (const body of [{}, reading('5'), reading(5, 'hier'), { ...reading(5), humidityPct: 150 }]) {
    assert.equal((await call('POST', `${LOT}/temperature`, { token, body })).status, 400)
  }
  const broken = await call('POST', `${LOT}/temperature`, { token, raw: '{pas du json' })
  assert.equal(broken.status, 400)
  assert.equal(broken.body.error.code, 'ERR_VALIDATION')
  assert.equal((await call('POST', '/batches/BATCH-2026-9999/temperature', { token, body: reading(5) })).status, 404)
  assert.equal((await call('GET', '/nimporte-quoi', { token })).status, 404)
})

test('liste des mesures : tri, dates et pages', async () => {
  const token = await login('sensor1')
  for (const h of ['12', '10', '11']) {
    await call('POST', `${LOT}/temperature`, { token, body: reading(5, `2026-12-14T${h}:00:00Z`) })
  }
  const reader = await login('distributor1')
  const all = await call('GET', `${LOT}/temperature`, { token: reader })
  assert.deepEqual(all.body.items.map((r) => r.measuredAt.slice(11, 13)), ['10', '11', '12'])
  const filtered = await call('GET', `${LOT}/temperature?from=2026-12-14T11:00:00Z&limit=1`, { token: reader })
  assert.equal(filtered.body.total, 2)
  assert.equal(filtered.body.items.length, 1)
  assert.equal((await call('GET', `${LOT}/temperature?limit=500`, { token: reader })).status, 400)
})

test('/health signale un service en panne', async () => {
  const saved = fabric.ping
  fabric.ping = async () => { throw new Error('panne') }
  const res = await call('GET', '/health')
  fabric.ping = async () => false
  assert.equal((await call('GET', '/health')).body.fabric, 'down')
  fabric.ping = saved
  assert.equal(res.status, 200)
  assert.equal(res.body.api, 'ok')
  assert.equal(res.body.fabric, 'down')
})

test('les erreurs du chaincode deviennent des erreurs HTTP', () => {
  const err = Object.assign(new Error('10 ABORTED: failed to endorse'), {
    details: [{ message: 'chaincode response 500, ERR_INVALID_STATE: batch is RECALLED' }],
  })
  const http = toHttpError(err)
  assert.deepEqual([http.status, http.code, http.message], [409, 'ERR_INVALID_STATE', 'batch is RECALLED'])
})

test('configuration : JWT_SECRET obligatoire, pas de connexion sans mot de passe defini', () => {
  const auth = createAuth(loadConfig({ JWT_SECRET: 'un-secret-de-test-assez-long' }))
  assert.throws(() => auth.login('regulator1', 'x'), { status: 401 })
  assert.throws(() => loadConfig({}), /JWT_SECRET/)
  assert.throws(() => loadConfig({ JWT_SECRET: 'change-me-to-a-long-random-string' }), /JWT_SECRET/)
})
