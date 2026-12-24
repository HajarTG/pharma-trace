package contract

// Document functions (Person 3): AddDocument, GetDocuments and the CountDocuments helper used by CertifyBatch.
//
// Assumption to confirm with Person 1: one contract type registered in main.go, declared in contract/contract.go:
//
//	type PharmaContract struct{ contractapi.Contract }
//
// Each slice adds its methods to it from its own file. If Person 1 prefers one contract per slice, only the
// receiver type of the methods below changes.

import (
	"encoding/json"
	"sort"
	"time"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

	"pharmatrace/model"
)

// Key of a Batch: composite key BATCH, batchId (data-model.md). Person 1's store.go may replace this helper.
const batchKeyType = "BATCH"

func readBatchView(ctx contractapi.TransactionContextInterface, batchID string) (*batchView, error) {
	key, err := ctx.GetStub().CreateCompositeKey(batchKeyType, []string{batchID})
	if err != nil {
		return nil, err
	}
	raw, err := ctx.GetStub().GetState(key)
	if err != nil {
		return nil, err
	}
	if raw == nil {
		return nil, nil
	}
	var b batchView
	if err := json.Unmarshal(raw, &b); err != nil {
		return nil, err
	}
	return &b, nil
}

// txTime is the transaction timestamp: the chaincode never reads the local clock (determinism).
func txTime(ctx contractapi.TransactionContextInterface) (time.Time, error) {
	ts, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return time.Time{}, err
	}
	return time.Unix(ts.GetSeconds(), int64(ts.GetNanos())).UTC(), nil
}

// callerName is the enrollment ID of the caller (for example "manufacturer1"), else the certificate ID.
func callerName(ctx contractapi.TransactionContextInterface) (string, error) {
	id := ctx.GetClientIdentity()
	if v, found, err := id.GetAttributeValue("hf.EnrollmentID"); err == nil && found && v != "" {
		return v, nil
	}
	return id.GetID()
}

// AddDocument records the metadata (CID + SHA-256) of a file that the API already stored on IPFS.
// Callers: Manufacturer, Regulator. Not allowed on a RECALLED batch.
func (c *PharmaContract) AddDocument(ctx contractapi.TransactionContextInterface, documentJSON string) (string, error) {
	msp, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return "", err
	}
	if !canAddDocument(msp) {
		return "", codedError(ErrForbidden, "only the manufacturer or the regulator can add documents")
	}

	in, err := parseAddDocumentInput(documentJSON)
	if err != nil {
		return "", err
	}

	batch, err := readBatchView(ctx, in.BatchID)
	if err != nil {
		return "", err
	}
	if batch == nil {
		return "", codedError(ErrNotFound, "batch %s does not exist", in.BatchID)
	}
	if batch.Status == "RECALLED" {
		return "", codedError(ErrInvalidState, "batch %s is recalled: documents can no longer be added", in.BatchID)
	}

	at, err := txTime(ctx)
	if err != nil {
		return "", err
	}
	by, err := callerName(ctx)
	if err != nil {
		return "", err
	}
	doc := buildDocument(in, ctx.GetStub().GetTxID(), by, msp, at)

	key, err := ctx.GetStub().CreateCompositeKey(model.DocKeyType, []string{doc.BatchID, doc.DocID})
	if err != nil {
		return "", err
	}
	existing, err := ctx.GetStub().GetState(key)
	if err != nil {
		return "", err
	}
	if existing != nil {
		return "", codedError(ErrAlreadyExists, "document %s already exists", doc.DocID)
	}

	raw, err := json.Marshal(doc)
	if err != nil {
		return "", err
	}
	if err := ctx.GetStub().PutState(key, raw); err != nil {
		return "", err
	}
	return string(raw), nil
}

func listDocuments(ctx contractapi.TransactionContextInterface, batchID string) ([]model.Document, error) {
	it, err := ctx.GetStub().GetStateByPartialCompositeKey(model.DocKeyType, []string{batchID})
	if err != nil {
		return nil, err
	}
	defer it.Close()

	docs := []model.Document{}
	for it.HasNext() {
		kv, err := it.Next()
		if err != nil {
			return nil, err
		}
		var d model.Document
		if err := json.Unmarshal(kv.Value, &d); err != nil {
			return nil, err
		}
		docs = append(docs, d)
	}
	sort.SliceStable(docs, func(i, j int) bool {
		if docs[i].UploadedAt != docs[j].UploadedAt {
			return docs[i].UploadedAt < docs[j].UploadedAt
		}
		return docs[i].DocID < docs[j].DocID
	})
	return docs, nil
}

// GetDocuments returns the documents of a batch, oldest first, as a JSON array. Any organization can call it.
func (c *PharmaContract) GetDocuments(ctx contractapi.TransactionContextInterface, batchID string) (string, error) {
	batch, err := readBatchView(ctx, batchID)
	if err != nil {
		return "", err
	}
	if batch == nil {
		return "", codedError(ErrNotFound, "batch %s does not exist", batchID)
	}
	docs, err := listDocuments(ctx, batchID)
	if err != nil {
		return "", err
	}
	raw, err := json.Marshal(docs)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

// CountDocuments is the helper that CertifyBatch (Person 1) calls: a batch needs at least one document to be certified.
//
//	n, err := CountDocuments(ctx, batchID)
func CountDocuments(ctx contractapi.TransactionContextInterface, batchID string) (int, error) {
	it, err := ctx.GetStub().GetStateByPartialCompositeKey(model.DocKeyType, []string{batchID})
	if err != nil {
		return 0, err
	}
	defer it.Close()
	n := 0
	for it.HasNext() {
		if _, err := it.Next(); err != nil {
			return 0, err
		}
		n++
	}
	return n, nil
}
