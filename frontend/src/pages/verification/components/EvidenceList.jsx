import { CheckIcon, CrossIcon, QuestionIcon } from './Icons.jsx'
import { buildEvidence } from '../messages.js'

const GLYPH = { pass: CheckIcon, fail: CrossIcon, unknown: QuestionIcon }
const WORD = { pass: 'Passed', fail: 'Failed', unknown: 'Not confirmed' }

export default function EvidenceList({ verdict }) {
  const rows = buildEvidence(verdict)
  return (
    <ul className="evidence" aria-label="Checks performed">
      {rows.map((r) => {
        const Glyph = GLYPH[r.state]
        return (
          <li key={r.key} className={`evidence-row ev-${r.state}`}>
            <span className="ev-glyph">
              <Glyph width={18} height={18} />
              <span className="sr-only">{`${WORD[r.state]}: `}</span>
            </span>
            <span className="ev-label">{r.label}</span>
            {r.detail && <span className="ev-detail">{r.detail}</span>}
          </li>
        )
      })}
    </ul>
  )
}
