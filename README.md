# Pharma Trace

Decentralized pharmaceutical traceability and cold-chain monitoring system.
Hyperledger Fabric (Go chaincode), IPFS, Node.js REST API, React web app.

The full technical specification (architecture, data model, chaincode functions, REST API) is the shared
spec document of the team. `contracts/` holds the machine-readable parts of it.

## Team and slices

| | Person 1: Custody | Person 2: Cold chain | Person 3: Verification |
|---|---|---|---|
| Platform task | Fabric network, chaincode skeleton | Backend core | Frontend core, repo, mock server |
| Feature | Batch lifecycle and custody | Temperature, alerts, timeline | Documents, hash checks, verdict |

## Repository layout

| Folder | What is inside | Owner |
|---|---|---|
| `contracts/` | Data model, `openapi.yaml`, sample JSON. Changes need all 3 approvals | Shared |
| `fabric-network/` | Fabric network config and scripts | Person 1 |
| `chaincode/pharmatrace/` | Go chaincode, one file per slice | See CODEOWNERS |
| `backend/` | Node.js REST API | Person 2 (core), each slice owner (routes) |
| `sensor-simulator/` | Temperature readings generator | Person 2 |
| `frontend/` | React app | Person 3 (shell), each slice owner (pages) |
| `demo/` | Demo scenarios and seed data | Person 3 and others |
| `docs/` | Git workflow and architecture notes | Shared |
| `report/` | One report chapter file per person | Shared |

## Prerequisites

- Git
- Docker and Docker Compose
- Node.js 20 LTS or newer
- Go 1.21 or newer (chaincode)

## Quick start (what works today)

```bash
cp .env.example .env        # then adjust values
make ipfs-up                # IPFS node on :5001 (API) and :8081 (gateway)
make mock-api               # Prism mock of the REST API on :4010
```

Check IPFS is running:

```bash
curl -X POST http://127.0.0.1:5001/api/v0/version
```

Run `make help` to list all targets.

## Ports

| Service | Port |
|---|---|
| REST API | 4000 |
| Mock API (Prism) | 4010 |
| Frontend (Vite) | 5173 |
| IPFS API | 5001 |
| IPFS gateway | 8081 |
| Fabric peers, orderer, CouchDB | see `fabric-network/README.md` |

## Workflow

Read `docs/GIT_WORKFLOW.md` before your first commit.
