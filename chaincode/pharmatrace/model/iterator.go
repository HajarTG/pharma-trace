package model

import (
	"encoding/json"

	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
)

// readAll vide un iterateur Fabric dans une liste. La liste n'est jamais nil,
// pour renvoyer [] et pas null.
func readAll[T any](iterator shim.StateQueryIteratorInterface) ([]T, error) {
	defer iterator.Close()
	items := []T{}
	for iterator.HasNext() {
		kv, err := iterator.Next()
		if err != nil {
			return nil, err
		}
		var item T
		if err := json.Unmarshal(kv.Value, &item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, nil
}
