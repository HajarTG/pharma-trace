import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../../app/api/client.js'
import { useAuth } from '../../app/auth/AuthContext.jsx'
import { useAsync } from '../../app/hooks.js'
import { formatDateTime, statusBadgeClass } from '../batches/helpers.js'
import TemperatureChart from './TemperatureChart.jsx'

export default function BatchMonitoringPage() {
  const { batchId } = useParams()
  const { role } = useAuth()

  const batchState = useAsync(() => api.get(`/batches/${encodeURIComponent(batchId)}`), [batchId])
  const tempsState = useAsync(
    () => api.get(`/batches/${encodeURIComponent(batchId)}/temperature`, { query: { limit: 100 } }),
    [batchId],
  )
  const historyState = useAsync(
    () => api.get(`/batches/${encodeURIComponent(batchId)}/history`),
    [batchId],
  )

  const [sensorId, setSensorId] = useState('SENSOR-01')
  const [temperatureC, setTemperatureC] = useState('5.0')
  const [humidityPct, setHumidityPct] = useState('')
  const [location, setLocation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [ok, setOk] = useState(null)

  const batch = batchState.data
  const readings = tempsState.data?.items ?? []
  const history = Array.isArray(historyState.data) ? historyState.data : historyState.data?.items ?? []
  const canRecord = ['manufacturer', 'distributor', 'pharmacy'].includes(role)

  async function onRecord(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setOk(null)
    try {
      await api.post(`/batches/${encodeURIComponent(batchId)}/temperature`, {
        sensorId: sensorId.trim(),
        temperatureC: Number(temperatureC),
        humidityPct: humidityPct.trim() === '' ? undefined : Number(humidityPct),
        measuredAt: new Date().toISOString(),
        location: location.trim() || undefined,
      })
      setOk('Temperature reading recorded.')
      setLocation('')
      batchState.reload()
      tempsState.reload()
      historyState.reload()
    } catch (err) {
      setError(err.message || 'Could not record reading')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <p className="crumbs">
        <Link to="/batches">Batches</Link> /{' '}
        <Link to={`/batches/${encodeURIComponent(batchId)}`} className="mono">{batchId}</Link> / Monitoring
      </p>

      <div className="page-header">
        <div>
          <h1>Cold chain &amp; timeline</h1>
          <p className="muted mono">{batchId}</p>
        </div>
        {batch && <span className={statusBadgeClass(batch.status)}>{batch.status}</span>}
      </div>

      <section>
        <h2>Temperature chart</h2>
        {tempsState.loading && <p className="muted">Loading readings…</p>}
        {tempsState.error && <p className="error">{tempsState.error.message}</p>}
        {tempsState.data && (
          <TemperatureChart
            readings={readings}
            minC={batch?.storageMinC ?? 2}
            maxC={batch?.storageMaxC ?? 8}
          />
        )}
      </section>

      {canRecord && (
        <section className="upload">
          <h2>Record temperature reading</h2>
          <form onSubmit={onRecord}>
            <div className="form-grid">
              <div>
                <label htmlFor="sensor-id">Sensor ID</label>
                <input id="sensor-id" required value={sensorId} onChange={(e) => setSensorId(e.target.value)} />
              </div>
              <div>
                <label htmlFor="temp-c">Temperature (°C)</label>
                <input
                  id="temp-c"
                  type="number"
                  step="0.1"
                  required
                  value={temperatureC}
                  onChange={(e) => setTemperatureC(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="humidity">Humidity % (optional)</label>
                <input
                  id="humidity"
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={humidityPct}
                  onChange={(e) => setHumidityPct(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="temp-loc">Location (optional)</label>
                <input id="temp-loc" value={location} onChange={(e) => setLocation(e.target.value)} />
              </div>
            </div>
            {error && <p className="error">{error}</p>}
            {ok && <p className="success">{ok}</p>}
            <button type="submit" className="btn" disabled={busy} style={{ marginTop: '0.75rem' }}>
              {busy ? 'Recording…' : 'Record reading'}
            </button>
          </form>
        </section>
      )}

      {readings.length > 0 && (
        <section>
          <h2>Readings</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Measured at</th>
                  <th>Sensor</th>
                  <th>Temperature</th>
                  <th>Humidity</th>
                  <th>Location</th>
                </tr>
              </thead>
              <tbody>
                {readings.map((r, i) => {
                  const minC = batch?.storageMinC ?? -Infinity
                  const maxC = batch?.storageMaxC ?? Infinity
                  const out = r.temperatureC < minC || r.temperatureC > maxC
                  return (
                    <tr key={r.readingId || `${r.measuredAt}-${i}`}>
                      <td className="mono small">{formatDateTime(r.measuredAt)}</td>
                      <td className="mono small">{r.sensorId}</td>
                      <td>
                        <span className={out ? 'badge badge-bad mono' : 'badge badge-ok mono'}>
                          {r.temperatureC}°C
                        </span>
                      </td>
                      <td className="small">{r.humidityPct != null ? `${r.humidityPct}%` : '—'}</td>
                      <td className="small">{r.location || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2>Custody timeline</h2>
        {historyState.loading && <p className="muted">Loading history…</p>}
        {historyState.error && <p className="error">{historyState.error.message}</p>}
        {historyState.data && history.length === 0 && <p className="empty">No history events yet.</p>}
        {history.length > 0 && (
          <ol className="timeline">
            {history.map((e, i) => (
              <li key={e.eventId || e.txId || i} className="timeline-item">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong>{e.action || e.type || e.status || 'Event'}</strong>
                  <span className="mono small muted">{formatDateTime(e.timestamp || e.at)}</span>
                </div>
                <p className="small muted">
                  {[e.fromOrg && `From ${e.fromOrg}`, e.toOrg && `To ${e.toOrg}`, e.actor || e.by]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
                {(e.location || e.notes) && (
                  <p className="small">
                    {[e.location, e.notes].filter(Boolean).join(' — ')}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
