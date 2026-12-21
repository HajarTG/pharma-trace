# fabric-network/

**Owner: Person 1** (Person 2 pairs with Person 1 in phase 1).

Put here:
- `config/`: crypto config, configtx, compose files for 4 organizations (Manufacturer, Distributor, Pharmacy, Regulator), 1 Raft orderer, CouchDB.
- `scripts/`: `up.sh`, `down.sh`, `deploy-chaincode.sh`, `add-user.sh` (called by `make network-up`, `network-down`, `cc-deploy`).
- This README, rewritten by Person 1: how to start, reset, add a user, the peer ports, the Fabric install steps.

Never commit crypto material or private keys (they are in `.gitignore`).
