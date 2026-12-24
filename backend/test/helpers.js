// Outils de test : demarre l'API avec la fausse blockchain.
import { after, before, beforeEach } from 'node:test'
import { createApp } from '../src/app.js'
import { loadConfig } from '../src/config/index.js'
import { createFakeFabric } from '../src/services/fabric.fake.js'

const env = { JWT_SECRET: 'un-secret-de-test-assez-long', FABRIC_MODE: 'fake' }
for (const u of ['MANUFACTURER1', 'DISTRIBUTOR1', 'PHARMACY1', 'REGULATOR1', 'SENSOR1']) env[`SEED_PASSWORD_${u}`] = 'test-pass'

export function startApi() {
  let fake, server, base
  // Objet relais, pour repartir d'une blockchain neuve a chaque test.
  const fabric = {
    evaluate: (...a) => fake.evaluate(...a),
    submit: (...a) => fake.submit(...a),
    ping: () => fake.ping(),
  }
  before(async () => {
    const app = await createApp({ config: loadConfig(env), fabric })
    await new Promise((resolve) => { server = app.listen(0, resolve) })
    base = `http://127.0.0.1:${server.address().port}/api/v1`
  })
  beforeEach(() => { fake = createFakeFabric() })
  after(() => server.close())

  async function call(method, url, { token, body, raw } = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      body: raw ?? (body && JSON.stringify(body)),
    })
    return { status: res.status, body: await res.json() }
  }
  const login = async (username) =>
    (await call('POST', '/auth/login', { body: { username, password: 'test-pass' } })).body.token
  return { call, login, fabric }
}
