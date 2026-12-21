# Architecture

Version 0.2 (draft). Based on the technical specification v0.1 of 14 December 2026. Changes to the shared
interfaces go in `contracts/` first.

## Components

```mermaid
flowchart LR
  web["React web app<br/>(frontend/)"] -- "HTTPS / JSON" --> api["REST API, Node.js<br/>(backend/)<br/>JWT + roles, Fabric Gateway,<br/>IPFS client, SHA-256"]
  sim["Sensor simulator / ESP32"] -- "POST /temperature" --> api
  api -- "gRPC (Fabric Gateway)" --> fabric["Hyperledger Fabric<br/>channel pharmachannel<br/>chaincode pharmatrace (Go)<br/>4 orgs + Raft orderer"]
  api -- "HTTP (IPFS API)" --> ipfs["IPFS node (Kubo)<br/>stores files, returns CID"]
```

## Responsibilities

| Component | Lead | Does | Does not do |
|-----------|------|------|-------------|
| Fabric network and chaincode skeleton | Person 1 (Person 2 pairs in phase 1) | Network, identities, access control, shared state helpers | Feature logic of other slices |
| Chaincode feature functions | Slice owner | Business rules and state changes, with unit tests | Files, HTTP, UI |
| Backend core | Person 2 | JWT auth, Fabric Gateway service, error mapping | Business rules (they live in the chaincode) |
| REST routes | Slice owner | Translate REST calls of their slice into chaincode calls | Business rules |
| IPFS node and hash checks | Person 3 | Store documents, return the CID, recompute SHA-256 | Provide trust (trust comes from the on-chain hash) |
| Sensor simulator | Person 2 | Generate readings and send them to the API | Write to Fabric directly |
| React web app | Person 3 (shell), slice owners (pages) | UI, QR scan, charts, call only the REST API | Talk to Fabric or IPFS directly |

## Key decisions

- On-chain: metadata, status, custody events, readings, alerts, document hashes. Off-chain (IPFS): the files.
- Documents: CID and SHA-256 are both stored on-chain. The SHA-256 lets anyone re-check a file independently of IPFS.
- One channel (`pharmachannel`), one chaincode (`pharmatrace`). No private data collections in v1.
- Identity: one Fabric CA per organization. Users have a certificate attribute `role`
  (manufacturer, distributor, pharmacy, regulator, sensor). The chaincode reads MSP ID and role from the caller.
- API identities (v1 simplification): one wallet identity per user, users seeded from config, no registration screen.
- State database: CouchDB (rich queries, for example list batches by status).
- Determinism: no local clock in the chaincode, use `GetTxTimestamp`. The sensor timestamp is a separate field.
- Versions: Fabric 2.5 LTS, `fabric-contract-api-go`, `@hyperledger/fabric-gateway`.

## Network topology

| Organization | MSP ID | Peers | Role |
|--------------|--------|-------|------|
| Manufacturer | ManufacturerMSP | 1 | Creates batches, uploads documents |
| Distributor | DistributorMSP | 1 | Receives and ships batches |
| Pharmacy | PharmacyMSP | 1 | Final receiver, verifies batches |
| Regulator | RegulatorMSP | 1 | Certifies, recalls, audits |

One Raft orderer. The Fabric `test-network` sample only has 2 organizations, so extending it to 4 is the riskiest
setup task (Person 1, with Person 2). It starts in week 1 and nothing else waits for it: everyone tests the
chaincode on a mocked stub first.

## Phases

0. Kickoff (all three): review contracts, settle the open decisions below, create the repository.
1. Platform (weeks 1 and 2): network + skeleton (P1), backend core (P2), frontend shell + mock + IPFS (P3), lifecycle,
   temperature and document functions with unit tests.
2. Slices: routes and pages against the real network.
3. Integration: replace mocks with real services, rotating lead, run the five scenarios.
4. Hardening: tests, demo script, report, defense rehearsal.

Rebalancing checkpoint at the end of phase 1: move one of the batch timeline (P2 to P1), the QR scan page
(P3 to P1) or the sensor simulator (P2 to P3) if someone is overloaded.

## Open decisions (tick at kickoff)

- [ ] Fabric 2.5 LTS, 4 organizations realistic? Fallback: 3 organizations, regulator as read-only observer.
- [ ] Temperature rule: one reading (`MAX_EXCURSIONS = 1`) or a duration-based rule.
- [ ] Real sensor (ESP32 + DS18B20) or simulator only (safe default).
- [ ] Must the frontend work on mobile (QR scanning from a phone camera)?
- [ ] Language of the report and of the user interface.
- [ ] Accept the six proposals at the top of `contracts/data-model.md`.

## Notes for Person 3

### Notes for the QR scan page

- Browsers only allow camera access (`getUserMedia`) on HTTPS or `localhost`. To test on a real phone against the Vite dev
  server, serve it over HTTPS (for example `@vitejs/plugin-basic-ssl`) or use a tunnel.
- QR content: the `batchId` only (or a URL like `https://<host>/verify/BATCH-2026-0001`). The verdict always comes
  from the API, never from the QR code itself.

### Demo scenario 4 (tampered document)

IPFS is content-addressed: a file cannot change under the same CID. So the demo should show one of these:
(a) the pharmacist uploads a modified copy to `POST .../documents/{docId}/verify` and the hash does not match, or
(b) the seed script registers a document whose on-chain SHA-256 differs from the file stored on IPFS, and the batch
verdict becomes `SUSPICIOUS` with `DOCUMENT_HASH_MISMATCH`. Both are implemented by Person 3: (a) is `POST .../documents/{docId}/verify`; (b) needs `DEMO_MODE=true` on the API and the header `X-Demo-Tamper: true` on the upload, and must never be on outside the demo.
