// A tiny fake of the Kubo HTTP API (add, cat, id) so the real IPFS client can be tested without an IPFS node.
import http from 'node:http'
import crypto from 'node:crypto'

export async function startFakeKubo() {
  const store = new Map() // cid -> Buffer
  const state = { down: false, requests: [] }

  const server = http.createServer(async (req, res) => {
    if (state.down) return req.socket.destroy()
    const url = new URL(req.url, 'http://x')
    const chunks = []
    for await (const c of req) chunks.push(c)
    const body = Buffer.concat(chunks)
    state.requests.push(url.pathname)

    if (url.pathname === '/api/v0/id') {
      res.setHeader('Content-Type', 'application/json')
      return res.end('{"ID":"fake"}')
    }
    if (url.pathname === '/api/v0/add') {
      const form = await new Response(body, { headers: { 'content-type': req.headers['content-type'] } }).formData()
      const file = form.get('file')
      const buf = Buffer.from(await file.arrayBuffer())
      const cid = `bafkrei${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 45)}`
      store.set(cid, buf)
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify({ Name: file.name, Hash: cid, Size: String(buf.length) }) + '\n')
    }
    if (url.pathname === '/api/v0/cat') {
      const buf = store.get(url.searchParams.get('arg'))
      if (!buf) {
        res.statusCode = 500
        return res.end('{"Message":"merkledag: not found","Code":0,"Type":"error"}')
      }
      return res.end(buf)
    }
    res.statusCode = 404
    res.end()
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    store,
    state,
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve) }),
  }
}
