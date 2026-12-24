// Point de depart du chaincode.
//
// Le chaincode tourne dans son propre conteneur Docker ("chaincode as a service") :
// les peers se connectent a lui, au lieu de le compiler et de le lancer eux-memes.
package main

import (
	"log"
	"os"

	"github.com/hyperledger/fabric-chaincode-go/v2/shim"
	"github.com/hyperledger/fabric-contract-api-go/v2/contractapi"

	"pharmatrace/contract"
)

func main() {
	chaincode, err := contractapi.NewChaincode(&contract.PharmaContract{})
	if err != nil {
		log.Fatalf("creation du chaincode impossible : %v", err)
	}
	chaincode.Info.Title = "pharmatrace"
	chaincode.Info.Version = "1.0"

	// Ces deux variables sont donnees par fabric-network/scripts/deploy-chaincode.sh.
	server := &shim.ChaincodeServer{
		CCID:    os.Getenv("CHAINCODE_ID"),
		Address: os.Getenv("CHAINCODE_SERVER_ADDRESS"),
		CC:      chaincode,
		// Reseau de demonstration : peers et chaincode sont sur le meme reseau Docker prive.
		TLSProps: shim.TLSProperties{Disabled: true},
	}
	if server.CCID == "" || server.Address == "" {
		log.Fatal("CHAINCODE_ID et CHAINCODE_SERVER_ADDRESS sont obligatoires")
	}
	log.Printf("chaincode pret sur %s", server.Address)
	if err := server.Start(); err != nil {
		log.Fatalf("demarrage du chaincode impossible : %v", err)
	}
}
