export const STATUS_OPTIONS = [
  'CREATED',
  'CERTIFIED',
  'IN_TRANSIT',
  'IN_STOCK',
  'COMPROMISED',
  'RECALLED',
]

export function statusBadgeClass(status) {
  switch (status) {
    case 'CERTIFIED':
    case 'IN_STOCK':
      return 'badge badge-ok'
    case 'IN_TRANSIT':
      return 'badge badge-warn'
    case 'COMPROMISED':
    case 'RECALLED':
      return 'badge badge-bad'
    default:
      return 'badge badge-neutral'
  }
}

export function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().slice(0, 10)
}

export function formatDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
}
