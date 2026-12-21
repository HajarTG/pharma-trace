import { VERDICTS, describeReason } from '../messages.js'
import { CheckIcon, CrossIcon, SearchOffIcon, WarnIcon } from './Icons.jsx'

const ICONS = { ok: CheckIcon, warn: WarnIcon, compromised: WarnIcon, bad: CrossIcon, neutral: SearchOffIcon }

export default function VerdictBanner({ verdict, reasons = [] }) {
  const info = VERDICTS[verdict] || { tone: 'neutral', title: verdict || 'Unknown', lead: 'The server returned a verdict this page does not know.' }
  const Icon = ICONS[info.tone] || WarnIcon
  return (
    <section className={`verdict verdict-${info.tone}`} aria-labelledby="verdict-title" role="status">
      <div className="verdict-icon">
        <Icon width={40} height={40} />
      </div>
      <div>
        <h1 id="verdict-title">{info.title}</h1>
        <p className="verdict-lead">{info.lead}</p>
        {reasons.length > 0 && (
          <ul className="verdict-reasons">
            {reasons.map((code) => (
              <li key={code}>{describeReason(code)}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
