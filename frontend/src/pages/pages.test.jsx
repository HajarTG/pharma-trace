// Tests of the batches and monitoring pages, with a fake API.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../app/auth/AuthContext.jsx'
import { session } from '../app/api/client.js'
import BatchDetailPage from './batches/BatchDetailPage.jsx'
import AlertsPage from './monitoring/AlertsPage.jsx'
import BatchMonitoringPage from './monitoring/BatchMonitoringPage.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = 'BATCH-2026-0001'
const BATCH = { batchId: ID, drugName: 'Insulin', lotNumber: 'LOT-1', status: 'IN_STOCK', currentOwnerOrg: 'PharmacyMSP', storageMinC: 2, storageMaxC: 8, quantity: 10 }
const page = (items) => ({ items, total: items.length, limit: 50, offset: 0 })

let container, root, replies

async function mount(path, routePath, element) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Routes><Route path={routePath} element={element} /></Routes>
        </AuthProvider>
      </MemoryRouter>,
    )
  })
  for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}

beforeEach(() => {
  session.save('t', { username: 'regulator1', role: 'regulator', org: 'RegulatorMSP' })
  replies = {}
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const path = new URL(String(url), 'http://localhost').pathname.replace('/api/v1', '')
    return new Response(JSON.stringify(replies[path] ?? page([])), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

it('the timeline shows the events returned by the API', async () => {
  replies[`/batches/${ID}`] = BATCH
  replies[`/batches/${ID}/history`] = {
    batchId: ID,
    events: [
      { type: 'BATCH_SHIPPED', timestamp: '2026-12-14T10:00:00Z', actor: 'manufacturer1', org: 'ManufacturerMSP', txId: 'a', data: { fromOrg: 'ManufacturerMSP', toOrg: 'DistributorMSP', location: 'Casablanca' } },
      { type: 'TEMPERATURE_ALERT', timestamp: '2026-12-14T12:00:00Z', actor: '', org: '', txId: 'b', data: { temperatureC: 11.2, allowedMinC: 2, allowedMaxC: 8 } },
    ],
  }
  await mount(`/batches/${ID}/monitoring`, '/batches/:batchId/monitoring', <BatchMonitoringPage />)
  expect(container.textContent).toContain('Batch shipped')
  expect(container.textContent).toContain('From ManufacturerMSP to DistributorMSP, Casablanca')
  expect(container.textContent).toContain('11.2°C, allowed 2°C to 8°C')
})

it('a recall is not shown as a temperature', async () => {
  replies['/alerts'] = page([{ alertId: 'AL-1', batchId: ID, alertType: 'BATCH_RECALLED', temperatureC: 0, allowedMinC: 2, allowedMaxC: 8, reason: 'defect', timestamp: '2026-12-14T12:00:00Z' }])
  await mount('/alerts', '/alerts', <AlertsPage />)
  expect(container.textContent).toContain('RECALLED')
  expect(container.textContent).not.toContain('0°C')
})

it('only a batch that is not final can be recalled', async () => {
  for (const [status, visible] of [['IN_STOCK', true], ['COMPROMISED', false], ['RECALLED', false]]) {
    replies[`/batches/${ID}`] = { ...BATCH, status }
    await act(async () => root.unmount())
    root = createRoot(container)
    await mount(`/batches/${ID}`, '/batches/:batchId', <BatchDetailPage />)
    expect(container.textContent).toContain(status)
    expect(container.textContent.includes('Recall batch')).toBe(visible)
  }
})
