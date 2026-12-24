// Vie d'un lot : creer, chercher, certifier, expedier, recevoir, rappeler.
// Pas de regle metier ici : c'est le chaincode (contract/batch.go) qui decide.
import { Router } from 'express'
import { checkBatchId, invalid, optionalText, pageParams } from '../middleware/validate.js'

const READERS = ['manufacturer', 'distributor', 'pharmacy', 'regulator']
const STATUSES = ['CREATED', 'CERTIFIED', 'IN_TRANSIT', 'IN_STOCK', 'COMPROMISED', 'RECALLED']
const RECIPIENTS = ['DistributorMSP', 'PharmacyMSP']

const isText = (value) => typeof value === 'string' && value.trim() !== '' && value.length <= 200
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
// Refuse aussi les dates impossibles, comme 2026-02-31.
const isDay = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value)

function checkNewBatch(body) {
  const { batchId, gtin, drugName, lotNumber, quantity, manufactureDate, expiryDate, storageMinC, storageMaxC } = body || {}
  checkBatchId(batchId)
  if (typeof gtin !== 'string' || !/^\d{8,14}$/.test(gtin)) throw invalid('gtin must contain 8 to 14 digits')
  if (!isText(drugName) || !isText(lotNumber)) throw invalid('drugName and lotNumber are required')
  if (!Number.isInteger(quantity) || quantity < 1) throw invalid('quantity must be a whole number, at least 1')
  if (!isDay(manufactureDate) || !isDay(expiryDate)) throw invalid('manufactureDate and expiryDate must look like 2026-11-20')
  if (expiryDate <= manufactureDate) throw invalid('expiryDate must be after manufactureDate')
  if (!isNumber(storageMinC) || !isNumber(storageMaxC)) throw invalid('storageMinC and storageMaxC must be numbers')
  if (storageMinC >= storageMaxC) throw invalid('storageMinC must be lower than storageMaxC')
  // On ne transmet que ces champs : un "status" ajoute par l'utilisateur est ignore.
  return { batchId, gtin, drugName, lotNumber, quantity, manufactureDate, expiryDate, storageMinC, storageMaxC }
}

export function batchesRouter({ fabric, auth }) {
  const router = Router()

  // Ecrit sur la blockchain et renvoie { batch, txId }.
  async function submit(req, res, status, fn, ...args) {
    const { result, txId } = await fabric.submit(req.user, fn, ...args)
    res.status(status).json({ batch: result, txId })
  }

  router.post('/batches', auth.requireRole('manufacturer'), async (req, res) => {
    await submit(req, res, 201, 'CreateBatch', JSON.stringify(checkNewBatch(req.body)))
  })

  router.get('/batches', auth.requireRole(...READERS), async (req, res) => {
    const { status, ownerOrg, q } = req.query
    if (status !== undefined && !STATUSES.includes(status)) throw invalid(`status must be one of ${STATUSES.join(', ')}`)
    const filter = {
      status, ownerOrg: optionalText(ownerOrg, 'ownerOrg'), q: optionalText(q, 'q'), ...pageParams(req.query),
    }
    res.json(await fabric.evaluate(req.user, 'QueryBatches', JSON.stringify(filter)))
  })

  router.get('/batches/:batchId', auth.requireRole(...READERS), async (req, res) => {
    res.json(await fabric.evaluate(req.user, 'GetBatch', checkBatchId(req.params.batchId)))
  })

  router.post('/batches/:batchId/certify', auth.requireRole('regulator'), async (req, res) => {
    await submit(req, res, 200, 'CertifyBatch', checkBatchId(req.params.batchId))
  })

  router.post('/batches/:batchId/ship', auth.requireRole('manufacturer', 'distributor'), async (req, res) => {
    const { toOrg, location, notes } = req.body || {}
    if (!RECIPIENTS.includes(toOrg)) throw invalid(`toOrg must be ${RECIPIENTS.join(' or ')}`)
    await submit(req, res, 200, 'ShipBatch', checkBatchId(req.params.batchId), toOrg,
      optionalText(location, 'location'), optionalText(notes, 'notes'))
  })

  router.post('/batches/:batchId/receive', auth.requireRole('distributor', 'pharmacy'), async (req, res) => {
    const { location, notes } = req.body || {}
    await submit(req, res, 200, 'ReceiveBatch', checkBatchId(req.params.batchId),
      optionalText(location, 'location'), optionalText(notes, 'notes'))
  })

  router.post('/batches/:batchId/recall', auth.requireRole('regulator'), async (req, res) => {
    const reason = optionalText(req.body?.reason, 'reason')
    if (!reason.trim()) throw invalid('reason is required')
    await submit(req, res, 200, 'RecallBatch', checkBatchId(req.params.batchId), reason)
  })

  return router
}
