import { Link, useParams } from 'react-router-dom'
import DocumentsPanel from './components/DocumentsPanel.jsx'

export default function DocumentsPage() {
  const { batchId } = useParams()
  return (
    <div className="page">
      <p className="crumbs">
        <Link to={`/verify/${encodeURIComponent(batchId)}`}>Verification result</Link>
      </p>
      <h1>Documents</h1>
      <p className="muted mono">{batchId}</p>
      <DocumentsPanel batchId={batchId} />
    </div>
  )
}
