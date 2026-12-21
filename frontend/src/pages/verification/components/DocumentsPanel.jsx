import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../app/auth/AuthContext.jsx'
import { useAsync } from '../../../app/hooks.js'
import { verificationApi } from '../api.js'
import { DOCUMENT_TYPES, formatBytes, formatDate, shortHash } from '../messages.js'
import DocumentUpload from './DocumentUpload.jsx'
import DocumentViewer from './DocumentViewer.jsx'
import IntegrityBadge from './IntegrityBadge.jsx'

const CAN_UPLOAD = ['manufacturer', 'regulator']

function LocalCopyCheck({ batchId, doc }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef(null)

  async function onPick(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      setResult(await verificationApi.checkLocalCopy(batchId, doc.docId, file))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="local-check">
      <label className="btn-secondary file-btn">
        {busy ? 'Checking…' : 'Check my copy'}
        <input ref={input} type="file" onChange={onPick} disabled={busy} />
      </label>
      {result && (
        <p className={result.valid ? 'success' : 'error'} role="status">
          {result.valid ? 'This copy is identical to the registered document.' : 'This copy is different from the registered document.'}
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

// List of the documents of a batch with an automatic integrity check for each one.
// Other slices can embed it:  <DocumentsPanel batchId={batch.batchId} />
export default function DocumentsPanel({ batchId }) {
  const { role } = useAuth()
  const list = useAsync(() => verificationApi.listDocuments(batchId), [batchId])
  const [checks, setChecks] = useState({})
  const [viewing, setViewing] = useState(null)
  const items = list.data?.items ?? []

  async function runCheck(doc) {
    setChecks((c) => ({ ...c, [doc.docId]: { state: 'checking' } }))
    try {
      const res = await verificationApi.checkDocument(batchId, doc.docId)
      setChecks((c) => ({ ...c, [doc.docId]: { state: res.valid ? 'valid' : 'invalid', res } }))
    } catch (err) {
      setChecks((c) => ({ ...c, [doc.docId]: { state: 'error', error: err.message } }))
    }
  }

  // Check every document once the list is loaded.
  useEffect(() => {
    items.forEach((d) => runCheck(d))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data])

  return (
    <div className="documents">
      {list.loading && <p className="muted">Loading documents…</p>}
      {list.error && <p className="error">Could not load documents: {list.error.message}</p>}
      {!list.loading && !list.error && items.length === 0 && (
        <p className="empty">No documents yet. {CAN_UPLOAD.includes(role) ? 'Add the first one below.' : ''}</p>
      )}

      {items.length > 0 && (
        <ul className="doc-list">
          {items.map((doc) => {
            const check = checks[doc.docId] || { state: 'unknown' }
            return (
              <li key={doc.docId} className="doc">
                <div className="doc-main">
                  <h3>{doc.filename}</h3>
                  <p className="muted">
                    {DOCUMENT_TYPES[doc.documentType] || doc.documentType}, {formatBytes(doc.sizeBytes)}, added by {doc.uploadedBy} on {formatDate(doc.uploadedAt)}
                  </p>
                  <IntegrityBadge state={check.state} title={check.error} />
                  <dl className="hashes">
                    <div>
                      <dt>SHA-256 on the blockchain</dt>
                      <dd className="mono" title={doc.sha256}>{shortHash(doc.sha256, 12)}</dd>
                    </div>
                    {check.res && (
                      <div>
                        <dt>SHA-256 of the stored file</dt>
                        <dd className="mono" title={check.res.computedSha256}>{shortHash(check.res.computedSha256, 12)}</dd>
                      </div>
                    )}
                    <div>
                      <dt>IPFS address (CID)</dt>
                      <dd className="mono" title={doc.cid}>{shortHash(doc.cid, 12)}</dd>
                    </div>
                  </dl>
                </div>
                <div className="doc-actions">
                  <button type="button" className="btn-secondary" onClick={() => setViewing(doc)}>
                    View
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => runCheck(doc)} disabled={check.state === 'checking'}>
                    Check again
                  </button>
                  <LocalCopyCheck batchId={batchId} doc={doc} />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {viewing && <DocumentViewer batchId={batchId} doc={viewing} onClose={() => setViewing(null)} />}
      {CAN_UPLOAD.includes(role) && <DocumentUpload batchId={batchId} onUploaded={() => list.reload()} />}
    </div>
  )
}
