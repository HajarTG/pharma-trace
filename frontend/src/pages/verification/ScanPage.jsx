import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { parseBatchId } from './messages.js'

const READER_ID = 'qr-reader'
const cameraSupported = () => typeof window !== 'undefined' && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia

export default function ScanPage() {
  const navigate = useNavigate()
  const [scanning, setScanning] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [manual, setManual] = useState('')
  const supported = cameraSupported()

  const goTo = (text) => navigate(`/verify/${encodeURIComponent(parseBatchId(text))}`)

  useEffect(() => {
    if (!scanning) return undefined
    const scanner = new Html5Qrcode(READER_ID)
    let started = false
    let cancelled = false
    let stopped = false

    const stopQuietly = () => {
      if (stopped) return Promise.resolve()
      stopped = true
      return scanner.stop().then(() => scanner.clear()).catch(() => {})
    }

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          stopQuietly().then(() => !cancelled && goTo(text))
        },
        () => {}, // no QR code in this frame: ignore
      )
      .then(() => {
        started = true
        if (cancelled) stopQuietly()
      })
      .catch((err) => {
        if (cancelled) return
        setScanning(false)
        setCameraError(
          String(err).includes('Permission') || String(err).includes('NotAllowed')
            ? 'Camera access was blocked. Allow it in the browser settings, or type the batch ID below.'
            : 'The camera could not be started. Type the batch ID below instead.',
        )
      })

    return () => {
      cancelled = true
      if (started) stopQuietly()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning])

  function onSubmit(e) {
    e.preventDefault()
    if (manual.trim()) goTo(manual)
  }

  return (
    <div className="page narrow">
      <h1>Verify a batch</h1>
      <p className="muted">Scan the QR code on the package, or type the batch ID printed next to it.</p>

      <section className="scanner">
        {supported ? (
          <>
            <div id={READER_ID} className={scanning ? 'reader on' : 'reader'} />
            <button type="button" className={scanning ? 'btn-secondary' : 'btn'} onClick={() => { setCameraError(''); setScanning((s) => !s) }}>
              {scanning ? 'Stop camera' : 'Scan with camera'}
            </button>
          </>
        ) : (
          <p className="notice">
            The camera needs a secure connection (HTTPS or localhost), so scanning is off on this page. Type the batch ID below.
          </p>
        )}
        {cameraError && <p className="error" role="alert">{cameraError}</p>}
      </section>

      <form onSubmit={onSubmit} className="manual">
        <label htmlFor="batchId">Batch ID</label>
        <div className="row">
          <input id="batchId" className="mono" placeholder="BATCH-2026-0001" value={manual} onChange={(e) => setManual(e.target.value)} autoComplete="off" spellCheck={false} />
          <button type="submit" className="btn" disabled={!manual.trim()}>
            Check batch
          </button>
        </div>
      </form>
    </div>
  )
}
