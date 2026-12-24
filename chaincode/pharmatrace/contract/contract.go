// Package contract contient les fonctions du chaincode PharmaTrace.
package contract

import "github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

// PharmaContract regroupe toutes les fonctions du chaincode.
type PharmaContract struct {
	contractapi.Contract
}

// GetEvaluateTransactions liste les fonctions de lecture seule.
func (c *PharmaContract) GetEvaluateTransactions() []string {
	return []string{"GetBatch", "QueryBatches", "GetTemperatureReadings", "GetAlerts", "GetBatchHistory", "GetDocuments", "VerifyBatch"}
}
