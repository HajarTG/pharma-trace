import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../app/api/client.js'
import { useAuth } from '../../app/auth/AuthContext.jsx'
import { useAsync } from '../../app/hooks.js'
import { STATUS_OPTIONS, statusBadgeClass } from './helpers.js'

export default function BatchListPage() {
  const { role } = useAuth()
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [appliedQ, setAppliedQ] = useState('')

  const batches = useAsync(
    () => api.get('/batches', { query: { status: status || undefined, q: appliedQ || undefined, limit: 50 } }),
    [status, appliedQ],
  )

  function onSearch(e) {
    e.preventDefault()
    setAppliedQ(q.trim())
  }

  const items = batches.data?.items ?? []

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Batches</h1>
          <p className="muted">Track pharmaceutical batches across manufacturing, distribution, and pharmacy custody.</p>
        </div>
        {role === 'manufacturer' && (
          <Link to="/batches/new" className="btn">
            Create batch
          </Link>
        )}
      </div>

      <form className="filter-bar" onSubmit={onSearch}>
        <div>
          <label htmlFor="batch-search">Search</label>
          <input
            id="batch-search"
            type="search"
            placeholder="Batch ID, drug name or lot…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="batch-status">Status</label>
          <select id="batch-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-secondary">Filter</button>
      </form>

      {batches.loading && <p className="muted">Loading batches…</p>}
      {batches.error && <p className="error">{batches.error.message}</p>}

      {batches.data && items.length === 0 && (
        <p className="empty">No batches found matching your filters.</p>
      )}

      {items.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Batch ID</th>
                <th>Drug</th>
                <th>Lot</th>
                <th>Qty</th>
                <th>Status</th>
                <th>Owner</th>
                <th>Storage</th>
                <th>Expires</th>
              </tr>
            </thead>
            <tbody>
              {items.map((b) => (
                <tr key={b.batchId}>
                  <td className="mono">
                    <Link to={`/batches/${encodeURIComponent(b.batchId)}`}>{b.batchId}</Link>
                  </td>
                  <td>{b.drugName}</td>
                  <td className="mono small">{b.lotNumber}</td>
                  <td>{b.quantity}</td>
                  <td>
                    <span className={statusBadgeClass(b.status)}>{b.status}</span>
                  </td>
                  <td className="small">{b.currentOwnerOrg}</td>
                  <td className="small mono">
                    {b.storageMinC}°C to {b.storageMaxC}°C
                  </td>
                  <td className="small mono">{b.expiryDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
