.PHONY: help ipfs-up ipfs-down ipfs-logs mock-api web-dev api-dev network-up network-down cc-deploy

help: ## Show the available targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-14s %s\n", $$1, $$2}'

ipfs-up: ## Start the IPFS node (Docker)
	docker compose up -d ipfs

ipfs-down: ## Stop the IPFS node
	docker compose stop ipfs

ipfs-logs: ## Follow the IPFS logs
	docker compose logs -f ipfs

mock-api: ## Run the Prism mock API on port 4010 from contracts/openapi.yaml
	npx --yes @stoplight/prism-cli mock contracts/openapi.yaml -p 4010

web-dev: ## Run the React dev server
	cd frontend && npm run dev

api-dev: ## Run the REST API with auto-reload
	cd backend && npm run dev

network-up: ## Start the Fabric network and create the channel (Person 1)
	cd fabric-network && ./scripts/up.sh

network-down: ## Stop and clean the Fabric network (Person 1)
	cd fabric-network && ./scripts/down.sh

cc-deploy: ## Package and deploy the pharmatrace chaincode (Person 1)
	cd fabric-network && ./scripts/deploy-chaincode.sh
