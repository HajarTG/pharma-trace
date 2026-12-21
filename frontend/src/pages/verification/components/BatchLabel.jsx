import { STATUS_LABELS, formatDate } from '../messages.js'

// Facts about the batch, laid out like the label on a medicine box.
export default function BatchLabel({ batch, summary, batchId }) {
  const rows = []
  if (batch) {
    rows.push(['Medicine', batch.drugName], ['Lot number', batch.lotNumber], ['GTIN', batch.gtin])
    rows.push(['Manufactured', formatDate(batch.manufactureDate)], ['Expires', formatDate(batch.expiryDate)])
    rows.push(['Storage', `${batch.storageMinC} to ${batch.storageMaxC} °C`], ['Quantity', batch.quantity?.toLocaleString('en-GB')])
  }
  const status = batch?.status || summary?.status
  const holder = batch?.currentOwnerOrg || summary?.currentOwnerOrg
  if (status) rows.push(['Status', STATUS_LABELS[status] || status])
  if (holder) rows.push(['Held by', holder.replace(/MSP$/, '')])

  return (
    <section className="label" aria-label="Batch details">
      <h2 className="mono">{batchId}</h2>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
