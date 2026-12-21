import { CheckIcon, CrossIcon, QuestionIcon } from './Icons.jsx'

const STATES = {
  valid: { cls: 'ok', text: 'Matches the blockchain', Icon: CheckIcon },
  invalid: { cls: 'bad', text: 'Does not match the blockchain', Icon: CrossIcon },
  checking: { cls: 'neutral', text: 'Checking…', Icon: QuestionIcon },
  unknown: { cls: 'neutral', text: 'Not checked', Icon: QuestionIcon },
  error: { cls: 'warn', text: 'Check failed', Icon: QuestionIcon },
}

export default function IntegrityBadge({ state = 'unknown', title }) {
  const s = STATES[state] || STATES.unknown
  const Icon = s.Icon
  return (
    <span className={`badge badge-${s.cls}`} title={title}>
      <Icon width={14} height={14} />
      {s.text}
    </span>
  )
}
