// Turns one event of GET /batches/{batchId}/history into readable text.
const LABELS = {
  BATCH_CREATED: 'Batch created',
  DOCUMENT_ADDED: 'Document added',
  BATCH_CERTIFIED: 'Batch certified',
  BATCH_SHIPPED: 'Batch shipped',
  BATCH_RECEIVED: 'Batch received',
  TEMPERATURE_READING: 'Temperature reading',
  TEMPERATURE_ALERT: 'Temperature alert',
  BATCH_RECALLED: 'Batch recalled',
}

export const eventLabel = (type) => LABELS[type] ?? type

// The details of each event are in its "data" field.
export function describeEvent({ type, data = {} }) {
  switch (type) {
    case 'BATCH_SHIPPED':
    case 'BATCH_RECEIVED':
      return [`From ${data.fromOrg} to ${data.toOrg}`, data.location, data.notes].filter(Boolean).join(', ')
    case 'TEMPERATURE_READING':
      return [`${data.temperatureC}°C`, data.location].filter(Boolean).join(', ')
    case 'TEMPERATURE_ALERT':
      return `${data.temperatureC}°C, allowed ${data.allowedMinC}°C to ${data.allowedMaxC}°C`
    case 'DOCUMENT_ADDED':
      return data.filename ?? ''
    case 'BATCH_RECALLED':
      return data.reason ? `Reason: ${data.reason}` : ''
    default:
      return ''
  }
}
