# backend/

Node.js (Express) REST API. Needs Node 20+.

| Path | Owner | Content |
|------|-------|---------|
| `package.json`, `Dockerfile`, `src/app.js`, `src/config/` | Person 2 | app setup, configuration |
| `src/middleware/auth.js`, `errors.js` | Person 2 | JWT login, `requireRole`, error format |
| `src/services/fabric.js` | Person 2 | Fabric Gateway: `evaluate`, `submit` |
| `src/routes/auth.js`, `monitoring.js` | Person 2 | login, health, temperature, alerts, history |
| `src/routes/batches.js` | Person 1 | batch lifecycle routes |
| `src/services/ipfs.js`, `verify.js` | Person 3 | IPFS client, SHA-256 checks, verdict |
| `src/routes/documents.js`, `verification.js` | Person 3 | document and verdict routes |
| `src/utils/httpError.js` | Person 3 | `HttpError`, `paginate`, `asyncHandler` (everyone may use it) |
| `test/` | everyone | each person tests their routes (`make test-api`) |

Person 2 must install the dependency of Person 3's routes: `npm i multer`.
