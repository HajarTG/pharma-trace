import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'

// QR code of the verification link of a batch, ready to print on the package.
export default function QrCodeCard({ batchId }) {
  const url = `${window.location.origin}/verify/${encodeURIComponent(batchId)}`
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard not available (http, old browser): the link is visible anyway */
    }
  }

  return (
    <section className="qr-card" aria-label="QR code of this batch">
      <QRCodeSVG value={url} size={148} marginSize={2} level="M" title={`QR code for ${batchId}`} />
      <div>
        <h2>Package QR code</h2>
        <p className="muted">Scanning it opens this verification page.</p>
        <p className="mono small break">{url}</p>
        <div className="row no-print">
          <button type="button" className="btn-secondary" onClick={copy}>
            {copied ? 'Link copied' : 'Copy link'}
          </button>
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            Print
          </button>
        </div>
      </div>
    </section>
  )
}
