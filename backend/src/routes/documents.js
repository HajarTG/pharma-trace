// Document routes (Person 3): upload, list, download, integrity check.
//
// Mount in src/app.js (Person 2):
//   app.use('/api/v1', documentsRouter({ fabric, ipfs, auth, maxUploadBytes, demoMode }))
//
// Dependencies (injected, so this file never imports Person 2's code):
//   fabric.evaluate(user, fn, ...args) -> Promise<parsed JSON>
//   fabric.submit(user, fn, ...args)   -> Promise<{ result: parsed JSON, txId: string }>
//   auth.requireRole(...roles)         -> Express middleware (needs req.user set by the JWT middleware)
//   ipfs                                -> createIpfsClient() from services/ipfs.js
import express from 'express'
import multer from 'multer'
import { SAFE_ID, asyncHandler, badRequest, notFound, paginate } from '../utils/httpError.js'
import { checkBuffer, checkDocumentOnIpfs, sha256Hex } from '../services/verify.js'

const ALL_ROLES = ['manufacturer', 'distributor', 'pharmacy', 'regulator']
const DOCUMENT_TYPES = ['CERTIFICATE_OF_ANALYSIS', 'GMP_CERTIFICATE', 'REGULATORY_APPROVAL', 'SHIPPING_DOCUMENT', 'OTHER']

// The type is decided by the file extension, never by what the client claims, then the first bytes must agree.
const FILE_TYPES = {
  pdf: { mime: 'application/pdf', inline: true, magic: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  png: { mime: 'image/png', inline: true, magic: (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) },
  jpg: { mime: 'image/jpeg', inline: true, magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', inline: true, magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', inline: false, magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
  txt: { mime: 'text/plain', inline: false, magic: (b) => !b.includes(0) },
  csv: { mime: 'text/csv', inline: false, magic: (b) => !b.includes(0) },
}

export function cleanFilename(name) {
  // multer reads the multipart header as latin1: restore the UTF-8 name.
  const utf8 = Buffer.from(String(name || ''), 'latin1').toString('utf8')
  const base = (utf8.includes('\uFFFD') ? String(name) : utf8).split(/[\\/]/).pop()
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f"]/g, '').trim().slice(0, 200)
}

const extensionOf = (filename) => (filename.includes('.') ? filename.split('.').pop().toLowerCase() : '')

function contentDisposition(kind, filename) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/[\\"]/g, '_')
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

function flipFirstHexDigit(hex) {
  return (hex[0] === '0' ? '1' : '0') + hex.slice(1)
}

export function documentsRouter({ fabric, ipfs, auth, maxUploadBytes = 10 * 1024 * 1024, demoMode = false }) {
  const router = express.Router()
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxUploadBytes, files: 1, fields: 5 } })

  // Turns multer errors into the API error format.
  const single = (field) => (req, res, next) =>
    upload.single(field)(req, res, (err) => {
      if (!err) return next()
      if (err.code === 'LIMIT_FILE_SIZE') return next(badRequest(`The file is larger than ${Math.round(maxUploadBytes / 1024 / 1024)} MB`))
      return next(badRequest(`Upload failed: ${err.message}`))
    })

  const batchIdParam = (req) => {
    const { batchId } = req.params
    if (!SAFE_ID.test(batchId)) throw notFound('Batch not found')
    return batchId
  }

  async function findDocument(req, batchId) {
    const docs = (await fabric.evaluate(req.user, 'GetDocuments', batchId)) || []
    const doc = docs.find((d) => d.docId === req.params.docId)
    if (!doc) throw notFound('Document not found', { docId: req.params.docId })
    return doc
  }

  // ---- upload: hash, store on IPFS, record CID + SHA-256 on the blockchain ----
  router.post(
    '/batches/:batchId/documents',
    auth.requireRole('manufacturer', 'regulator'),
    single('file'),
    asyncHandler(async (req, res) => {
      const batchId = batchIdParam(req)
      const { documentType } = req.body || {}
      if (!DOCUMENT_TYPES.includes(documentType)) throw badRequest('documentType is missing or unknown', { allowed: DOCUMENT_TYPES })
      if (!req.file) throw badRequest('Send the file in the "file" field (multipart/form-data)')
      if (req.file.size === 0) throw badRequest('The file is empty')

      const filename = cleanFilename(req.file.originalname)
      const type = FILE_TYPES[extensionOf(filename)]
      if (!filename || !type) throw badRequest('This file type is not accepted', { allowed: Object.keys(FILE_TYPES) })
      if (!type.magic(req.file.buffer)) throw badRequest('The content of the file does not match its extension')

      // The batch must exist before anything is stored on IPFS (404 otherwise, nothing is left behind).
      await fabric.evaluate(req.user, 'GetBatch', batchId)

      let sha256 = sha256Hex(req.file.buffer)
      // Demo scenario 4 only: DEMO_MODE=true and the header X-Demo-Tamper: true record a wrong hash on purpose.
      if (demoMode && req.get('x-demo-tamper') === 'true') sha256 = flipFirstHexDigit(sha256)

      const { cid } = await ipfs.add(req.file.buffer, filename)
      const payload = { batchId, documentType, filename, mimeType: type.mime, sizeBytes: req.file.size, cid, sha256 }
      const { result, txId } = await fabric.submit(req.user, 'AddDocument', JSON.stringify(payload))
      res.status(201).json({ document: result, txId })
    }),
  )

  // ---- list ----
  router.get(
    '/batches/:batchId/documents',
    auth.requireRole(...ALL_ROLES),
    asyncHandler(async (req, res) => {
      const batchId = batchIdParam(req)
      const docs = (await fabric.evaluate(req.user, 'GetDocuments', batchId)) || []
      res.json(paginate(docs, req.query))
    }),
  )

  // ---- download from IPFS ----
  router.get(
    '/batches/:batchId/documents/:docId/file',
    auth.requireRole(...ALL_ROLES),
    asyncHandler(async (req, res) => {
      const batchId = batchIdParam(req)
      const doc = await findDocument(req, batchId)
      const buffer = await ipfs.cat(doc.cid)
      const check = checkBuffer(doc, buffer)
      const type = FILE_TYPES[extensionOf(doc.filename)]
      res.set({
        'Content-Type': type?.mime || 'application/octet-stream',
        'Content-Disposition': contentDisposition(type?.inline ? 'inline' : 'attachment', doc.filename),
        'X-Content-Type-Options': 'nosniff',
        'X-Document-Integrity': check.valid ? 'valid' : 'invalid',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'Cache-Control': 'private, no-store',
      })
      res.send(buffer)
    }),
  )

  // ---- integrity check: stored file vs on-chain hash ----
  router.get(
    '/batches/:batchId/documents/:docId/verify',
    auth.requireRole(...ALL_ROLES),
    asyncHandler(async (req, res) => {
      const batchId = batchIdParam(req)
      const doc = await findDocument(req, batchId)
      res.json(await checkDocumentOnIpfs(ipfs, doc))
    }),
  )

  // ---- integrity check: a copy of the file that the user holds vs on-chain hash (nothing is stored) ----
  router.post(
    '/batches/:batchId/documents/:docId/verify',
    auth.requireRole(...ALL_ROLES),
    single('file'),
    asyncHandler(async (req, res) => {
      const batchId = batchIdParam(req)
      if (!req.file) throw badRequest('Send the file in the "file" field (multipart/form-data)')
      const doc = await findDocument(req, batchId)
      res.json(checkBuffer(doc, req.file.buffer))
    }),
  )

  return router
}
