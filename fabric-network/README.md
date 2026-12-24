# fabric-network/

**Owner: Person 1.** Reseau Hyperledger Fabric 2.5 de demonstration : 4 organisations, un canal (`pharmachannel`).

## Preparer Windows (une seule fois)

1. PowerShell en administrateur : `wsl --install -d Ubuntu`, puis redemarrer le PC.
2. Installer Docker Desktop. Dans **Settings > Resources > WSL integration**, activer **Ubuntu**.
3. Ouvrir le terminal **Ubuntu** : toutes les commandes suivantes se tapent la.
4. Mettre le projet dans le dossier Linux (`~`), pas dans `/mnt/c/...` qui est beaucoup plus lent.

## Commandes (depuis la racine du projet)

| Commande | Effet |
|---|---|
| `./fabric-network/scripts/install.sh` | une seule fois : telecharge Fabric et les images Docker |
| `./fabric-network/scripts/up.sh` | cree et demarre le reseau, et le wallet du backend |
| `./fabric-network/scripts/deploy-chaincode.sh` | installe le chaincode, ou sa nouvelle version |
| `./fabric-network/scripts/restart.sh` | relance le reseau apres un redemarrage du PC, sans rien perdre |
| `./fabric-network/scripts/add-user.sh pharmacy2 pharmacy` | ajoute un utilisateur |
| `./fabric-network/scripts/down.sh` | arrete le reseau et **efface tout** |

## Ce qui tourne

| Organisation | Peer | CA | CouchDB |
|---|---|---|---|
| Manufacturer | 7051 | 7054 | 5984 |
| Distributor | 9051 | 8054 | 6984 |
| Pharmacy | 11051 | 9054 | 7984 |
| Regulator | 13051 | 10054 | 8984 |
| Orderer | 7050 (admin 7053) | 11054 | |

- **CA** : fabrique les certificats, c'est-a-dire les cartes d'identite. Le role y est ecrit.
- **Peer** : garde une copie de la blockchain et execute le chaincode.
- **Orderer** : range les transactions dans des blocs, dans le meme ordre pour tous.
- **CouchDB** : l'etat actuel des lots. A voir dans le navigateur : <http://localhost:5984/_utils> (`admin` / `adminpw`).

Une transaction doit etre validee par **3 organisations sur 4** (`MAJORITY Endorsement` dans `config/configtx.yaml`).

Les mots de passe `adminpw` sont ceux d'une demonstration : les ports ne sont ouverts que sur ce PC.

## En cas de probleme

| Message | Solution |
|---|---|
| `Docker ne repond pas` | lancer Docker Desktop, verifier l'integration WSL |
| `port is already allocated` | un autre programme utilise le port, souvent un ancien reseau Fabric : `docker ps` |
| Le reseau est casse | `down.sh`, puis `up.sh`, puis `deploy-chaincode.sh` |
| L'API repond 502 apres un `up.sh` | la relancer : les identites ont change |
| Voir les erreurs | `docker logs pharmatrace-chaincode` ou `docker logs peer0.manufacturer.pharma.local` |
