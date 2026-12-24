import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAsync } from '../../app/hooks.js'
import { verificationApi } from './api.js'
import VerdictBanner from './components/VerdictBanner.jsx'
import EvidenceList from './components/EvidenceList.jsx'
import BatchLabel from './components/BatchLabel.jsx'
import QrCodeCard from './components/QrCodeCard.jsx'
import { formatDate } from './messages.js'

export default function VerdictPage() {
  const { batchId } = useParams()
  const [search] = useSearchParams()
  const mock = search.get('mock') || undefined // only used with the Prism mock: ?mock=SUSPICIOUS

  const { data, error, loading } = useAsync(async () => {
    const verdict = await verificationApi.verifyBatch(batchId, { mock })
    let batch = null
    if (verdict.verdict !== 'NOT_FOUND') {
      try {
        batch = await verificationApi.getBatch(batchId)
      } catch {
        /* the verdict is enough, the batch details are a bonus */
      }
    }
    return { verdict, batch }
  }, [batchId, mock])

  if (loading) {
    return (
      <div className="page narrow">
        <p className="muted" role="status">Checking {batchId} on the blockchain…</p>
      </div>
    )
  }
  if (error) {
    return (
      <div className="page narrow">
        <h1>The check could not be completed</h1>
        <p className="error" role="alert">{error.message}</p>
        <p className="muted">This is not a verdict. Try again in a moment, or ask the regulator.</p>
        <p><Link to="/verify">Try another batch</Link></p>
      </div>
    )
  }

  const { verdict, batch } = data
  const found = verdict.verdict !== 'NOT_FOUND'

  return (
    <div className="page verdict-page">
      <VerdictBanner verdict={verdict.verdict} reasons={verdict.reasons} />

      <div className="verdict-grid">
        <div>
          <h2>What was checked</h2>
          <EvidenceList verdict={verdict} />
          <p className="muted small">Checked {formatDate(verdict.checkedAt)}</p>
          <div className="row no-print">
            <Link className="btn-secondary" to="/verify">Scan another</Link>
            {found && <Link className="btn-secondary" to={`/batches/${encodeURIComponent(batchId)}/documents`}>View documents</Link>}
          </div>
        </div>
        <div>
          {found ? <BatchLabel batch={batch} summary={verdict.summary} batchId={batchId} /> : <p className="mono break">{batchId}</p>}
        </div>
      </div>

      {found && <QrCodeCard batchId={batchId} />}
    </div>
  )
}
