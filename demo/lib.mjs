// Small helpers for the demo scenarios (Person 3). Node 18+, no dependencies.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

// Reads KEY=value lines of ../.env without overriding variables that are already set.
export function loadEnv(file = path.join(here, '..', '.env')) {
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
  }
}

// A tiny valid PDF. `label` makes each file different, so each has its own hash and CID.
export function samplePdf(label = 'certificate of analysis') {
  return Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] >>\nendobj\n% ${label}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`)
}

export class ApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.tokens = {}
  }

  async login(username) {
    const password = process.env[`SEED_PASSWORD_${username.toUpperCase()}`] ?? ''
    const res = await this.raw('POST', '/auth/login', { body: { username, password } })
    if (res.status !== 200) throw new Error(`Login of ${username} failed (HTTP ${res.status}). Check SEED_PASSWORD_${username.toUpperCase()} in .env`)
    this.tokens[username] = res.body.token
    return res.body.user
  }

  async raw(method, p, { body, form, headers = {}, as = 'json', as_user } = {}) {
    const h = { ...headers }
    const token = as_user ? this.tokens[as_user] : undefined
    if (token) h.Authorization = `Bearer ${token}`
    let payload
    if (form) payload = form
    else if (body !== undefined) {
      h['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }
    const res = await fetch(this.baseUrl + p, { method, headers: h, body: payload })
    const type = res.headers.get('content-type') || ''
    const parsed = as === 'json' && type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer())
    return { status: res.status, body: parsed, headers: res.headers }
  }

  // Calls as a logged-in user. Logs in on first use.
  async as(username, method, p, opts = {}) {
    if (!this.tokens[username]) await this.login(username)
    return this.raw(method, p, { ...opts, as_user: username })
  }
}

export const newBatchId = () => `BATCH-${new Date().getUTCFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`

export function batchPayload(batchId, overrides = {}) {
  return {
    batchId, gtin: '03400930000001', drugName: 'Insulin glargine 100 IU/mL', lotNumber: `LOT-${batchId.slice(-4)}`, quantity: 5000,
    manufactureDate: '2026-11-20', expiryDate: '2028-11-19', storageMinC: 2.0, storageMaxC: 8.0, ...overrides,
  }
}

export function pdfForm(buffer, filename = 'coa.pdf', documentType = 'CERTIFICATE_OF_ANALYSIS') {
  const form = new FormData()
  form.append('file', new Blob([buffer]), filename)
  form.append('documentType', documentType)
  return form
}

export class Check {
  constructor() {
    this.failures = []
  }
  expect(label, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected)
    console.log(`    ${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : `  (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`}`)
    if (!ok) this.failures.push(label)
  }
  step(res, label, expectedStatus) {
    this.expect(`${label} -> HTTP ${expectedStatus}`, res.status, expectedStatus)
    return res.body
  }
}
