// FAUSSE blockchain en memoire, pour travailler avant que le vrai reseau existe
// (FABRIC_MODE=fake). Memes regles que chaincode/pharmatrace/contract/*.go, en plus court.
// Tout est efface au redemarrage. A ne PAS presenter comme une vraie blockchain.
import { randomBytes } from 'node:crypto'
import { apiError } from '../middleware/errors.js'

const MAX_EXCURSIONS = 1
const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z')

const ORG_OF_ROLE = { manufacturer: 'ManufacturerMSP', distributor: 'DistributorMSP', pharmacy: 'PharmacyMSP', regulator: 'RegulatorMSP' }

// 3 lots d'exemple : au distributeur, chez le fabricant (certifie), et pas encore certifie.
function sampleBatches() {
  const base = {
    docType: 'batch', gtin: '03400930000001', drugName: 'Insulin glargine 100 IU/mL', manufacturerOrg: 'ManufacturerMSP',
    quantity: 5000, manufactureDate: '2026-11-20', expiryDate: '2028-11-19', storageMinC: 2, storageMaxC: 8,
    status: 'IN_STOCK', currentOwnerOrg: 'DistributorMSP', pendingRecipientOrg: '', excursionCount: 0,
    certifiedAt: '2026-12-14T09:30:00Z', createdBy: 'manufacturer1', createdAt: '2026-12-14T09:00:00Z', updatedAt: '2026-12-14T09:30:00Z',
  }
  return [
    { ...base, batchId: 'BATCH-2026-0001', lotNumber: 'LOT-A4821' },
    { ...base, batchId: 'BATCH-2026-0002', lotNumber: 'LOT-A4822', status: 'CERTIFIED', currentOwnerOrg: 'ManufacturerMSP' },
    { ...base, batchId: 'BATCH-2026-0003', lotNumber: 'LOT-A4823', status: 'CREATED', currentOwnerOrg: 'ManufacturerMSP', certifiedAt: '', updatedAt: '2026-12-14T09:00:00Z' },
  ]
}

