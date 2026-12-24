import { describe, expect, it } from 'vitest'
import { buildEvidence, formatBytes, parseBatchId, shortHash } from './messages.js'

const authentic = {
  batchId: 'BATCH-2026-0001',
  verdict: 'AUTHENTIC',
  reasons: [],
  summary: { status: 'IN_STOCK', certified: true, excursionCount: 0, expired: false, documentsVerified: 2, documentsTotal: 2 },
}

describe('parseBatchId', () => {
  it('reads a bare batch ID, any case', () => {
    expect(parseBatchId(' batch-2026-0001 ')).toBe('BATCH-2026-0001')
  })
  it('reads the ID out of a verification URL', () => {
    expect(parseBatchId('https://pharma.example/verify/BATCH-2026-0042?x=1')).toBe('BATCH-2026-0042')
  })
  it('passes unknown text on (shortened) so the API can answer NOT_FOUND', () => {
    expect(parseBatchId('FAKE-CODE-77')).toBe('FAKE-CODE-77')
    expect(parseBatchId('x'.repeat(200))).toHaveLength(64)
    expect(parseBatchId(null)).toBe('')
  })
})

describe('buildEvidence', () => {
  it('passes every check for an authentic batch', () => {
    const rows = buildEvidence(authentic)
    expect(rows.every((r) => r.state === 'pass')).toBe(true)
    expect(rows.map((r) => r.key)).toEqual(['registered', 'certified', 'shelf', 'cold', 'custody', 'documents', 'recall'])
  })
  it('shows only the failed registration for an unknown batch', () => {
    const rows = buildEvidence({ verdict: 'NOT_FOUND', reasons: [], summary: {} })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: 'registered', state: 'fail' })
  })
  it('fails the document row on a hash mismatch', () => {
    const rows = buildEvidence({ ...authentic, verdict: 'SUSPICIOUS', reasons: ['DOCUMENT_HASH_MISMATCH'], summary: { ...authentic.summary, documentsVerified: 1 } })
    expect(rows.find((r) => r.key === 'documents').state).toBe('fail')
  })
  it('fails cold chain, shelf life and certification when the summary says so', () => {
    const rows = buildEvidence({ verdict: 'COMPROMISED', reasons: ['TEMPERATURE_EXCURSION'], summary: { status: 'COMPROMISED', certified: false, excursionCount: 2, expired: true, documentsTotal: 0, documentsVerified: 0 } })
    const by = Object.fromEntries(rows.map((r) => [r.key, r]))
    expect(by.cold).toMatchObject({ state: 'fail', detail: '2 readings out of range' })
    expect(by.shelf.state).toBe('fail')
    expect(by.certified.state).toBe('fail')
    expect(by.documents.state).toBe('unknown')
  })
  it('marks a recalled batch', () => {
    const rows = buildEvidence({ ...authentic, verdict: 'RECALLED', reasons: ['RECALLED'], summary: { ...authentic.summary, status: 'RECALLED' } })
    expect(rows.find((r) => r.key === 'recall').state).toBe('fail')
  })
  it('returns nothing without a verdict', () => expect(buildEvidence(null)).toEqual([]))
})

describe('formatters', () => {
  it('formats sizes and hashes', () => {
    expect(formatBytes(182340)).toBe('178.1 KB')
    expect(formatBytes(12)).toBe('12 B')
    expect(shortHash('a'.repeat(64), 6)).toBe('aaaaaa…aaaaaa')
    expect(shortHash('abc')).toBe('abc')
  })
})
