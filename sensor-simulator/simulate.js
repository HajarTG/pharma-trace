// Faux capteur de temperature. Il se connecte en sensor1 et envoie des mesures a l'API.
//   node simulate.js                                      5 mesures normales
//   node simulate.js --profile excursion                  la clim tombe en panne
//   node simulate.js --batch BATCH-2026-0002 --count 10 --interval 2
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const envFile = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)
const env = process.env

const { values: options } = parseArgs({
  options: {
    batch: { type: 'string', default: 'BATCH-2026-0001' },
    profile: { type: 'string', default: 'normal' },
    count: { type: 'string', default: '5' },
    interval: { type: 'string', default: env.SIM_INTERVAL_SECONDS || '10' },
  },
})
const count = Number(options.count)
const interval = Number(options.interval)
const apiUrl = env.SIM_API_URL || 'http://localhost:4000/api/v1'

// Chaque profil donne la temperature de la mesure numero i.
const PROFILES = {
  // Entre 4 et 6 C : toujours dans les limites 2-8 C.
  normal: () => 4 + Math.random() * 2,
  // Normal au debut, puis 11.2 C sur la derniere mesure (scenario 2).
  excursion: (i) => (i === count - 1 ? 11.2 : 4 + Math.random() * 2),
}

async function post(path, body, token) {
  const res = await fetch(apiUrl + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error(`API injoignable sur ${apiUrl}. Est-elle lancee (npm run dev dans backend/) ?`)
  })
  const data = await res.json()
  if (!res.ok) throw new Error(`${res.status} ${data.error?.code} : ${data.error?.message}`)
  return data
}

async function main() {
  if (!PROFILES[options.profile]) throw new Error('--profile doit etre "normal" ou "excursion"')
  if (!Number.isInteger(count) || count < 1) throw new Error('--count doit etre un entier positif')
  if (!(interval >= 0)) throw new Error('--interval doit etre un nombre de secondes')

  const { token } = await post('/auth/login', {
    username: env.SIM_USERNAME || 'sensor1',
    password: env.SIM_PASSWORD || env.SEED_PASSWORD_SENSOR1 || '',
  })
  console.log(`Connecte. Lot ${options.batch}, profil "${options.profile}", ${count} mesures.`)

  for (let i = 0; i < count; i++) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, interval * 1000))
    const temperatureC = Number(PROFILES[options.profile](i).toFixed(1))
    const { alert, batchStatus } = await post(`/batches/${options.batch}/temperature`, {
      sensorId: 'SENSOR-01',
      temperatureC,
      humidityPct: Number((40 + Math.random() * 10).toFixed(1)),
      measuredAt: new Date().toISOString(),
      location: 'Truck 12',
    }, token)
    console.log(`${i + 1}/${count}  ${temperatureC} C  ${alert ? 'ALERTE' : 'ok'}  -> lot ${batchStatus}`)
  }
}

main().catch((err) => {
  console.error(`Erreur : ${err.message}`)
  process.exitCode = 1
})
