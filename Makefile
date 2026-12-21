.DEFAULT_GOAL := help
.PHONY: help network-up network-down cc-deploy ipfs-up ipfs-down api-dev web-dev mock-api simulate test test-cc test-api test-web scenarios demo

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-14s %s\n", $$1, $$2}'

network-up: ## Start the Fabric network and create the channel (Person 1)
	./fabric-network/scripts/up.sh

network-down: ## Stop the Fabric network and delete its data (Person 1)
	./fabric-network/scripts/down.sh

cc-deploy: ## Package and deploy the pharmatrace chaincode (Person 1)
	./fabric-network/scripts/deploy-chaincode.sh

ipfs-up: ## Start the IPFS node
	docker compose up -d ipfs

ipfs-down: ## Stop the IPFS node
	docker compose stop ipfs

api-dev: ## Run the REST API with auto-reload (Person 2)
	cd backend && npm run dev

web-dev: ## Run the React app on :5173 (Person 3)
	cd frontend && npm run dev

mock-api: ## Run the Prism mock server on :4010 from contracts/openapi.yaml
	npx @stoplight/prism-cli mock contracts/openapi.yaml -p 4010

simulate: ## Run the sensor simulator (Person 2)
	cd sensor-simulator && npm start

test: test-cc test-api test-web ## Run all unit tests

test-cc: ## Chaincode unit tests (mocked stub, no network needed)
	cd chaincode/pharmatrace && go test ./...

test-api: ## API tests
	cd backend && npm test

test-web: ## Frontend tests
	cd frontend && npm test

scenarios: ## Run the five acceptance scenarios against the running stack (Person 3)
	node demo/run-scenarios.mjs

demo: ## Reset the network, start everything, then seed and run the five scenarios
	$(MAKE) network-down network-up cc-deploy ipfs-up
	./demo/seed.sh
