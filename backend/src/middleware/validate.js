// Petites verifications partagees par les routes. Le chaincode reverifie tout :
// ici, on evite seulement d'envoyer a la blockchain une demande qui va echouer.
import { apiError } from './errors.js'

export const invalid = (message) => apiError(400, 'ERR_VALIDATION', message)

export function checkBatchId(id) {
  if (typeof id !== 'string' || !/^BATCH-\d{4}-\d{4}$/.test(id)) throw invalid('batchId must look like BATCH-2026-0001')
  return id
}

// Texte facultatif : "" si absent.
export function optionalText(value, name) {
  if (value == null) return ''
  if (typeof value !== 'string' || value.length > 500) throw invalid(`${name} must be a text of 500 characters at most`)
  return value
}

// ?limit= et ?offset=
export function pageParams(query) {
  const limit = Number(query.limit ?? 20)
  const offset = Number(query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw invalid('limit must be between 1 and 100')
  if (!Number.isInteger(offset) || offset < 0) throw invalid('offset must be 0 or more')
  return { limit, offset }
}
