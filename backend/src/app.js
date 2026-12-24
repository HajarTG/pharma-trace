// Assemble l'API : securite, routes des trois personnes, gestion des erreurs.
import { existsSync } from 'node:fs'
import cors from 'cors'
import express from 'express'
import { createAuth } from './middleware/auth.js'
import { errorHandler, notFoundHandler } from './middleware/errors.js'
import { authRouter } from './routes/auth.js'
import { batchesRouter } from './routes/batches.js'
import { monitoringRouter } from './routes/monitoring.js'

// Les fichiers de la Personne 3 n'existent pas encore. On les charge s'ils sont
// la, sinon on continue sans eux : rien a modifier quand ils arrivent.
async function optional(file) {
  const url = new URL(file, import.meta.url)
  if (existsSync(url)) return import(url)
  console.warn(`[app] ${file} absent : cette partie de l'API est desactivee`)
  return null
}

export async function createApp({ config, fabric }) {
  const auth = createAuth(config)
  const ipfsModule = await optional('./services/ipfs.js') // services et routes de la Personne 3
  const documents = await optional('./routes/documents.js')
  const verification = await optional('./routes/verification.js')
  const ipfs = ipfsModule ? ipfsModule.createIpfsClient({ apiUrl: config.ipfsApiUrl }) : null

  const app = express()
  app.disable('x-powered-by')
  app.use(cors({ origin: config.corsOrigin }))
  app.use(express.json({ limit: '100kb' }))

  const api = '/api/v1'
  app.use(api, authRouter({ auth }))
  app.use(api, monitoringRouter({ fabric, ipfs, auth }))
  app.use(api, batchesRouter({ fabric, auth }))
  if (documents) {
    app.use(api, documents.documentsRouter({
      fabric, ipfs, auth, maxUploadBytes: config.maxUploadBytes, demoMode: config.demoMode,
    }))
  }
  if (verification) app.use(api, verification.verificationRouter({ fabric, ipfs, auth }))

  // Toujours en dernier.
  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
