// In-memory stand-in for Person 2's Fabric service, with just enough chaincode behaviour for the API tests.
import { HttpError } from '../../src/utils/httpError.js'

export function createFakeFabric() {
  const batches = new Map()
  const docs = new Map()
  let counter = 0

  const needBatch = (id) => {
    if (!batches.has(id)) throw new HttpError(404, 'ERR_NOT_FOUND', `Batch ${id} does not exist`)
    return batches.get(id)
  }

  const fabric = {
    batches,
    docs,
    calls: [],
    addBatch(partial = {}) {
      const b = { batchId: 'BATCH-2026-0001', status: 'IN_STOCK', currentOwnerOrg: 'PharmacyMSP', certified: true, excursionCount: 0, ...partial }
      batches.set(b.batchId, b)
      docs.set(b.batchId, docs.get(b.batchId) || [])
      return b
    },
    async evaluate(user, fn, ...args) {
      fabric.calls.push(['evaluate', fn, ...args])
      const [batchId] = args
      switch (fn) {
        case 'GetBatch':
          return needBatch(batchId)
        case 'GetDocuments':
          needBatch(batchId)
          return docs.get(batchId)
        case 'VerifyBatch': {
          const b = batches.get(batchId)
          if (!b) return { batchId, verdict: 'NOT_FOUND', reasons: [], summary: {} }
          const reasons = []
          if (b.status === 'RECALLED') reasons.push('RECALLED')
          if (b.status === 'COMPROMISED') reasons.push('TEMPERATURE_EXCURSION')
          if (!b.certified) reasons.push('NOT_CERTIFIED')
          const verdict = b.status === 'RECALLED' ? 'RECALLED' : b.status === 'COMPROMISED' ? 'COMPROMISED' : reasons.length ? 'SUSPICIOUS' : 'AUTHENTIC'
          return {
            batchId,
            verdict,
            reasons,
            summary: { status: b.status, currentOwnerOrg: b.currentOwnerOrg, certified: b.certified, excursionCount: b.excursionCount, expired: false },
          }
        }
        default:
          throw new Error(`fake fabric: unknown evaluate ${fn}`)
      }
    },
    async submit(user, fn, json) {
      fabric.calls.push(['submit', fn, json])
      if (fn !== 'AddDocument') throw new Error(`fake fabric: unknown submit ${fn}`)
      if (!['ManufacturerMSP', 'RegulatorMSP'].includes(user.org)) throw new HttpError(403, 'ERR_FORBIDDEN', 'Only the manufacturer or the regulator can add documents')
      const input = JSON.parse(json)
      needBatch(input.batchId)
      counter += 1
      const doc = { docType: 'document', docId: `DOC-${String(counter).padStart(4, '0')}`, ...input, uploadedBy: user.username, uploadedByOrg: user.org, uploadedAt: '2026-12-14T09:10:00Z' }
      docs.get(input.batchId).push(doc)
      return { result: doc, txId: `tx${counter}`.padEnd(64, 'a') }
    },
  }
  return fabric
}
