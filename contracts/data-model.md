# Data model and chaincode contract

Status: **draft v0.2**, to be reviewed by all three members. Each owner refines the records of their slice
(marked OWNER); a change goes through a PR that all 3 approve (see `CONTRIBUTING.md`).
`openapi.yaml` uses exactly these field names.

## Changes proposed on top of spec v0.1 (to agree at kickoff)

| # | Proposal | Why |
|---|----------|-----|
| 1 | Add a `txId` field to Document, TemperatureReading, TransferEvent and Alert, filled with `stub.GetTxID()`. | `GET /history` returns a `txId` for each event, but the v0.1 records do not store one. |
| 2 | `BATCH_CREATED`, `BATCH_CERTIFIED` and `BATCH_RECALLED` events in the history come from `GetHistoryForKey(BATCH, batchId)` (each status change has a txId and timestamp). The other events come from range queries on the other records. | Those three events have no record of their own in v0.1. |
| 3 | Generate `docId`, `readingId`, `alertId`, `eventId` in the chaincode from the transaction ID (`DOC-` + first 8 characters of the txId in upper case, for example `DOC-A1B2C3D4`), not from a global counter. | A shared counter makes concurrent transactions fail with `MVCC_READ_CONFLICT`, and sensors write often. |
| 4 | Add an optional `reason` field to Alert (used by `BATCH_RECALLED`). | `RecallBatch(batchId, reason)` has nowhere to store the reason. |
| 5 | Add `POST /batches/{batchId}/documents/{docId}/verify` (check a local copy of a file against the on-chain hash). | IPFS is content-addressed: a stored file cannot change under the same CID, so "tampered document" (scenario 4) must be shown by checking a modified copy, or a document whose on-chain hash is wrong. |
| 6 | Pharmacy may also post temperature readings (`POST /temperature` roles: S, M, D, **P**). | A batch can be IN_STOCK at the pharmacy, which then has custody. |
| 7 | Add `certifiedAt` (empty until certified) to Batch, set by `CertifyBatch` (Person 1). | A RECALLED or COMPROMISED batch can come from CREATED or from CERTIFIED: only `certifiedAt` tells if it was ever certified. `VerifyBatch` reads it. |

## Conventions

- All records are JSON with a `docType` field. Go structs use the exact JSON names below.
- IDs are strings. Batch ID: `BATCH-YYYY-NNNN` (example `BATCH-2026-0001`), set by the caller.
- Timestamps: ISO 8601 UTC (`2026-12-14T09:30:00Z`). Plain dates (manufacture, expiry): `YYYY-MM-DD`.
- Temperatures: numbers in degrees Celsius, one decimal. Enums: `UPPER_SNAKE_CASE`.
- The chaincode never reads the local clock: it uses `GetTxTimestamp`. The sensor time is a separate field.

## Batch (OWNER Person 1)

```json
{
  "docType": "batch",
  "batchId": "BATCH-2026-0001",
  "gtin": "03400930000001",
  "drugName": "Insulin glargine 100 IU/mL",
  "lotNumber": "LOT-A4821",
  "manufacturerOrg": "ManufacturerMSP",
  "quantity": 5000,
  "manufactureDate": "2026-11-20",
  "expiryDate": "2028-11-19",
  "storageMinC": 2.0,
  "storageMaxC": 8.0,
  "status": "CERTIFIED",
  "currentOwnerOrg": "ManufacturerMSP",
  "pendingRecipientOrg": "",
  "excursionCount": 0,
  "createdBy": "manufacturer1",
  "createdAt": "2026-12-14T09:00:00Z",
  "updatedAt": "2026-12-14T09:30:00Z"
}
```

`status` is one of `CREATED, CERTIFIED, IN_TRANSIT, IN_STOCK, COMPROMISED, RECALLED`.
`pendingRecipientOrg` is set only while `IN_TRANSIT`. `excursionCount` counts out-of-range readings.

### Status state machine

| From | Action | To | Who |
|------|--------|----|-----|
| (none) | CreateBatch | CREATED | Manufacturer |
| CREATED | CertifyBatch (needs at least 1 document) | CERTIFIED | Regulator |
| CERTIFIED or IN_STOCK | ShipBatch | IN_TRANSIT | Current owner |
| IN_TRANSIT | ReceiveBatch | IN_STOCK | Pending recipient |
| any non-final | temperature rule (automatic) | COMPROMISED | Chaincode |
| any non-final | RecallBatch | RECALLED | Regulator |

`COMPROMISED` and `RECALLED` are final (no ship, no receive). Documents and readings can still be added
for audit, except on a `RECALLED` batch.

Temperature rule v1: a reading outside `[storageMinC, storageMaxC]` is stored with `outOfRange = true`,
creates an Alert and increments `excursionCount`. At `MAX_EXCURSIONS` (constant, default 1) the batch becomes
`COMPROMISED`. Keep the threshold in one constant so a duration-based rule can replace it later.

## Document (OWNER Person 3)

```json
{
  "docType": "document",
  "docId": "DOC-0001",
  "batchId": "BATCH-2026-0001",
  "documentType": "CERTIFICATE_OF_ANALYSIS",
  "filename": "coa-lot-a4821.pdf",
  "mimeType": "application/pdf",
  "sizeBytes": 182340,
  "cid": "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
  "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "uploadedBy": "manufacturer1",
  "uploadedByOrg": "ManufacturerMSP",
  "uploadedAt": "2026-12-14T09:10:00Z",
  "txId": "d4e5f6..."
}
```

`documentType`: `CERTIFICATE_OF_ANALYSIS, GMP_CERTIFICATE, REGULATORY_APPROVAL, SHIPPING_DOCUMENT, OTHER`.
Both the CID and the SHA-256 are stored on-chain. Trust comes from the on-chain hash, not from IPFS.

