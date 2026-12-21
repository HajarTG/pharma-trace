// GET /batches/:batchId/verify: authenticity verdict (Person 3).
//
// Mount in src/app.js (Person 2):
//   app.use('/api/v1', verificationRouter({ fabric, ipfs, auth }))
import express from 'express'
import { asyncHandler } from '../utils/httpError.js'
import { verifyBatchFull } from '../services/verify.js'

export function verificationRouter({ fabric, ipfs, auth }) {
  const router = express.Router()
  router.get(
    '/batches/:batchId/verify',
    auth.requireRole('manufacturer', 'distributor', 'pharmacy', 'regulator'),
    asyncHandler(async (req, res) => {
      // Always 200 when the check ran, also for NOT_FOUND (a valid answer: possible counterfeit).
      res.json(await verifyBatchFull({ fabric, ipfs, user: req.user, batchId: req.params.batchId }))
    }),
  )
  return router
}
