# PharmaTrace: pharmaceutical traceability and cold-chain monitoring

A medicine batch is followed from the manufacturer to the pharmacy. Every transfer is recorded on a **Hyperledger
Fabric** blockchain, temperature readings from sensors are checked against the allowed range, documents (certificates)
are stored on **IPFS** with their SHA-256 on the blockchain, and anyone with a login can scan the QR code of a package
and get an authenticity verdict: *authentic, suspicious, cold chain broken, recalled, or not registered*.

Stack: Go chaincode, Node.js (Express) REST API, React (Vite) web app, IPFS (Kubo), CouchDB, Docker.

- Design details: [`docs/architecture.md`](docs/architecture.md)
- Shared contracts (read these first): [`contracts/data-model.md`](contracts/data-model.md) and [`contracts/openapi.yaml`](contracts/openapi.yaml)
- How we work (branches, PRs, reviews): [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Demo scenarios: [`demo/scenarios.md`](demo/scenarios.md)

## 1. Who does what

The work is split in vertical slices: each person owns one feature end to end (chaincode, API routes, UI pages) plus one
shared platform task, so everyone writes Go, Node.js and React.

| | Person 1: Custody | Person 2: Cold chain | Person 3: Verification |
|---|---|---|---|
| **Platform task** | Fabric network (4 orgs, CAs, channel, scripts), chaincode skeleton and shared helpers | Backend core: Express app, JWT login and roles, Fabric Gateway service, error mapping, `/health` | Frontend shell (login, role-based routing, API client, layout), repository, Prism mock server, IPFS node |
| **Feature** | Batch lifecycle: create, certify, ship, receive, recall | Temperature readings and rule, alerts, batch timeline | Documents on IPFS, hash checks, authenticity verdict, QR scan |
| **Chaincode** | CreateBatch, CertifyBatch, ShipBatch, ReceiveBatch, RecallBatch, GetBatch, QueryBatches | RecordTemperature, GetTemperatureReadings, GetAlerts, GetBatchHistory | AddDocument, GetDocuments, CountDocuments, VerifyBatch |
| **API** | `/batches` and its actions | `/auth/login`, `/health`, `/batches/{id}/temperature`, `/alerts`, `/batches/{id}/history` | documents (upload, list, file, verify), `/batches/{id}/verify` |
| **UI** | Batch list, detail, create form, role actions | Timeline, temperature chart, alerts page | Document viewer with integrity badge, QR scan, verdict page |
| **Also** | Sample data, Fabric README | Sensor simulator, helps Person 1 on the network | IPFS node, demo script |
| **Demo scenarios** | 1 (normal batch), 5 (illegal action) | 2 (cold-chain breach) | 3 (counterfeit), 4 (tampered document) |

Shared duties: each person tests their own slice, writes the records and API paths of their slice in `contracts/`,
reviews in a circle (1 reviews 2, 2 reviews 3, 3 reviews 1), takes a turn as integration lead each week, writes their
report chapter, and presents their slice at the defense.

## 2. Repository structure and who fills each folder

```
pharma-trace/
├── README.md, CONTRIBUTING.md, .gitignore, .env.example     Person 3 (.env.example: all three)
├── docker-compose.yml, Makefile                              Person 3
├── .github/                                                  Person 3 (CODEOWNERS, PR template)
│
├── contracts/                      SHARED: a change needs the approval of all 3
│   ├── data-model.md               each person writes the records of their slice
│   ├── openapi.yaml                each person writes the paths of their slice; Person 3 merges and runs the mock
│   └── sample-data/                Person 1
│
├── fabric-network/                 Person 1 (Person 2 pairs in phase 1)
│   ├── config/                     crypto config, configtx, compose files
│   ├── scripts/                    up.sh, down.sh, deploy-chaincode.sh, add-user.sh
│   └── README.md                   how to start, reset, add a user, ports
│
├── chaincode/pharmatrace/          Go chaincode, one file per slice
│   ├── go.mod, main.go             Person 1
│   ├── access/                     Person 1: MSP and role checks, error codes
│   ├── model/
│   │   ├── store.go, batch.go      Person 1
│   │   ├── temperature.go          Person 2
│   │   └── document.go             Person 3
│   ├── contract/
│   │   ├── contract.go, batch.go   Person 1
│   │   ├── temperature.go, history.go                         Person 2
│   │   └── document.go, document_logic.go, verify.go, verdict.go, errors.go (+ tests)   Person 3
│   └── META-INF/                   Person 1: CouchDB indexes
│
├── backend/                        Node.js REST API
│   ├── package.json, Dockerfile, src/app.js, src/config/      Person 2
│   ├── src/middleware/             Person 2: auth.js, errors.js
│   ├── src/services/
│   │   ├── fabric.js               Person 2
│   │   └── ipfs.js, verify.js      Person 3
│   ├── src/routes/
│   │   ├── auth.js, monitoring.js  Person 2
│   │   ├── batches.js              Person 1
│   │   └── documents.js, verification.js   Person 3
│   ├── src/utils/httpError.js      Person 3 (shared helpers: HttpError, paginate, asyncHandler)
│   └── test/                       each person tests their own routes
│
├── sensor-simulator/               Person 2: simulate.js (normal and excursion profiles)
│
├── frontend/                       React + Vite
│   ├── package.json, vite.config.js, index.html, public/      Person 3
│   └── src/
│       ├── app/                    Person 3: shell, router, login, API client, layout
│       └── pages/
│           ├── batches/            Person 1: batch list, detail, create form, role actions
│           ├── monitoring/         Person 2: timeline, temperature chart, alerts
│           └── verification/       Person 3: scan, verdict, documents
│
├── demo/                           Person 3: run-scenarios.mjs, seed.sh, scenarios.md (each person writes the steps of their scenarios)
└── docs/                           architecture.md (shared), report/ (one chapter per person)
```

Each folder also has its own short `README.md` that says who owns it and what goes in it.

## 3. What the three slices need from each other

| From | To | What | Where |
|------|----|------|-------|
| Person 1 | all | `model/store.go` and `access/` (publish in week 1), `contract/contract.go` with `type PharmaContract struct{ contractapi.Contract }`, `certifiedAt` on Batch | chaincode |
| Person 3 | Person 1 | `CountDocuments(ctx, batchID) (int, error)`: `CertifyBatch` needs at least one document | `contract/document.go` |
| Person 2 | Person 1 | `RecordTemperature` sets COMPROMISED through Person 1's helper | chaincode |
| Person 2 | Person 1, 3 | `fabric.evaluate(user, fn, ...args)` (returns parsed JSON) and `fabric.submit(user, fn, ...args)` (returns `{ result, txId }`) | `services/fabric.js` |
| Person 2 | Person 1, 3 | `auth.requireRole(...roles)` middleware that sets `req.user = { username, role, org }`; an error middleware that renders `err.status`, `err.code`, `err.message`, `err.details` as `{ "error": { code, message, details } }` | `middleware/` |
| Person 2 | Person 3 | `GET /health` calls `ipfs.ping()`; `app.js` mounts `documentsRouter` and `verificationRouter` | `app.js` |
| Person 3 | Person 1, 2 | Frontend shell: add pages by exporting a `routes` array in `src/pages/<yourfolder>/routes.jsx` (no shared file to edit). API client `src/app/api/client.js`. Reusable `DocumentsPanel`, `QrCodeCard`, `IntegrityBadge` | `frontend/` |
| Person 3 | all | Prism mock of the whole API from week 1, with named examples per role and per verdict | `make mock-api` |

Mounting Person 3's routes in `backend/src/app.js` (Person 2):

```js
import { createIpfsClient } from './services/ipfs.js'
import { documentsRouter } from './routes/documents.js'
import { verificationRouter } from './routes/verification.js'

const ipfs = createIpfsClient({ apiUrl: process.env.IPFS_API_URL })
app.use('/api/v1', documentsRouter({ fabric, ipfs, auth, maxUploadBytes: Number(process.env.MAX_UPLOAD_MB || 10) * 1024 * 1024, demoMode: process.env.DEMO_MODE === 'true' }))
app.use('/api/v1', verificationRouter({ fabric, ipfs, auth }))
```

## 4. Prerequisites

- Docker and Docker Compose, Git, Make
- Node.js 20 LTS or newer
- Go 1.22 or newer (chaincode and its tests)
- Fabric 2.5 LTS binaries and images (Person 1 documents the install in `fabric-network/README.md`)

## 5. Quick start

```bash
cp .env.example .env          # fill in the passwords and JWT_SECRET
make help                     # all targets

# A. Frontend or API work without any blockchain (works from day 1)
make mock-api                 # Prism mock of contracts/openapi.yaml on :4010
#   in .env: VITE_API_URL=http://localhost:4010   (the mock has no /api/v1 prefix)
make web-dev                  # React app on http://localhost:5173

# B. Full stack
./fabric-network/scripts/install.sh   # once: Fabric programs and Docker images
make network-up               # Fabric network and channel   (Person 1)
make cc-deploy                # deploy the pharmatrace chaincode
make ipfs-up                  # IPFS node
make api-dev                  # REST API on :4000 (FABRIC_MODE=real in .env)
make web-dev                  # React app on :5173
make scenarios                # run the five acceptance scenarios
make demo                     # reset everything, then run the scenarios
```

With the mock, log in with any password; **the username picks the role** (`manufacturer1`, `distributor1`, `pharmacy1`,
`regulator1`, `sensor1`). On the verdict page add `?mock=SUSPICIOUS` (or `AUTHENTIC`, `COMPROMISED`, `RECALLED`,
`NOT_FOUND`) to see each verdict.

## 6. Ports

| Service | Port |
|---------|------|
| REST API | 4000 (`/api/v1`) |
| Prism mock (same paths, **no** `/api/v1` prefix) | 4010 |
| Frontend (Vite) | 5173 |
| IPFS API (localhost only) | 5001 |
| IPFS gateway | 8081 |
| Fabric peers, orderer, CouchDB | see `fabric-network/README.md` |

## 7. Environment variables

All are in `.env.example`. Whoever adds a variable to the code adds it there in the same PR.

| Variable | Used by | Meaning |
|----------|---------|---------|
| `API_PORT`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN` | backend (P2) | API settings |
| `SEED_PASSWORD_<USER>` | backend, demo | passwords of the 5 seeded users |
| `FABRIC_*` | backend (P2), network (P1) | channel, chaincode, wallet, peer endpoints |
| `IPFS_API_URL`, `IPFS_GATEWAY_URL`, `MAX_UPLOAD_MB` | backend (P3) | IPFS node and upload limit |
| `DEMO_MODE` | backend (P3) | **demo only**: allows the `X-Demo-Tamper` header (scenario 4). Keep `false` otherwise |
| `VITE_API_URL` | frontend | real API or Prism mock |
| `SIM_*` | sensor simulator (P2), demo | API URL and sensor login |

## 8. Git workflow in short

1. Person 3 pushes the first commit to `main` (this repository skeleton). Protect `main` in GitHub: pull request + code-owner review.
2. Everyone creates a branch named after themselves and the topic: `p1/chaincode-lifecycle`, `p2/temperature-rule`, `p3/frontend-shell`.
3. Open small pull requests, get one review (circle: 1 reviews 2, 2 reviews 3, 3 reviews 1), squash merge, at least every few days.
4. Commit messages: `type(scope): message`, for example `feat(web): add verdict page`.
5. A change to `contracts/` goes first, in its own PR approved by all three. Then the code.

## 9. Tests

| Command | What |
|---------|------|
| `make test-cc` | Go unit tests on pure logic and a mocked stub, no network needed |
| `make test-api` | API tests with a fake Fabric service and a fake IPFS node |
| `make test-web` | Frontend unit tests (Vitest) |
| `make scenarios` | The five acceptance scenarios against the running stack |

## 10. The five acceptance scenarios

1. **Normal batch**: create, upload a certificate, certify, ship to the distributor, then to the pharmacy, normal temperatures. Verdict `AUTHENTIC`. (Person 1)
2. **Cold-chain breach**: a 11.2 C reading for a 2 to 8 C drug. Alert, batch `COMPROMISED`, shipping refused, verdict `COMPROMISED`. (Person 2)
3. **Counterfeit**: the pharmacist scans a QR code with a batch ID that was never registered. Verdict `NOT_FOUND`. (Person 3)
4. **Tampered document**: a changed copy fails the check, and a document whose hash does not match the stored file makes the batch `SUSPICIOUS`. (Person 3)
5. **Illegal action**: a pharmacy user certifies a batch, or the distributor receives a batch addressed to the pharmacy. Both get 403. (Person 1)

## 11. Open decisions (settle at kickoff)

- Fabric 2.5 LTS and 4 organizations: realistic? Fallback: 3 organizations, the regulator as read-only observer.
- Temperature rule: one reading (`MAX_EXCURSIONS = 1`) or a duration-based rule.
- Real sensor (ESP32 + DS18B20) or simulator only (safe default).
- Must the frontend work on a phone (QR scan needs HTTPS or `localhost`)?
- Language of the report and of the user interface.
- The seven proposals at the top of `contracts/data-model.md` (`txId` on records, IDs from the transaction ID, `reason` on alerts, check of a local copy, pharmacy readings, `certifiedAt`).

## 12. Troubleshooting

- **Port already in use**: change it in `.env` (the IPFS gateway uses 8081 because 8080 is often taken).
- **Camera does not start**: browsers allow the camera only on HTTPS or `localhost`. Type the batch ID instead, or serve Vite over HTTPS.
- **IPFS upload fails (502)**: run `make ipfs-up` and check `http://localhost:5001/api/v0/id` (POST).
- **Never commit** `.env`, `wallet/`, private keys or Fabric crypto material (they are in `.gitignore`).
