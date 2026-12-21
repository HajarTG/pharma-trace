import { useEffect, useState } from 'react'
import { verificationApi } from '../api.js'

// Loads the file through the API (the token goes in a header, so a plain <iframe src> would not work),
// then shows it from a temporary blob URL.
export default function DocumentViewer({ batchId, doc, onClose }) {
  const [state, setState] = useState({ loading: true, error: null, url: null, type: '' })

  useEffect(() => {
    let objectUrl = null
    let cancelled = false
    setState({ loading: true, error: null, url: null, type: '' })
    verificationApi
      .fetchFile(batchId, doc.docId)
      .then(({ blob, contentType }) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setState({ loading: false, error: null, url: objectUrl, type: contentType })
      })
      .catch((error) => !cancelled && setState({ loading: false, error, url: null, type: '' }))
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [batchId, doc.docId])

  const type = state.type || doc.mimeType || ''
  const isPdf = type.includes('pdf')
  const isImage = type.startsWith('image/')

  return (
    <section className="viewer" aria-label={`Viewing ${doc.filename}`}>
      <header>
        <h3>{doc.filename}</h3>
        <div className="row">
          {state.url && (
            <a className="btn-secondary" href={state.url} download={doc.filename}>
              Download
            </a>
          )}
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </header>
      {state.loading && <p className="muted">Loading the file from IPFS…</p>}
      {state.error && <p className="error">Could not load the file: {state.error.message}</p>}
      {state.url && isPdf && <iframe title={doc.filename} src={state.url} className="viewer-frame" />}
      {state.url && isImage && <img alt={doc.filename} src={state.url} className="viewer-image" />}
      {state.url && !isPdf && !isImage && <p className="muted">This file type has no preview. Use Download to open it.</p>}
    </section>
  )
}
