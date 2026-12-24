// Pages of the monitoring slice (Person 2). Found automatically by src/app/routeRegistry.js.
import { ALL_USER_ROLES } from '../../app/roles.js'
import AlertsPage from './AlertsPage.jsx'
import BatchMonitoringPage from './BatchMonitoringPage.jsx'

export const routes = [
  { path: '/alerts', element: <AlertsPage />, roles: ALL_USER_ROLES, nav: { label: 'Alerts', order: 20 } },
  { path: '/batches/:batchId/monitoring', element: <BatchMonitoringPage />, roles: ALL_USER_ROLES },
]
