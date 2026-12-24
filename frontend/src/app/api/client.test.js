import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, parseFilename, session, setUnauthorizedHandler } from './client.js'

function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

describe('api client', () => {
  beforeEach(() => {
    session.clear()
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sends the bearer token and skips empty query parameters', async () => {
    session.save('tok123', { username: 'u', role: 'regulator' })
    fetch.mockResolvedValue(jsonResponse(200, { items: [] }))
    await api.get('/batches', { query: { status: 'CREATED', q: '', limit: 20 } })
    const [url, init] = fetch.mock.calls[0]
    expect(url).toMatch(/\/batches\?status=CREATED&limit=20$/)
    expect(init.headers.Authorization).toBe('Bearer tok123')
  })

  it('sends JSON bodies with a content type', async () => {
    fetch.mockResolvedValue(jsonResponse(201, { ok: true }))
    await api.post('/batches', { batchId: 'B' })
    const init = fetch.mock.calls[0][1]
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"batchId":"B"}')
  })

  it('does not set a content type for FormData (the browser adds the boundary)', async () => {
    fetch.mockResolvedValue(jsonResponse(201, {}))
    const form = new FormData()
    form.append('a', 'b')
    await api.upload('/x', form)
    expect(fetch.mock.calls[0][1].headers['Content-Type']).toBeUndefined()
  })

  it('turns the API error format into an ApiError', async () => {
    fetch.mockResolvedValue(jsonResponse(409, { error: { code: 'ERR_INVALID_STATE', message: 'Batch must be CERTIFIED', details: { a: 1 } } }))
    await expect(api.get('/x')).rejects.toMatchObject({ name: 'ApiError', status: 409, code: 'ERR_INVALID_STATE', message: 'Batch must be CERTIFIED' })
  })

  it('calls the unauthorized handler on 401, except for public calls', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetch.mockResolvedValue(jsonResponse(401, { error: { code: 'ERR_UNAUTHORIZED', message: 'no' } }))
    await expect(api.get('/batches')).rejects.toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledTimes(1)
    await expect(api.post('/auth/login', {}, { public: true })).rejects.toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('reports an unreachable server with ERR_NETWORK', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(api.get('/health')).rejects.toMatchObject({ code: 'ERR_NETWORK', status: 0 })
  })

  it('returns blob, content type and file name for downloads', async () => {
    fetch.mockResolvedValue(new Response('pdfbytes', { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="coa.pdf"' } }))
    const res = await api.blob('/batches/B/documents/D/file')
    expect(res.contentType).toBe('application/pdf')
    expect(res.filename).toBe('coa.pdf')
    expect(await res.blob.text()).toBe('pdfbytes')
  })

  it('parses Content-Disposition file names', () => {
    expect(parseFilename('attachment; filename="a b.pdf"')).toBe('a b.pdf')
    expect(parseFilename("attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf")).toBe('résumé.pdf')
    expect(parseFilename(null)).toBeNull()
  })
})
