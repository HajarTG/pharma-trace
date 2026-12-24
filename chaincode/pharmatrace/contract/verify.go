package contract

// VerifyBatch (Person 3): the on-chain part of the authenticity verdict. Read-only (Evaluate).
// The API adds the document hash checks (it needs IPFS) and may downgrade AUTHENTIC to SUSPICIOUS.

import (
	"encoding/json"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"
)

// Key of a TransferEvent: composite key TRANSFER, batchId, timestamp, eventId (data-model.md): a range query on
// the batchId returns the events oldest first. Person 1's store.go may replace this constant.
const transferKeyType = "TRANSFER"

func readTransferEvents(ctx contractapi.TransactionContextInterface, batchID string) ([]transferEventView, error) {
	it, err := ctx.GetStub().GetStateByPartialCompositeKey(transferKeyType, []string{batchID})
	if err != nil {
		return nil, err
	}
	defer it.Close()

	events := []transferEventView{}
	for it.HasNext() {
		kv, err := it.Next()
		if err != nil {
			return nil, err
		}
		var e transferEventView
		if err := json.Unmarshal(kv.Value, &e); err != nil {
			return nil, err
		}
		events = append(events, e)
	}
	return events, nil
}

// VerifyBatch returns the verdict JSON of contracts/openapi.yaml (Verdict). A batch that does not exist is a normal
// answer (verdict NOT_FOUND), not an error. Any organization can call it.
func (c *PharmaContract) VerifyBatch(ctx contractapi.TransactionContextInterface, batchID string) (string, error) {
	now, err := txTime(ctx)
	if err != nil {
		return "", err
	}
	batch, err := readBatchView(ctx, batchID)
	if err != nil {
		return "", err
	}

	var events []transferEventView
	docCount := 0
	if batch != nil {
		if events, err = readTransferEvents(ctx, batchID); err != nil {
			return "", err
		}
		if docCount, err = CountDocuments(ctx, batchID); err != nil {
			return "", err
		}
	}

	raw, err := json.Marshal(computeVerdict(batchID, batch, events, docCount, now))
	if err != nil {
		return "", err
	}
	return string(raw), nil
}
