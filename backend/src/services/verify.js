// Hash checks and the final authenticity verdict (Person 3).
//
// The chaincode VerifyBatch answers the on-chain questions (registered, recalled, compromised, certified,
// expired, custody). This module adds what needs IPFS: recompute the SHA-256 of each stored document and compare it
// with the hash on the blockchain. Trust comes from the blockchain, never from IPFS.
//
// It needs from Person 2's Fabric service (src/services/fabric.js):
//   fabric.evaluate(user, fnName, ...args) -> Promise<parsed JSON>
import crypto from 'node:crypto'
import { HttpError, SAFE_ID } from '../utils/httpError.js'

export const sha256Hex = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')

/** Compares a file (Buffer) with the metadata of a document record. Returns the DocumentCheck of the API. */
export function checkBuffer(doc, buffer, now = new Date()) {
  const computed = sha256Hex(buffer)
  return {
    docId: doc.docId,
    cid: doc.cid,
    onChainSha256: doc.sha256,
    computedSha256: computed,
    valid: computed === String(doc.sha256).toLowerCase(),
    checkedAt: now.toISOString(),
  }
}

export async function checkDocumentOnIpfs(ipfs, doc, now = new Date()) {
  return checkBuffer(doc, await ipfs.cat(doc.cid), now)
}

const isNotFound = (err) => err?.code === 'ERR_NOT_FOUND' || err?.status === 404 || /ERR_NOT_FOUND/.test(err?.message || '')

export function notFoundVerdict(batchId, now = new Date()) {
  return {
    batchId,
    verdict: 'NOT_FOUND',
    reasons: [],
    summary: { documentsVerified: 0, documentsTotal: 0 },
    checkedAt: now.toISOString(),
  }
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return results
}

/**
 * Full verdict for GET /batches/:batchId/verify.
 * Priority: NOT_FOUND > RECALLED > COMPROMISED > SUSPICIOUS > AUTHENTIC. This function can only downgrade
 * AUTHENTIC to SUSPICIOUS (document mismatch); it never upgrades a verdict of the chaincode.
 */
export async function verifyBatchFull({ fabric, ipfs, user, batchId, now = () => new Date(), concurrency = 4 }) {
  // An ID that cannot exist is simply "not found" (a counterfeit QR code can contain any text).
  if (!SAFE_ID.test(String(batchId))) return notFoundVerdict(String(batchId).slice(0, 64), now())

  let chain
  try {
    chain = await fabric.evaluate(user, 'VerifyBatch', batchId)
  } catch (err) {
    if (isNotFound(err)) return notFoundVerdict(batchId, now())
    throw err
  }
  if (chain.verdict === 'NOT_FOUND') return notFoundVerdict(batchId, now())

  const docs = (await fabric.evaluate(user, 'GetDocuments', batchId)) || []
  const finalAlready = chain.verdict === 'RECALLED' || chain.verdict === 'COMPROMISED'

  let checks = []
  try {
    checks = await mapLimit(docs, concurrency, (doc) => checkDocumentOnIpfs(ipfs, doc, now()))
  } catch (err) {
    // The batch is already recalled or compromised: that answer must not be blocked by an IPFS outage.
    if (!(finalAlready && err instanceof HttpError && err.status === 502)) throw err
  }

  const reasons = [...(chain.reasons || [])]
  const mismatch = checks.some((c) => !c.valid)
  if (mismatch && !reasons.includes('DOCUMENT_HASH_MISMATCH')) reasons.push('DOCUMENT_HASH_MISMATCH')

  return {
    batchId,
    verdict: mismatch && chain.verdict === 'AUTHENTIC' ? 'SUSPICIOUS' : chain.verdict,
    reasons,
    summary: {
      ...chain.summary,
      documentsTotal: docs.length,
      documentsVerified: checks.filter((c) => c.valid).length,
    },
    checkedAt: now().toISOString(),
  }
}
