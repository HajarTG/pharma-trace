import { useRef, useState } from 'react'
import { verificationApi } from '../api.js'
import { ACCEPTED_FILE_TYPES, DOCUMENT_TYPES } from '../messages.js'

export default function DocumentUpload({ batchId, onUploaded }) {
  const fileInput = useRef(null)
  const [documentType, setDocumentType] = useState('CERTIFICATE_OF_ANALYSIS')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function onSubmit(e) {
    e.preventDefault()
    if (!file) return
    setBusy(true)
    setError('')
    setDone('')
    try {
      const res = await verificationApi.uploadDocument(batchId, file, documentType)
      setDone(`${res.document.filename} is stored. Transaction ${res.txId.slice(0, 12)}…`)
      setFile(null)
      if (fileInput.current) fileInput.current.value = ''
      onUploaded?.(res.document)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="upload" onSubmit={onSubmit}>
      <h2>Add a document</h2>
      <p className="muted">The file is stored on IPFS. Its fingerprint (SHA-256) is recorded on the blockchain.</p>
      <div className="upload-fields">
        <div>
          <label htmlFor="documentType">Document type</label>
          <select id="documentType" value={documentType} onChange={(e) => setDocumentType(e.target.value)}>
            {Object.entries(DOCUMENT_TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="file">File</label>
          <input id="file" ref={fileInput} type="file" accept={ACCEPTED_FILE_TYPES} onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {done && <p className="success" role="status">{done}</p>}
      <button type="submit" className="btn" disabled={busy || !file}>
        {busy ? 'Uploading…' : 'Upload document'}
      </button>
    </form>
  )
}
