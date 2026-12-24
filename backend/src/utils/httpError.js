// Errors that the error middleware (Person 2) turns into the API error format:
//   { "error": { "code": "ERR_...", "message": "...", "details": {} } }
export class HttpError extends Error {
  constructor(status, code, message, details = {}) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export const badRequest = (message, details) => new HttpError(400, 'ERR_VALIDATION', message, details)
export const notFound = (message, details) => new HttpError(404, 'ERR_NOT_FOUND', message, details)
export const forbidden = (message, details) => new HttpError(403, 'ERR_FORBIDDEN', message, details)
export const upstream = (message, details) => new HttpError(502, 'ERR_UPSTREAM', message, details)

// Express 4 does not catch rejected promises: wrap async route handlers with this.
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

// "limit" (default 20, max 100) and "offset" query parameters. Returns { items, total, limit, offset }.
export function paginate(all, query = {}) {
  const limit = query.limit === undefined ? 20 : Number(query.limit)
  const offset = query.offset === undefined ? 0 : Number(query.offset)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw badRequest('limit must be an integer between 1 and 100')
  if (!Number.isInteger(offset) || offset < 0) throw badRequest('offset must be a non-negative integer')
  return { items: all.slice(offset, offset + limit), total: all.length, limit, offset }
}

// Batch IDs are BATCH-YYYY-NNNN, but we only check the characters here: whether the batch exists is the chain's job.
export const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/
