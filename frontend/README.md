# frontend/

React 19 + Vite web app. **Shell (login, routing, API client, layout): Person 3.** Pages: each slice owner in their own folder.

```bash
cp ../.env.example ../.env     # VITE_API_URL is read from the .env at the repository root
npm install
npm run dev                    # http://localhost:5173
npm test                       # Vitest
npm run build
```

Without the blockchain: run `make mock-api` at the repository root and set `VITE_API_URL=http://localhost:4010` in `.env`.
Log in with any password: **the username picks the role** (`manufacturer1`, `distributor1`, `pharmacy1`, `regulator1`, `sensor1`).
On a verdict page, `?mock=SUSPICIOUS` (also `AUTHENTIC`, `COMPROMISED`, `RECALLED`, `NOT_FOUND`) shows each verdict.

## Layout

```
src/
├── main.jsx
├── app/                         Person 3: the shell
│   ├── App.jsx                  router: /login, then the pages below behind login and role checks
│   ├── routeRegistry.js         finds every src/pages/*/routes.jsx automatically
│   ├── api/client.js            the only code that calls the API (token, errors, uploads, downloads)
│   ├── auth/                    AuthContext (login, logout, 401 handling), RequireAuth, RequireRole
│   ├── layout/Layout.jsx        sidebar built from the routes the user's role may open
│   ├── hooks.js                 useAsync(fn, deps) -> { data, error, loading, reload }
│   ├── roles.js                 role names and labels
│   ├── pages/                   login, home (with /health status), not found
│   └── styles.css               design tokens and shared styles
└── pages/
    ├── batches/                 Person 1
    ├── monitoring/              Person 2
    └── verification/            Person 3: scan, verdict, documents
```

## Adding your pages (Person 1 and Person 2)

Create `src/pages/<your folder>/routes.jsx`. The shell picks it up: there is no shared router file to edit.

```jsx
import { ROLES } from '../../app/roles.js'
import BatchListPage from './BatchListPage.jsx'
import BatchDetailPage from './BatchDetailPage.jsx'

export const routes = [
  // roles omitted = any signed-in user. nav = a link in the sidebar (only for paths without parameters).
  { path: '/batches', element: <BatchListPage />, roles: ['manufacturer', 'distributor', 'pharmacy', 'regulator'], nav: { label: 'Batches', order: 10 } },
  { path: '/batches/:batchId', element: <BatchDetailPage /> },
]
```

Call the API only through the client; errors are thrown as `ApiError` (`status`, `code`, `message`, `details`):

```jsx
import { api } from '../../app/api/client.js'
import { useAsync } from '../../app/hooks.js'
import { useAuth } from '../../app/auth/AuthContext.jsx'

const { user, role } = useAuth()
const list = useAsync(() => api.get('/batches', { query: { status: 'IN_STOCK', limit: 20 } }), [])
await api.post(`/batches/${id}/certify`)
```

Reuse from the verification slice (for example in the batch detail page):

```jsx
import { DocumentsPanel, QrCodeCard, IntegrityBadge } from '../verification'
<DocumentsPanel batchId={batch.batchId} />   // documents, integrity check, upload for manufacturer and regulator
<QrCodeCard batchId={batch.batchId} />       // QR code of the verification link, printable
```

Routes of the verification slice: `/verify` (scan or type a batch ID), `/verify/:batchId` (verdict), `/batches/:batchId/documents`.
Do not use these paths in other slices.

## Style

Colours, type and spacing are CSS variables at the top of `src/app/styles.css`. Fonts (IBM Plex) are bundled with
the app, no network needed. Verdict colours carry meaning (green, amber, orange, red, grey): do not reuse them for decoration.