## TemperatureReading (OWNER Person 2)

```json
{
  "docType": "temperatureReading",
  "readingId": "TR-000123",
  "batchId": "BATCH-2026-0001",
  "sensorId": "SENSOR-01",
  "temperatureC": 4.6,
  "humidityPct": 45.0,
  "measuredAt": "2026-12-14T10:15:00Z",
  "location": "Truck 12, Tangier-Casablanca",
  "outOfRange": false,
  "recordedAt": "2026-12-14T10:15:04Z",
  "txId": "..."
}
```

`measuredAt` comes from the sensor, `recordedAt` is the blockchain transaction time. `humidityPct` is optional.

## TransferEvent (OWNER Person 1)

```json
{
  "docType": "transferEvent",
  "eventId": "TE-0001",
  "batchId": "BATCH-2026-0001",
  "type": "SHIPPED",
  "fromOrg": "ManufacturerMSP",
  "toOrg": "DistributorMSP",
  "location": "Factory dock, Casablanca",
  "notes": "Refrigerated truck 12",
  "actor": "manufacturer1",
  "timestamp": "2026-12-14T11:00:00Z",
  "txId": "..."
}
```

`type` is `SHIPPED` or `RECEIVED`. A `RECEIVED` event has the same `fromOrg`/`toOrg` as its `SHIPPED` event.

## Alert (OWNER Person 2)

```json
{
  "docType": "alert",
  "alertId": "AL-0001",
  "batchId": "BATCH-2026-0001",
  "alertType": "TEMPERATURE_EXCURSION",
  "readingId": "TR-000131",
  "temperatureC": 11.2,
  "allowedMinC": 2.0,
  "allowedMaxC": 8.0,
  "reason": "",
  "timestamp": "2026-12-14T12:40:00Z",
  "txId": "..."
}
```

`alertType`: `TEMPERATURE_EXCURSION, BATCH_RECALLED`.

## Ledger keys (composite keys, one range query lists a batch's records)

| Record | Key (object type, attributes) |
|--------|-------------------------------|
| Batch | `BATCH`, batchId |
| Document | `DOC`, batchId, docId |
| TemperatureReading | `TEMP`, batchId, measuredAt, readingId |
| TransferEvent | `TRANSFER`, batchId, timestamp, eventId |
| Alert | `ALERT`, batchId, alertId |

CouchDB indexes (`chaincode/pharmatrace/META-INF`): status, currentOwnerOrg, drugName, docType.

## Chaincode functions

All functions take and return JSON strings. Submit = changes state. Evaluate = read-only.

| Function | Type | Allowed callers | Owner |
|----------|------|-----------------|-------|
| CreateBatch(batchJSON) | Submit | Manufacturer | P1 |
| CertifyBatch(batchId) | Submit | Regulator | P1 |
| ShipBatch(batchId, toOrg, location, notes) | Submit | Current owner | P1 |
| ReceiveBatch(batchId, location, notes) | Submit | Pending recipient | P1 |
| RecallBatch(batchId, reason) | Submit | Regulator | P1 |
| GetBatch(batchId) | Evaluate | Any org | P1 |
| QueryBatches(filterJSON) | Evaluate | Any org (limit + bookmark) | P1 |
| RecordTemperature(readingJSON) | Submit | Sensor role, or the org holding custody | P2 |
| GetTemperatureReadings(batchId) | Evaluate | Any org | P2 |
| GetAlerts(batchId) | Evaluate | Any org (empty batchId = all) | P2 |
| GetBatchHistory(batchId) | Evaluate | Any org | P2 |
| AddDocument(documentJSON) | Submit | Manufacturer, Regulator | P3 |
| GetDocuments(batchId) | Evaluate | Any org | P3 |
| VerifyBatch(batchId) | Evaluate | Any org | P3 |

Events emitted: `BatchCreated, BatchCertified, BatchShipped, BatchReceived, TemperatureAlert, BatchRecalled`.

### Error codes

Chaincode errors start with one of: `ERR_VALIDATION` (400), `ERR_NOT_FOUND` (404), `ERR_FORBIDDEN` (403),
`ERR_ALREADY_EXISTS` (409), `ERR_INVALID_STATE` (409). The backend maps them to HTTP statuses.
Missing or bad token is 401, Fabric or IPFS unreachable is 502.

### Cross-slice helpers

- Person 1 publishes `model/store.go` and `access/` first (others read and update batches through them).
- Person 3 exposes a document-count helper in `contract/document.go` (needed by `CertifyBatch`).
- Person 2 sets `COMPROMISED` through Person 1's helper.

## Verdict rules (OWNER Person 3)

Priority from highest to lowest: `NOT_FOUND` (no record, HTTP 200) > `RECALLED` > `COMPROMISED` >
`SUSPICIOUS` (never certified, expired, document hash mismatch, inconsistent custody chain) > `AUTHENTIC`.
The chaincode `VerifyBatch` does the on-chain checks; the API adds the IPFS hash checks and may downgrade to
`SUSPICIOUS`. `reasons` holds codes: `NOT_CERTIFIED, EXPIRED, DOCUMENT_HASH_MISMATCH, CUSTODY_INCONSISTENT,
TEMPERATURE_EXCURSION, RECALLED`.

## Roles and organizations

| Role | Org (MSP ID) | Seeded dev user |
|------|--------------|-----------------|
| manufacturer | ManufacturerMSP | manufacturer1 |
| distributor | DistributorMSP | distributor1 |
| pharmacy | PharmacyMSP | pharmacy1 |
| regulator | RegulatorMSP | regulator1 |
| sensor | (any org, role attribute `sensor`) | sensor1 |

Channel `pharmachannel`, chaincode `pharmatrace`, one Raft orderer, CouchDB state database.
