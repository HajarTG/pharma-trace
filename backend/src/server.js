// Point de depart : lit la configuration, choisit la blockchain, ouvre le port.
import { createApp } from './app.js'
import { loadConfig } from './config/index.js'

try {
  const config = loadConfig()
  let fabric
  if (config.fabric.mode === 'fake') {
    fabric = (await import('./services/fabric.fake.js')).createFakeFabric()
    console.warn('[fabric] MODE FAUX : donnees en memoire, aucune vraie blockchain')
  } else {
    fabric = (await import('./services/fabric.js')).createFabricService(config.fabric)
  }
  const app = await createApp({ config, fabric })
  app.listen(config.port, (err) => {
    if (err) {
      console.error(`Impossible d'ouvrir le port ${config.port} : ${err.message}`)
      process.exit(1)
    }
    console.log(`API prete : http://localhost:${config.port}/api/v1/health`)
  })
} catch (err) {
  console.error(`Demarrage impossible : ${err.message}`)
  process.exit(1)
}
