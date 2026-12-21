import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import VerdictBanner from './VerdictBanner.jsx'
import EvidenceList from './EvidenceList.jsx'
import IntegrityBadge from './IntegrityBadge.jsx'

describe('verification components', () => {
  it('VerdictBanner shows the title, lead and reasons of each verdict', () => {
    for (const v of ['AUTHENTIC', 'SUSPICIOUS', 'COMPROMISED', 'RECALLED', 'NOT_FOUND']) {
      expect(renderToString(<VerdictBanner verdict={v} reasons={[]} />)).toContain('verdict-title')
    }
    const html = renderToString(<VerdictBanner verdict="SUSPICIOUS" reasons={['DOCUMENT_HASH_MISMATCH', 'WHATEVER']} />)
    expect(html).toContain('Suspicious')
    expect(html).toContain('does not match the hash')
    expect(html).toContain('Unknown reason (WHATEVER)')
  })
  it('VerdictBanner does not crash on an unknown verdict', () => {
    expect(renderToString(<VerdictBanner verdict="MARTIAN" />)).toContain('MARTIAN')
  })
  it('EvidenceList has a readable text for each state', () => {
    const html = renderToString(<EvidenceList verdict={{ verdict: 'NOT_FOUND', reasons: [], summary: {} }} />)
    expect(html).toContain('Failed: ')
    expect(html).toContain('Registered on the blockchain')
  })
  it('IntegrityBadge falls back to "Not checked"', () => {
    expect(renderToString(<IntegrityBadge state="valid" />)).toContain('Matches the blockchain')
    expect(renderToString(<IntegrityBadge state="nonsense" />)).toContain('Not checked')
  })
})
