import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../../app/api/client.js'

const INITIAL = {
  batchId: 'BATCH-2026-0001',
  gtin: '03400930000001',
  drugName: '',
  lotNumber: '',
  quantity: 100,
  manufactureDate: '2026-01-15',
  expiryDate: '2028-01-15',
  storageMinC: 2,
  storageMaxC: 8,
}

export default function CreateBatchPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState(INITIAL)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  async function onSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const payload = {
        ...form,
        batchId: form.batchId.trim().toUpperCase(),
        gtin: form.gtin.trim(),
        drugName: form.drugName.trim(),
        lotNumber: form.lotNumber.trim(),
        quantity: Number(form.quantity),
        storageMinC: Number(form.storageMinC),
        storageMaxC: Number(form.storageMaxC),
      }
      const res = await api.post('/batches', payload)
      const id = res?.batch?.batchId || payload.batchId
      navigate(`/batches/${encodeURIComponent(id)}`)
    } catch (err) {
      setError(err.message || 'Could not create batch')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page narrow">
      <p className="crumbs">
        <Link to="/batches">Batches</Link> / New batch
      </p>
      <h1>Create batch</h1>
      <p className="muted">Register a new medicine batch on the ledger with status CREATED.</p>

      <form className="card-form" onSubmit={onSubmit}>
        <div className="form-grid">
          <div>
            <label htmlFor="batchId">Batch ID</label>
            <input
              id="batchId"
              required
              pattern="^BATCH-[0-9]{4}-[0-9]{4}$"
              placeholder="BATCH-2026-0001"
              value={form.batchId}
              onChange={(e) => update('batchId', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="gtin">GTIN (8–14 digits)</label>
            <input
              id="gtin"
              required
              pattern="^[0-9]{8,14}$"
              value={form.gtin}
              onChange={(e) => update('gtin', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="drugName">Drug name</label>
            <input
              id="drugName"
              required
              placeholder="Insulin Glargine 100 IU/mL"
              value={form.drugName}
              onChange={(e) => update('drugName', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="lotNumber">Lot number</label>
            <input
              id="lotNumber"
              required
              placeholder="LOT-A102"
              value={form.lotNumber}
              onChange={(e) => update('lotNumber', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="quantity">Quantity</label>
            <input
              id="quantity"
              type="number"
              min="1"
              step="1"
              required
              value={form.quantity}
              onChange={(e) => update('quantity', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="manufactureDate">Manufacture date</label>
            <input
              id="manufactureDate"
              type="date"
              required
              value={form.manufactureDate}
              onChange={(e) => update('manufactureDate', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="expiryDate">Expiry date</label>
            <input
              id="expiryDate"
              type="date"
              required
              value={form.expiryDate}
              onChange={(e) => update('expiryDate', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="storageMinC">Min storage (°C)</label>
            <input
              id="storageMinC"
              type="number"
              step="0.1"
              required
              value={form.storageMinC}
              onChange={(e) => update('storageMinC', e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="storageMaxC">Max storage (°C)</label>
            <input
              id="storageMaxC"
              type="number"
              step="0.1"
              required
              value={form.storageMaxC}
              onChange={(e) => update('storageMaxC', e.target.value)}
            />
          </div>
        </div>

        {error && <p className="error">{error}</p>}

        <div className="row" style={{ marginTop: '1.25rem' }}>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Creating…' : 'Create batch'}
          </button>
          <Link to="/batches" className="btn-secondary">Cancel</Link>
        </div>
      </form>
    </div>
  )
}
