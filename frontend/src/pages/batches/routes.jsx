// Pages of the batches slice (Person 1). Found automatically by src/app/routeRegistry.js.
import { ALL_USER_ROLES } from '../../app/roles.js'
import BatchListPage from './BatchListPage.jsx'
import CreateBatchPage from './CreateBatchPage.jsx'
import BatchDetailPage from './BatchDetailPage.jsx'

export const routes = [
  { path: '/batches', element: <BatchListPage />, roles: ALL_USER_ROLES, nav: { label: 'Batches', order: 10 } },
  { path: '/batches/new', element: <CreateBatchPage />, roles: ['manufacturer'] },
  { path: '/batches/:batchId', element: <BatchDetailPage />, roles: ALL_USER_ROLES },
]
