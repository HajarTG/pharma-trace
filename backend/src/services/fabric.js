// Le pont entre l'API et la blockchain.
//   evaluate(user, fonction, ...args) : lire   -> renvoie le JSON deja converti
//   submit(user, fonction, ...args)   : ecrire -> renvoie { result, txId }
import { createPrivateKey } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import * as grpc from '@grpc/grpc-js'
import { connect, signers, StatusCode } from '@hyperledger/fabric-gateway'
import { apiError } from '../middleware/errors.js'

const HTTP_STATUS = {
  ERR_VALIDATION: 400,
  ERR_FORBIDDEN: 403,
  ERR_NOT_FOUND: 404,
  ERR_ALREADY_EXISTS: 409,
  ERR_INVALID_STATE: 409,
}
const MAX_TRIES = 3

// Transforme une erreur Fabric en erreur HTTP. Le chaincode ecrit ses erreurs
// "ERR_XXX: message" et Fabric les cache dans err.message ou err.details.
export function toHttpError(err) {
  if (err?.status) return err
  const details = Array.isArray(err?.details) ? err.details.map((d) => d.message) : []
  for (const text of [...details, String(err?.message)]) {
    const match = /(ERR_[A-Z_]+): ?(.*)/.exec(text)
    if (match && HTTP_STATUS[match[1]]) return apiError(HTTP_STATUS[match[1]], match[1], match[2])
  }
  console.error('Erreur Fabric :', err)
  return apiError(502, 'ERR_UPSTREAM', 'The blockchain network is not available')
}

const parse = (bytes) => {
  const text = Buffer.from(bytes).toString('utf8')
  return text ? JSON.parse(text) : null
}

// Fichiers attendus dans wallet/ (a fournir avec la Personne 1) :
//   wallet/<utilisateur>/cert.pem et key.pem    l'identite de chaque utilisateur
//   wallet/tls/<OrgMSP>.pem                     le certificat TLS de chaque organisation
export function createFabricService({ channel, chaincode, walletPath, peers }) {
  const clients = new Map() // une connexion reseau par organisation
  const contracts = new Map() // une identite Fabric par utilisateur

  async function openClient(org) {
    if (!peers[org]) throw new Error(`Aucun peer configure pour ${org}`)
    const rootCert = await readFile(path.join(walletPath, 'tls', `${org}.pem`))
    return new grpc.Client(peers[org], grpc.credentials.createSsl(rootCert))
  }

  async function openContract(user) {
    const folder = path.join(walletPath, user.username)
    const [client, credentials, key] = await Promise.all([
      cached(clients, user.org, () => openClient(user.org)),
      readFile(path.join(folder, 'cert.pem')),
      readFile(path.join(folder, 'key.pem')),
    ])
    const gateway = connect({
      client,
      identity: { mspId: user.org, credentials },
      signer: signers.newPrivateKeySigner(createPrivateKey(key)),
      evaluateOptions: () => ({ deadline: Date.now() + 5_000 }),
      endorseOptions: () => ({ deadline: Date.now() + 15_000 }),
      submitOptions: () => ({ deadline: Date.now() + 5_000 }),
      commitStatusOptions: () => ({ deadline: Date.now() + 60_000 }),
    })
    return gateway.getNetwork(channel).getContract(chaincode)
  }

  const contractOf = (user) => cached(contracts, user.username, () => openContract(user))

  return {
    async evaluate(user, fn, ...args) {
      try {
        const contract = await contractOf(user)
        return parse(await contract.evaluateTransaction(fn, ...args))
      } catch (err) {
        throw toHttpError(err)
      }
    },

    async submit(user, fn, ...args) {
      try {
        const contract = await contractOf(user)
        for (let attempt = 1; ; attempt++) {
          const tx = await contract.submitAsync(fn, { arguments: args })
          const status = await tx.getStatus() // attend que la transaction soit dans un bloc
          if (status.successful) return { result: parse(tx.getResult()), txId: tx.getTransactionId() }

          // Deux transactions ont modifie le meme lot en meme temps : Fabric en
          // refuse une, rien n'a ete ecrit, on peut donc recommencer.
          const conflict = status.code === StatusCode.MVCC_READ_CONFLICT
          if (conflict && attempt < MAX_TRIES) continue
          if (conflict) throw apiError(409, 'ERR_INVALID_STATE', 'The batch is being modified, try again')
          throw new Error(`Transaction ${status.transactionId} refusee, code ${status.code}`)
        }
      } catch (err) {
        throw toHttpError(err)
      }
    },

    // Utilise par /health : le peer du fabricant repond-il ?
    async ping() {
      const client = await cached(clients, 'ManufacturerMSP', () => openClient('ManufacturerMSP'))
      await new Promise((resolve, reject) => {
        client.waitForReady(Date.now() + 2_000, (err) => (err ? reject(err) : resolve()))
      })
    },
  }
}

// Garde le resultat pour la prochaine fois ; oublie-le s'il a echoue, pour pouvoir reessayer.
function cached(map, key, create) {
  if (!map.has(key)) {
    const promise = create()
    map.set(key, promise)
    promise.catch(() => map.delete(key))
  }
  return map.get(key)
}
