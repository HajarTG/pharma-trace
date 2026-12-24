// IPFS client (Person 3). Talks to the Kubo HTTP API (default http://localhost:5001).
// Needs Node 18+ (global fetch, FormData, Blob). No npm dependency.
import { upstream } from '../utils/httpError.js'

const CID_PATTERN = /^[A-Za-z0-9]{10,128}$/

export function createIpfsClient({ apiUrl = 'http://localhost:5001', timeoutMs = 15000, fetchImpl = globalThis.fetch } = {}) {
  const base = `${apiUrl.replace(/\/+$/, '')}/api/v0`

  async function call(path, { body, query } = {}) {
    const url = `${base}${path}${query ? `?${new URLSearchParams(query)}` : ''}`
    let res
    try {
      res = await fetchImpl(url, { method: 'POST', body, signal: AbortSignal.timeout(timeoutMs) })
    } catch (err) {
      throw upstream('The IPFS node is unreachable', { cause: err?.name === 'TimeoutError' ? 'timeout' : String(err?.message || err) })
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw upstream(`The IPFS node returned an error (${res.status})`, { body: text.slice(0, 200) })
    }
    return res
  }

  return {
    /** Stores a file and pins it. Returns { cid }. */
    async add(buffer, filename = 'file') {
      const form = new FormData()
      form.append('file', new Blob([buffer]), filename)
      const res = await call('/add', { body: form, query: { 'cid-version': '1', pin: 'true', 'wrap-with-directory': 'false' } })
      const lines = (await res.text()).trim().split('\n').filter(Boolean)
      let last
      try {
        last = JSON.parse(lines[lines.length - 1])
      } catch {
        throw upstream('The IPFS node sent an answer that could not be read')
      }
      if (!last?.Hash) throw upstream('The IPFS node did not return a CID')
      return { cid: last.Hash }
    },

    /** Reads a file by CID. Returns a Buffer. */
    async cat(cid) {
      if (!CID_PATTERN.test(String(cid))) throw upstream('Invalid CID stored on the ledger', { cid: String(cid).slice(0, 80) })
      const res = await call('/cat', { query: { arg: cid } })
      return Buffer.from(await res.arrayBuffer())
    },

    /** true if the node answers. Used by GET /health. */
    async ping() {
      try {
        await call('/id')
        return true
      } catch {
        return false
      }
    },
  }
}
