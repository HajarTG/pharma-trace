# backend/

Node.js (Express) REST API. Needs Node 20+.

| Path | Owner | Content |
|------|-------|---------|
| `package.json`, `Dockerfile`, `src/app.js`, `src/config/` | Person 2 | app setup, configuration |
| `src/middleware/auth.js`, `errors.js`, `validate.js` | Person 2 | JWT login, `requireRole`, error format, input checks |
| `src/server.js` | Person 2 | entry point |
| `src/services/fabric.js`, `fabric.fake.js` | Person 2 | Fabric Gateway: `evaluate`, `submit`; in-memory simulation |
| `src/routes/auth.js`, `monitoring.js` | Person 2 | login, health, temperature, alerts, history |
| `src/routes/batches.js` | Person 1 | batch lifecycle routes |
| `src/services/ipfs.js`, `verify.js` | Person 3 | IPFS client, SHA-256 checks, verdict |
| `src/routes/documents.js`, `verification.js` | Person 3 | document and verdict routes |
| `src/utils/httpError.js` | Person 3 | `HttpError`, `paginate`, `asyncHandler` (everyone may use it) |
| `test/` | everyone | each person tests their routes (`make test-api`) |

## Run

```bash
cp .env.example .env      # from the project root; then set JWT_SECRET and the SEED_PASSWORD_* values
cd backend
npm install
npm test
npm run dev               # http://localhost:4000/api/v1/health
```

| `FABRIC_MODE` in `.env` | Meaning |
|---|---|
| `fake` | in-memory simulation (`src/services/fabric.fake.js`), no Docker needed, data lost on restart |
| `real` | the Fabric network. Needs `fabric-network/scripts/up.sh` and `deploy-chaincode.sh` first |

`up.sh` creates `backend/wallet/` (never committed): `<username>/cert.pem`, `<username>/key.pem` and `tls/<OrgMSP>.pem`.
Restart the API after each `up.sh`: the identities have changed.

`src/app.js` loads the files of Person 3 automatically when they exist.
