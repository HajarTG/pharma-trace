// Text and small pure helpers for the verification slice (Person 3).
// All user-facing wording for verdicts is here, so the language can be changed in one place.

export const VERDICTS = {
  AUTHENTIC: {
    tone: 'ok',
    title: 'Authentic',
    lead: 'This batch is registered, certified, kept within its temperature range, and its documents match the blockchain record.',
  },
  SUSPICIOUS: {
    tone: 'warn',
    title: 'Suspicious',
    lead: 'Something does not add up. Do not dispense this batch until it has been checked.',
  },
  COMPROMISED: {
    tone: 'compromised',
    title: 'Cold chain broken',
    lead: 'This batch went outside its allowed temperature range. Do not dispense it.',
  },
  RECALLED: {
    tone: 'bad',
    title: 'Recalled',
    lead: 'The regulator recalled this batch. Do not dispense it.',
  },
  NOT_FOUND: {
    tone: 'neutral',
    title: 'Not registered',
    lead: 'There is no record of this batch on the blockchain. The package may be counterfeit.',
  },
}

export const REASONS = {
  NOT_CERTIFIED: 'The regulator never certified this batch.',
  EXPIRED: 'The expiry date has passed.',
  DOCUMENT_HASH_MISMATCH: 'A document does not match the hash recorded on the blockchain.',
  CUSTODY_INCONSISTENT: 'The chain of custody has gaps or contradictions.',
  TEMPERATURE_EXCURSION: 'A temperature reading was outside the allowed range.',
  RECALLED: 'The batch was recalled.',
}

export const describeReason = (code) => REASONS[code] || `Unknown reason (${code})`

export const DOCUMENT_TYPES = {
  CERTIFICATE_OF_ANALYSIS: 'Certificate of analysis',
  GMP_CERTIFICATE: 'GMP certificate',
  REGULATORY_APPROVAL: 'Regulatory approval',
  SHIPPING_DOCUMENT: 'Shipping document',
  OTHER: 'Other',
}

export const STATUS_LABELS = {
  CREATED: 'Created',
  CERTIFIED: 'Certified',
  IN_TRANSIT: 'In transit',
  IN_STOCK: 'In stock',
  COMPROMISED: 'Compromised',
  RECALLED: 'Recalled',
}

export const ACCEPTED_FILE_TYPES = '.pdf,.png,.jpg,.jpeg,.txt,.csv,.docx'

const BATCH_ID = /BATCH-\d{4}-\d{4}/i

/**
 * A QR code holds either a bare batch ID or a URL such as https://host/verify/BATCH-2026-0001.
 * Anything else (a counterfeit code can hold any text) is passed on as is, shortened, and the API answers NOT_FOUND.
 */
export function parseBatchId(text) {
  const raw = String(text ?? '').trim()
  const match = BATCH_ID.exec(raw)
  return match ? match[0].toUpperCase() : raw.slice(0, 64)
}

/**
 * Turns an authenticity verdict into the list of checks shown on the verdict page.
 * state: 'pass' | 'fail' | 'unknown'
 */
export function buildEvidence(v) {
  if (!v) return []
  const registered = v.verdict !== 'NOT_FOUND'
  const rows = [
    {
      key: 'registered',
      label: 'Registered on the blockchain',
      state: registered ? 'pass' : 'fail',
      detail: registered ? '' : 'No record for this batch ID',
    },
  ]
  if (!registered) return rows

  const s = v.summary || {}
  const reasons = v.reasons || []
  const total = s.documentsTotal ?? 0
  const verified = s.documentsVerified ?? 0

  rows.push(
    {
      key: 'certified',
      label: 'Certified by the regulator',
      state: s.certified ? 'pass' : 'fail',
      detail: s.certified ? '' : 'Never certified',
    },
    {
      key: 'shelf',
      label: 'Within its shelf life',
      state: s.expired ? 'fail' : 'pass',
      detail: s.expired ? 'The expiry date has passed' : '',
    },
    {
      key: 'cold',
      label: 'Cold chain intact',
      state: (s.excursionCount ?? 0) === 0 ? 'pass' : 'fail',
      detail: (s.excursionCount ?? 0) === 0 ? '' : `${s.excursionCount} reading${s.excursionCount > 1 ? 's' : ''} out of range`,
    },
    {
      key: 'custody',
      label: 'Custody chain consistent',
      state: reasons.includes('CUSTODY_INCONSISTENT') ? 'fail' : 'pass',
      detail: reasons.includes('CUSTODY_INCONSISTENT') ? 'Gaps or contradictions in the transfers' : '',
    },
    {
      key: 'documents',
      label: 'Documents match the blockchain',
      state: reasons.includes('DOCUMENT_HASH_MISMATCH') ? 'fail' : total > 0 && verified === total ? 'pass' : 'unknown',
      detail: total === 0 ? 'No documents on file' : `${verified} of ${total} checked`,
    },
    {
      key: 'recall',
      label: 'Not recalled',
      state: s.status === 'RECALLED' || v.verdict === 'RECALLED' ? 'fail' : 'pass',
      detail: s.status === 'RECALLED' ? 'Recalled by the regulator' : '',
    },
  )
  return rows
}

export function formatDate(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  return dateOnly
    ? d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
    : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return '—'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export const shortHash = (h, n = 10) => (h && h.length > n * 2 + 1 ? `${h.slice(0, n)}…${h.slice(-n)}` : h || '')
