// The only place that talks to the REST API. Everyone (all 3 slices) uses this client.
//   import { api } from '../../app/api/client'
//   const batch = await api.get('/batches/BATCH-2026-0001')
// Errors are thrown as ApiError with the code of the error format of contracts/openapi.yaml.

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1').replace(/\/+$/, '')
// The Prism mock (port 4010) can return a named example when asked with the Prefer header.
export const IS_MOCK = /:4010(\/|$)/.test(API_URL)

const TOKEN_KEY = 'pharmatrace.token'
const USER_KEY = 'pharmatrace.user'

function safeStorage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const session = {
  getToken: () => safeStorage()?.getItem(TOKEN_KEY) ?? null,
  getUser() {
    try {
      return JSON.parse(safeStorage()?.getItem(USER_KEY) ?? 'null')
    } catch {
      return null
    }
  },
  save(token, user) {
    const s = safeStorage()
    if (!s) return
    s.setItem(TOKEN_KEY, token)
    s.setItem(USER_KEY, JSON.stringify(user))
  },
  clear() {
    const s = safeStorage()
    if (!s) return
    s.removeItem(TOKEN_KEY)
    s.removeItem(USER_KEY)
  },
}

export class ApiError extends Error {
  constructor(status, code, message, details = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

let unauthorizedHandler = () => {}
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn
}

function buildUrl(path, query) {
  let url = API_URL + path
  if (query) {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
    }
    const s = qs.toString()
    if (s) url += (url.includes('?') ? '&' : '?') + s
  }
  return url
}

export function parseFilename(contentDisposition) {
  if (!contentDisposition) return null
  const star = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition)
  if (star) {
    try {
      return decodeURIComponent(star[1])
    } catch {
      /* fall through */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(contentDisposition)
  return plain ? plain[1] : null
}

async function toApiError(res) {
  let payload = null
  try {
    payload = await res.json()
  } catch {
    /* body is not JSON */
  }
  const e = payload?.error
  return new ApiError(res.status, e?.code || `HTTP_${res.status}`, e?.message || res.statusText || 'Request failed', e?.details || {})
}

/**
 * options: method, body (JSON), form (FormData), query, headers, signal,
 *          as ('json' | 'blob'), public (no 401 redirect), mockExample (Prism only)
 */
export async function request(path, options = {}) {
  const { method = 'GET', body, form, query, headers = {}, signal, as = 'json', mockExample } = options
  const h = { Accept: as === 'json' ? 'application/json' : '*/*', ...headers }
  const token = session.getToken()
  if (token) h.Authorization = `Bearer ${token}`
  if (IS_MOCK && mockExample) h.Prefer = `example=${mockExample}`

  let payload
  if (form) {
    payload = form // the browser sets the multipart boundary itself
  } else if (body !== undefined) {
    h['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let res
  try {
    res = await fetch(buildUrl(path, query), { method, headers: h, body: payload, signal })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    throw new ApiError(0, 'ERR_NETWORK', 'Cannot reach the server. Check that the API is running.')
  }

  if (!res.ok) {
    const apiError = await toApiError(res)
    if (res.status === 401 && !options.public) unauthorizedHandler(apiError)
    throw apiError
  }
  if (as === 'blob') {
    return {
      blob: await res.blob(),
      contentType: res.headers.get('content-type') || 'application/octet-stream',
      filename: parseFilename(res.headers.get('content-disposition')),
    }
  }
  if (res.status === 204) return null
  return res.json()
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  upload: (path, form, options) => request(path, { ...options, method: 'POST', form }),
  blob: (path, options) => request(path, { ...options, method: 'GET', as: 'blob' }),
}
