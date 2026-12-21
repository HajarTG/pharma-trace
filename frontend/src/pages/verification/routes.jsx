// Pages of the verification slice (Person 3). Found automatically by src/app/routeRegistry.js.
import { ALL_USER_ROLES } from '../../app/roles.js'
import ScanPage from './ScanPage.jsx'
import VerdictPage from './VerdictPage.jsx'
import DocumentsPage from './DocumentsPage.jsx'

export const routes = [
  { path: '/verify', element: <ScanPage />, roles: ALL_USER_ROLES, nav: { label: 'Verify a batch', order: 30 } },
  { path: '/verify/:batchId', element: <VerdictPage />, roles: ALL_USER_ROLES },
  { path: '/batches/:batchId/documents', element: <DocumentsPage />, roles: ALL_USER_ROLES },
]
