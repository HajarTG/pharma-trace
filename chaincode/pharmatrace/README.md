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

The chaincode runs in its own container ("chaincode as a service"). After a change in the Go code, run
`fabric-network/scripts/deploy-chaincode.sh` again: the version number increases by itself.

For Person 3 (`contract/document.go`, `verify.go`):

- read and write with `model.Put`, `model.List`, `model.GetBatch`; IDs and dates with `model.NewID`, `model.TxTime`;
- store documents under the key `model.KeyDocument`, batchId, docId (`CertifyBatch` counts these keys);
- return errors with `access.Fail(access.ErrValidation, "...")`; read the caller with `access.GetCaller(ctx)`;
- add read-only functions to `GetEvaluateTransactions` in `contract/contract.go`.
