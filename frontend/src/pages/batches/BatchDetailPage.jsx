import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../../app/api/client.js'
import { useAuth } from '../../app/auth/AuthContext.jsx'
import { useAsync } from '../../app/hooks.js'
import { DocumentsPanel, QrCodeCard } from '../verification'
import { formatDateTime, statusBadgeClass } from './helpers.js'

export default function BatchDetailPage() {
  const { batchId } = useParams()
  const { role } = useAuth()
  const batchState = useAsync(() => api.get(`/batches/${encodeURIComponent(batchId)}`), [batchId])

  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [actionOk, setActionOk] = useState(null)
  const [shipTo, setShipTo] = useState(role === 'manufacturer' ? 'DistributorMSP' : 'PharmacyMSP')
  const [location, setLocation] = useState('')
  const [notes, setNotes] = useState('')
  const [recallReason, setRecallReason] = useState('')

  const batch = batchState.data

  async function runAction(label, path, body) {
    setBusy(true)
    setActionError(null)
    setActionOk(null)
    try {
      await api.post(path, body)
      setActionOk(`${label} succeeded.`)
      setLocation('')
      setNotes('')
      setRecallReason('')
      batchState.reload()
    } catch (err) {
      setActionError(err.message || `${label} failed`)
    } finally {
      setBusy(false)
    }
  }

  const canCertify = role === 'regulator' && batch?.status === 'CREATED'
  const canShip =
    (role === 'manufacturer' || role === 'distributor') &&
    (batch?.status === 'CERTIFIED' || batch?.status === 'IN_STOCK')
  const canReceive = (role === 'distributor' || role === 'pharmacy') && batch?.status === 'IN_TRANSIT'
  const canRecall = role === 'regulator' && batch && !['COMPROMISED', 'RECALLED'].includes(batch.status)

  return (
    <div className="page">
      <p className="crumbs">
        <Link to="/batches">Batches</Link> / <span className="mono">{batchId}</span>
      </p>

      {batchState.loading && <p className="muted">Loading batch…</p>}
      {batchState.error && <p className="error">{batchState.error.message}</p>}

      {batch && (
        <>
          <div className="page-header">
            <div>
              <h1 className="mono">{batch.batchId}</h1>
              <p className="muted">
                {batch.drugName} &middot; Lot <span className="mono">{batch.lotNumber}</span>
              </p>
            </div>
            <div className="row">
              <span className={statusBadgeClass(batch.status)}>{batch.status}</span>
              <Link to={`/batches/${encodeURIComponent(batch.batchId)}/monitoring`} className="btn-secondary">
                Cold chain &amp; timeline
              </Link>
              <Link to={`/verify/${encodeURIComponent(batch.batchId)}`} className="btn">
                Verify authenticity
              </Link>
            </div>
          </div>

          <section className="label" aria-label="Batch details">
            <dl>
              <div>
                <dt>GTIN</dt>
                <dd className="mono">{batch.gtin}</dd>
              </div>
              <div>
                <dt>Quantity</dt>
                <dd>{batch.quantity}</dd>
              </div>
              <div>
                <dt>Manufacturer</dt>
                <dd>{batch.manufacturerOrg}</dd>
              </div>
              <div>
                <dt>Current owner</dt>
                <dd>{batch.currentOwnerOrg}</dd>
              </div>
              <div>
                <dt>Storage range</dt>
                <dd className="mono">{batch.storageMinC}°C to {batch.storageMaxC}°C</dd>
              </div>
              <div>
                <dt>Manufacture date</dt>
                <dd className="mono">{batch.manufactureDate}</dd>
              </div>
              <div>
                <dt>Expiry date</dt>
                <dd className="mono">{batch.expiryDate}</dd>
              </div>
              <div>
                <dt>Created at</dt>
                <dd className="mono">{formatDateTime(batch.createdAt)}</dd>
              </div>
              {batch.certifiedAt && (
                <div>
                  <dt>Certified at</dt>
                  <dd className="mono">{formatDateTime(batch.certifiedAt)}</dd>
                </div>
              )}
              {batch.recallReason && (
                <div>
                  <dt>Recall reason</dt>
                  <dd className="error">{batch.recallReason}</dd>
                </div>
              )}
            </dl>
          </section>

          {(canCertify || canShip || canReceive || canRecall) && (
            <section className="upload">
              <h2>Custody actions</h2>
              {actionError && <p className="error">{actionError}</p>}
              {actionOk && <p className="success">{actionOk}</p>}

              {canCertify && (
                <div className="action-block">
                  <p className="small muted">Requires at least one uploaded document.</p>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => runAction('Certify', `/batches/${encodeURIComponent(batchId)}/certify`)}
                  >
                    Certify batch
                  </button>
                </div>
              )}

              {canShip && (
                <form
                  className="action-block"
                  onSubmit={(e) => {
                    e.preventDefault()
                    runAction('Ship', `/batches/${encodeURIComponent(batchId)}/ship`, {
                      toOrg: shipTo,
                      location: location.trim() || undefined,
                      notes: notes.trim() || undefined,
                    })
                  }}
                >
                  <div className="form-grid">
                    <div>
                      <label htmlFor="ship-to">Ship to</label>
                      <select id="ship-to" value={shipTo} onChange={(e) => setShipTo(e.target.value)}>
                        <option value="DistributorMSP">DistributorMSP</option>
                        <option value="PharmacyMSP">PharmacyMSP</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ship-location">Location (optional)</label>
                      <input id="ship-location" value={location} onChange={(e) => setLocation(e.target.value)} />
                    </div>
                  </div>
                  <label htmlFor="ship-notes">Notes (optional)</label>
                  <input id="ship-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
                  <button type="submit" className="btn" disabled={busy} style={{ marginTop: '0.75rem' }}>
                    Ship batch
                  </button>
                </form>
              )}

              {canReceive && (
                <form
                  className="action-block"
                  onSubmit={(e) => {
                    e.preventDefault()
                    runAction('Receive', `/batches/${encodeURIComponent(batchId)}/receive`, {
                      location: location.trim() || undefined,
                      notes: notes.trim() || undefined,
                    })
                  }}
                >
                  <div className="form-grid">
                    <div>
                      <label htmlFor="recv-location">Location (optional)</label>
                      <input id="recv-location" value={location} onChange={(e) => setLocation(e.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="recv-notes">Notes (optional)</label>
                      <input id="recv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
                    </div>
                  </div>
                  <button type="submit" className="btn" disabled={busy} style={{ marginTop: '0.75rem' }}>
                    Confirm receipt
                  </button>
                </form>
              )}

              {canRecall && (
                <form
                  className="action-block"
                  onSubmit={(e) => {
                    e.preventDefault()
                    runAction('Recall', `/batches/${encodeURIComponent(batchId)}/recall`, {
                      reason: recallReason.trim(),
                    })
                  }}
                >
                  <label htmlFor="recall-reason">Recall reason</label>
                  <input
                    id="recall-reason"
                    required
                    placeholder="Reason for recalling this batch"
                    value={recallReason}
                    onChange={(e) => setRecallReason(e.target.value)}
                  />
                  <button type="submit" className="btn-secondary" disabled={busy} style={{ marginTop: '0.75rem' }}>
                    Recall batch
                  </button>
                </form>
              )}
            </section>
          )}

          <DocumentsPanel batchId={batch.batchId} />
          <QrCodeCard batchId={batch.batchId} />
        </>
      )}
    </div>
  )
}
