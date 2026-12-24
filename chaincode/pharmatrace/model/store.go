package model

// Outils communs pour lire et ecrire sur la blockchain.

import (
	"encoding/json"
	"strings"

	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

	"pharmatrace/access"
)

// Types de cle. Une cle est composee, par exemple TEMP + lot + date + mesure :
// toutes les mesures d'un lot se suivent et se lisent en une seule requete.
const (
	KeyBatch       = "BATCH"
	KeyDocument    = "DOC"
	KeyTemperature = "TEMP"
	KeyTransfer    = "TRANSFER"
	KeyAlert       = "ALERT"
)

// TimeFormat est le format unique des dates. Toujours en UTC et a la seconde :
// trier les textes revient donc a trier les dates.
const TimeFormat = "2006-01-02T15:04:05Z"

// TxTime renvoie l'heure de la transaction. On n'utilise jamais time.Now() :
// chaque peer aurait une heure differente et la transaction serait refusee.
func TxTime(ctx contractapi.TransactionContextInterface) (string, error) {
	ts, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return "", err
	}
	return ts.AsTime().UTC().Format(TimeFormat), nil
}

// NewID fabrique un identifiant avec les 8 premiers caracteres de la transaction.
func NewID(ctx contractapi.TransactionContextInterface, prefix string) string {
	id := ctx.GetStub().GetTxID()
	if len(id) > 8 {
		id = id[:8]
	}
	return prefix + strings.ToUpper(id)
}

// Put enregistre une valeur en JSON.
func Put(ctx contractapi.TransactionContextInterface, value any, keyType string, attributes ...string) error {
	key, err := ctx.GetStub().CreateCompositeKey(keyType, attributes)
	if err != nil {
		return access.Fail(access.ErrValidation, "invalid key: %v", err)
	}
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return ctx.GetStub().PutState(key, data)
}

// List lit tous les enregistrements d'un type pour un lot, ou pour tous les lots
// si batchID est vide.
func List[T any](ctx contractapi.TransactionContextInterface, keyType, batchID string) ([]T, error) {
	attributes := []string{}
	if batchID != "" {
		attributes = append(attributes, batchID)
	}
	iterator, err := ctx.GetStub().GetStateByPartialCompositeKey(keyType, attributes)
	if err != nil {
		return nil, err
	}
	return readAll[T](iterator)
}

// Query execute une requete CouchDB (un filtre ecrit en JSON).
func Query[T any](ctx contractapi.TransactionContextInterface, selector map[string]any) ([]T, error) {
	query, err := json.Marshal(map[string]any{"selector": selector})
	if err != nil {
		return nil, err
	}
	iterator, err := ctx.GetStub().GetQueryResult(string(query))
	if err != nil {
		return nil, err
	}
	return readAll[T](iterator)
}

// BatchKey renvoie la cle d'un lot.
func BatchKey(ctx contractapi.TransactionContextInterface, batchID string) (string, error) {
	if batchID == "" {
		return "", access.Fail(access.ErrValidation, "batchId is required")
	}
	key, err := ctx.GetStub().CreateCompositeKey(KeyBatch, []string{batchID})
	if err != nil {
		return "", access.Fail(access.ErrValidation, "invalid batchId: %v", err)
	}
	return key, nil
}

// FindBatch renvoie le lot, ou nil s'il n'existe pas.
func FindBatch(ctx contractapi.TransactionContextInterface, batchID string) (*Batch, error) {
	key, err := BatchKey(ctx, batchID)
	if err != nil {
		return nil, err
	}
	data, err := ctx.GetStub().GetState(key)
	if err != nil || data == nil {
		return nil, err
	}
	var batch Batch
	if err := json.Unmarshal(data, &batch); err != nil {
		return nil, err
	}
	return &batch, nil
}

// GetBatch renvoie le lot, ou ERR_NOT_FOUND s'il n'existe pas.
func GetBatch(ctx contractapi.TransactionContextInterface, batchID string) (*Batch, error) {
	batch, err := FindBatch(ctx, batchID)
	if err != nil {
		return nil, err
	}
	if batch == nil {
		return nil, access.Fail(access.ErrNotFound, "batch %s does not exist", batchID)
	}
	return batch, nil
}

// SaveBatch enregistre le lot et met a jour updatedAt.
func SaveBatch(ctx contractapi.TransactionContextInterface, batch *Batch) error {
	now, err := TxTime(ctx)
	if err != nil {
		return err
	}
	batch.UpdatedAt = now
	return Put(ctx, batch, KeyBatch, batch.BatchID)
}

// Emit publie un evenement que les applications peuvent ecouter (un seul par transaction).
func Emit(ctx contractapi.TransactionContextInterface, name string, value any) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return ctx.GetStub().SetEvent(name, data)
}

// ToJSON convertit une reponse en texte JSON.
func ToJSON(value any) (string, error) {
	data, err := json.Marshal(value)
	return string(data), err
}
