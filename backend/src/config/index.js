// Lit les reglages du fichier .env (a la racine du projet) et les verifie.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const envFile = path.resolve(backendDir, '../.env')

// Les 5 utilisateurs de demonstration (contracts/data-model.md). Pas d'inscription en v1.
const SEED_USERS = [
  { username: 'manufacturer1', role: 'manufacturer', org: 'ManufacturerMSP' },
  { username: 'distributor1', role: 'distributor', org: 'DistributorMSP' },
  { username: 'pharmacy1', role: 'pharmacy', org: 'PharmacyMSP' },
  { username: 'regulator1', role: 'regulator', org: 'RegulatorMSP' },
  { username: 'sensor1', role: 'sensor', org: 'ManufacturerMSP' },
]

export function loadConfig(env) {
  if (!env) {
    if (existsSync(envFile)) process.loadEnvFile(envFile)
    env = process.env
  }

  const jwtSecret = env.JWT_SECRET || ''
  if (jwtSecret.length < 16 || jwtSecret.startsWith('change-me')) {
    throw new Error('JWT_SECRET manquant ou trop simple : mets une longue phrase au hasard dans le fichier .env')
  }
  const fabricMode = env.FABRIC_MODE || 'real'
  if (!['real', 'fake'].includes(fabricMode)) throw new Error('FABRIC_MODE doit valoir "fake" ou "real"')

  return {
    port: Number(env.API_PORT || 4000),
    corsOrigin: env.CORS_ORIGIN || 'http://localhost:5173',
    jwtSecret,
    jwtExpiresIn: env.JWT_EXPIRES_IN || '8h',
    // Un utilisateur sans mot de passe dans .env ne peut pas se connecter.
    users: SEED_USERS.map((u) => ({ ...u, password: env[`SEED_PASSWORD_${u.username.toUpperCase()}`] || '' })),
    maxUploadBytes: Number(env.MAX_UPLOAD_MB || 10) * 1024 * 1024,
    demoMode: env.DEMO_MODE === 'true',
    ipfsApiUrl: env.IPFS_API_URL || 'http://localhost:5001',
    fabric: {
      mode: fabricMode,
      channel: env.FABRIC_CHANNEL || 'pharmachannel',
      chaincode: env.FABRIC_CHAINCODE || 'pharmatrace',
      walletPath: path.resolve(backendDir, env.FABRIC_WALLET_PATH || './wallet'),
      peers: {
        ManufacturerMSP: env.FABRIC_PEER_MANUFACTURER || 'localhost:7051',
        DistributorMSP: env.FABRIC_PEER_DISTRIBUTOR || 'localhost:9051',
        PharmacyMSP: env.FABRIC_PEER_PHARMACY || 'localhost:11051',
        RegulatorMSP: env.FABRIC_PEER_REGULATOR || 'localhost:13051',
      },
    },
  }
}
