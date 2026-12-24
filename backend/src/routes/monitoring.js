// Chaine du froid : /health, temperatures, alertes, historique.
// Pas de regle metier ici : c'est le chaincode qui decide si un lot est compromis.
import { Router } from 'express'
import { checkBatchId, invalid, optionalText, pageParams } from '../middleware/validate.js'

const READERS = ['manufacturer', 'distributor', 'pharmacy', 'regulator']
const WRITERS = ['sensor', 'manufacturer', 'distributor', 'pharmacy']
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

const isDate = (value) => typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value))
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

function checkReading(body) {
  const { sensorId, temperatureC, humidityPct, measuredAt, location } = body || {}
  if (typeof sensorId !== 'string' || !sensorId.trim()) throw invalid('sensorId is required')
  if (!isNumber(temperatureC)) throw invalid('temperatureC must be a number')
  if (temperatureC < -273.15 || temperatureC > 200) throw invalid('temperatureC is not a realistic value')
  if (humidityPct != null && (!isNumber(humidityPct) || humidityPct < 0 || humidityPct > 100)) {
    throw invalid('humidityPct must be between 0 and 100')
  }
  if (!isDate(measuredAt)) throw invalid('measuredAt must be an ISO 8601 date')
  return { sensorId, temperatureC, humidityPct: humidityPct ?? undefined, measuredAt, location: optionalText(location, 'location') }
}

// Filtre optionnel de date (?from=, ?to=, ?since=), en millisecondes.
function dateParam(query, name, fallback) {
  if (query[name] === undefined) return fallback
  if (!isDate(query[name])) throw invalid(`${name} must be an ISO 8601 date`)
  return Date.parse(query[name])
}

// Decoupe une liste en pages : { items, total, limit, offset }.
function page(items, query) {
  const { limit, offset } = pageParams(query)
  return { items: items.slice(offset, offset + limit), total: items.length, limit, offset }
}

export function monitoringRouter({ fabric, ipfs, auth }) {
  const router = Router()

  router.get('/health', async (_req, res) => {
    const check = async (service) => {
      try {
        // Fabric leve une erreur en cas de panne, IPFS renvoie false.
        return (await service.ping()) === false ? 'down' : 'ok'
      } catch {
        return 'down'
      }
    }
    // ipfs vaut null tant que la partie de la Personne 3 n'est pas la -> "down".
    const [fabricStatus, ipfsStatus] = await Promise.all([check(fabric), check(ipfs)])
    res.json({ api: 'ok', fabric: fabricStatus, ipfs: ipfsStatus })
  })

  router.post('/batches/:batchId/temperature', auth.requireRole(...WRITERS), async (req, res) => {
    const reading = { batchId: checkBatchId(req.params.batchId), ...checkReading(req.body) }
    const { result, txId } = await fabric.submit(req.user, 'RecordTemperature', JSON.stringify(reading))
    res.status(201).json({ ...result, txId })
  })

  router.get('/batches/:batchId/temperature', auth.requireRole(...READERS), async (req, res) => {
    const from = dateParam(req.query, 'from', -Infinity)
    const to = dateParam(req.query, 'to', Infinity)
    const all = await fabric.evaluate(req.user, 'GetTemperatureReadings', checkBatchId(req.params.batchId))
    const kept = all.filter((r) => Date.parse(r.measuredAt) >= from && Date.parse(r.measuredAt) <= to)
    res.json(page(kept, req.query))
  })

  router.get('/batches/:batchId/history', auth.requireRole(...READERS), async (req, res) => {
    res.json(await fabric.evaluate(req.user, 'GetBatchHistory', checkBatchId(req.params.batchId)))
  })

  router.get('/alerts', auth.requireRole(...READERS), async (req, res) => {
    const batchId = req.query.batchId ? checkBatchId(req.query.batchId) : ''
    const since = dateParam(req.query, 'since', -Infinity)
    const all = await fabric.evaluate(req.user, 'GetAlerts', batchId)
    res.json(page(all.filter((a) => Date.parse(a.timestamp) >= since), req.query))
  })

  return router
}
