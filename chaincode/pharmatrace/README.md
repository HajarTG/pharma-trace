# chaincode/pharmatrace/

Go chaincode (`fabric-contract-api-go`). One file per slice so nobody edits the same file.

| Path | Owner | Content |
|------|-------|---------|
| `go.mod`, `main.go` | Person 1 | module `pharmatrace`, registers the contract |
| `access/` | Person 1 | MSP and role checks, error codes |
| `model/store.go` | Person 1 | shared state helpers (publish in week 1) |
| `model/batch.go` | Person 1 | Batch, TransferEvent |
| `model/temperature.go` | Person 2 | TemperatureReading, Alert |
| `model/document.go` | Person 3 | Document |
| `contract/contract.go` | Person 1 | `type PharmaContract struct{ contractapi.Contract }` |
| `contract/batch.go` | Person 1 | CreateBatch, CertifyBatch, ShipBatch, ReceiveBatch, RecallBatch, GetBatch, QueryBatches |
| `contract/temperature.go`, `history.go` | Person 2 | RecordTemperature (rule, alerts), GetTemperatureReadings, GetAlerts, GetBatchHistory |
| `contract/document.go`, `verify.go` | Person 3 | AddDocument, GetDocuments, CountDocuments, VerifyBatch |
| `META-INF/` | Person 1 | CouchDB indexes |

Unit tests run on a mocked stub: `make test-cc` (no network needed).