export function createFakeFabric() {
  const batches = new Map(sampleBatches().map((b) => [b.batchId, b]))
  const readings = []
  const alerts = []
  const events = [] // historique (hors temperatures), pour tous les lots
  // Les documents (Personne 3) ne sont pas simules : les 3 lots d'exemple sont
  // supposes en avoir un, les lots crees ensuite n'en ont pas.
  const withDocument = new Set(batches.keys())

  for (const b of batches.values()) {
    events.push({ batchId: b.batchId, type: 'BATCH_CREATED', timestamp: b.createdAt, actor: b.createdBy, org: b.manufacturerOrg, txId: 'fake', data: { drugName: b.drugName, lotNumber: b.lotNumber } })
    if (b.certifiedAt) events.push({ batchId: b.batchId, type: 'BATCH_CERTIFIED', timestamp: b.certifiedAt, actor: '', org: 'RegulatorMSP', txId: 'fake', data: {} })
  }

  const getBatch = (id) => {
    const batch = batches.get(id)
    if (!batch) throw apiError(404, 'ERR_NOT_FOUND', `batch ${id} does not exist`)
    return batch
  }

  const forbidden = (message) => apiError(403, 'ERR_FORBIDDEN', message)
  const badState = (message) => apiError(409, 'ERR_INVALID_STATE', message)
  const isUserOf = (user, org) => user.org === org && ORG_OF_ROLE[user.role] === org
  const requireOrg = (user, org) => { if (!isUserOf(user, org)) throw forbidden(`only a user of ${org} can do this`) }

  // Change le lot et ajoute une ligne a l'historique.
  function change(batch, changes, event) {
    const timestamp = now()
    Object.assign(batch, changes, { updatedAt: timestamp })
    events.push({ batchId: batch.batchId, timestamp, actor: '', data: {}, ...event })
    return batch
  }

  const functions = {
    GetBatch: (_user, _txId, id) => getBatch(id),

    CreateBatch(user, txId, json) {
      requireOrg(user, 'ManufacturerMSP')
      const input = JSON.parse(json)
      if (batches.has(input.batchId)) throw apiError(409, 'ERR_ALREADY_EXISTS', `batch ${input.batchId} already exists`)
      const batch = {
        docType: 'batch', ...input, manufacturerOrg: user.org, status: 'CREATED', currentOwnerOrg: user.org,
        pendingRecipientOrg: '', excursionCount: 0, certifiedAt: '', createdBy: user.username, createdAt: now(),
      }
      batches.set(batch.batchId, batch)
      return change(batch, {}, { type: 'BATCH_CREATED', actor: user.username, org: user.org, txId, data: { drugName: batch.drugName, lotNumber: batch.lotNumber } })
    },

    CertifyBatch(user, txId, id) {
      requireOrg(user, 'RegulatorMSP')
      const batch = getBatch(id)
      if (batch.status !== 'CREATED') throw badState(`batch is ${batch.status}, only a CREATED batch can be certified`)
      if (!withDocument.has(id)) throw badState('at least one document is needed before certification')
      return change(batch, { status: 'CERTIFIED', certifiedAt: now() }, { type: 'BATCH_CERTIFIED', org: user.org, txId })
    },

    ShipBatch(user, txId, id, toOrg, location, notes) {
      const batch = getBatch(id)
      const fromOrg = batch.currentOwnerOrg
      if (!isUserOf(user, fromOrg)) throw forbidden(`only the current owner (${fromOrg}) can ship this batch`)
      if (!['CERTIFIED', 'IN_STOCK'].includes(batch.status)) throw badState(`batch is ${batch.status}, it must be CERTIFIED or IN_STOCK to be shipped`)
      if (toOrg === fromOrg) throw apiError(400, 'ERR_VALIDATION', `the batch is already held by ${toOrg}`)
      return change(batch, { status: 'IN_TRANSIT', pendingRecipientOrg: toOrg }, {
        type: 'BATCH_SHIPPED', actor: user.username, org: fromOrg, txId, data: { fromOrg, toOrg, location, notes },
      })
    },

    ReceiveBatch(user, txId, id, location, notes) {
      const batch = getBatch(id)
      const { currentOwnerOrg: fromOrg, pendingRecipientOrg: toOrg } = batch
      if (batch.status !== 'IN_TRANSIT') throw badState(`batch is ${batch.status}, it must be IN_TRANSIT to be received`)
      if (!isUserOf(user, toOrg)) throw forbidden(`this batch is addressed to ${toOrg}`)
      return change(batch, { status: 'IN_STOCK', currentOwnerOrg: toOrg, pendingRecipientOrg: '' }, {
        type: 'BATCH_RECEIVED', actor: user.username, org: toOrg, txId, data: { fromOrg, toOrg, location, notes },
      })
    },

    RecallBatch(user, txId, id, reason) {
      requireOrg(user, 'RegulatorMSP')
      const batch = getBatch(id)
      if (['COMPROMISED', 'RECALLED'].includes(batch.status)) throw badState(`batch is already ${batch.status}`)
      change(batch, { status: 'RECALLED' }, { type: 'BATCH_RECALLED', org: user.org, txId, data: { reason } })
      alerts.push({
        docType: 'alert', alertId: `AL-${txId.slice(0, 8).toUpperCase()}`, batchId: id, alertType: 'BATCH_RECALLED', readingId: '',
        temperatureC: 0, allowedMinC: batch.storageMinC, allowedMaxC: batch.storageMaxC, reason, timestamp: batch.updatedAt, txId,
      })
      return batch
    },

    QueryBatches(_user, _txId, json) {
      const { status, ownerOrg, q = '', limit, offset } = JSON.parse(json)
      const found = [...batches.values()]
        .filter((b) => (!status || b.status === status) && (!ownerOrg || b.currentOwnerOrg === ownerOrg))
        .filter((b) => `${b.drugName}\n${b.lotNumber}\n${b.batchId}`.toLowerCase().includes(q.trim().toLowerCase()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.batchId.localeCompare(a.batchId))
      return { items: found.slice(offset, offset + limit), total: found.length, limit, offset }
    },

    RecordTemperature(user, txId, json) {
      const input = JSON.parse(json)
      const batch = getBatch(input.batchId)
      if (user.role !== 'sensor' && user.org !== batch.currentOwnerOrg) {
        throw apiError(403, 'ERR_FORBIDDEN', `${user.org} does not hold batch ${batch.batchId}`)
      }
      if (batch.status === 'RECALLED') throw badState(`batch ${batch.batchId} is RECALLED, no more readings`)
      const shortId = txId.slice(0, 8).toUpperCase()
      const reading = {
        docType: 'temperatureReading', readingId: `TR-${shortId}`, ...input,
        measuredAt: new Date(input.measuredAt).toISOString().replace(/\.\d+Z$/, 'Z'),
        outOfRange: input.temperatureC < batch.storageMinC || input.temperatureC > batch.storageMaxC,
        recordedAt: now(), txId,
      }
      readings.push(reading)
      let alert = null
      if (reading.outOfRange) {
        alert = {
          docType: 'alert', alertId: `AL-${shortId}`, batchId: batch.batchId, alertType: 'TEMPERATURE_EXCURSION',
          readingId: reading.readingId, temperatureC: reading.temperatureC, allowedMinC: batch.storageMinC,
          allowedMaxC: batch.storageMaxC, reason: '', timestamp: reading.recordedAt, txId,
        }
        alerts.push(alert)
        batch.excursionCount += 1
        if (batch.excursionCount >= MAX_EXCURSIONS) batch.status = 'COMPROMISED'
        batch.updatedAt = reading.recordedAt
      }
      return { reading, alert, batchStatus: batch.status }
    },

    GetTemperatureReadings(_user, _txId, id) {
      getBatch(id)
      return readings.filter((r) => r.batchId === id).sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
    },

    GetAlerts: (_user, _txId, id) => alerts.filter((a) => !id || a.batchId === id).reverse(),

    GetBatchHistory(_user, _txId, id) {
      getBatch(id)
      const lines = events.filter((e) => e.batchId === id).map(({ batchId, ...line }) => line)
      for (const r of readings.filter((x) => x.batchId === id)) {
        lines.push({
          type: 'TEMPERATURE_READING', timestamp: r.recordedAt, actor: r.sensorId, org: '', txId: r.txId,
          data: { readingId: r.readingId, temperatureC: r.temperatureC, outOfRange: r.outOfRange, measuredAt: r.measuredAt, location: r.location },
        })
        const a = alerts.find((x) => x.readingId === r.readingId)
        if (a) {
          lines.push({
            type: 'TEMPERATURE_ALERT', timestamp: a.timestamp, actor: '', org: '', txId: a.txId,
            data: { alertId: a.alertId, readingId: a.readingId, temperatureC: a.temperatureC, allowedMinC: a.allowedMinC, allowedMaxC: a.allowedMaxC },
          })
        }
      }
      lines.sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      return { batchId: id, events: lines }
    },
  }

  function call(user, fn, args) {
    if (!functions[fn]) throw apiError(502, 'ERR_UPSTREAM', `${fn} is not simulated by the fake blockchain`)
    const txId = randomBytes(32).toString('hex')
    // Copie, comme une vraie reponse reseau : personne ne modifie la "blockchain" par accident.
    return { result: structuredClone(functions[fn](user, txId, ...args)), txId }
  }

  return {
    evaluate: async (user, fn, ...args) => call(user, fn, args).result,
    submit: async (user, fn, ...args) => call(user, fn, args),
    ping: async () => {},
  }
}
