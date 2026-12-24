import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../app/api/client.js'
import { useAsync } from '../../app/hooks.js'
import { formatDateTime } from '../batches/helpers.js'

export default function AlertsPage() {
  const [batchFilter, setBatchFilter] = useState('')
  const [appliedBatch, setAppliedBatch] = useState('')

  const alerts = useAsync(
    () => api.get('/alerts', { query: { batchId: appliedBatch || undefined, limit: 50 } }),
    [appliedBatch],
  )

  function onFilter(e) {
    e.preventDefault()
    setAppliedBatch(batchFilter.trim().toUpperCase())
  }

  const items = alerts.data?.items ?? []

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Alerts</h1>
          <p className="muted">Cold-chain excursions and batch recalls recorded on the blockchain.</p>
        </div>
      </div>

      <form className="filter-bar" onSubmit={onFilter}>
        <div>
          <label htmlFor="alert-batch">Batch ID (optional)</label>
          <input
            id="alert-batch"
            placeholder="BATCH-2026-0001"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
          />
        </div>
        <button type="submit" className="btn-secondary">Filter</button>
        {appliedBatch && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setBatchFilter('')
              setAppliedBatch('')
            }}
          >
            Clear
          </button>
        )}
      </form>

      {alerts.loading && <p className="muted">Loading alerts…</p>}
      {alerts.error && <p className="error">{alerts.error.message}</p>}

      {alerts.data && items.length === 0 && (
        <p className="empty">No alerts found.</p>
      )}

      {items.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Batch</th>
                <th>Alert</th>
                <th>Allowed</th>
                <th>Reason</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.alertId || `${a.batchId}-${a.timestamp}`}>
                  <td className="mono small">{formatDateTime(a.timestamp)}</td>
                  <td className="mono">
                    <Link to={`/batches/${encodeURIComponent(a.batchId)}/monitoring`}>{a.batchId}</Link>
                  </td>
                  <td>
                    <span className="badge badge-bad mono">
                      {a.alertType === 'BATCH_RECALLED' ? 'RECALLED' : `${a.temperatureC}°C`}
                    </span>
                  </td>
                  <td className="mono small">
                    {a.alertType !== 'BATCH_RECALLED'
                      ? `${a.allowedMinC}°C to ${a.allowedMaxC}°C`
                      : '—'}
                  </td>
                  <td>{a.reason || a.message || 'Temperature out of range'}</td>
                  <td className="small">{a.location || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
