#!/usr/bin/env bash
# Reglages et fonctions partages par tous les scripts. Ne se lance pas seul.
set -euo pipefail

export FABRIC_VERSION=2.5.17
export CA_VERSION=1.5.24
export CHANNEL=pharmachannel
export CHAINCODE=pharmatrace

NET="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"   # dossier fabric-network
ORGS_DIR="$NET/organizations"
WALLET="$NET/../backend/wallet"
CC_CONTAINER=pharmatrace-chaincode
ORGS=(manufacturer distributor pharmacy regulator)

export PATH="$NET/bin:$PATH"
export FABRIC_CFG_PATH="$NET/fabric-config"

declare -A MSP=([manufacturer]=ManufacturerMSP [distributor]=DistributorMSP [pharmacy]=PharmacyMSP [regulator]=RegulatorMSP [orderer]=OrdererMSP)
declare -A PEER_PORT=([manufacturer]=7051 [distributor]=9051 [pharmacy]=11051 [regulator]=13051)
declare -A CA_PORT=([manufacturer]=7054 [distributor]=8054 [pharmacy]=9054 [regulator]=10054 [orderer]=11054)

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mERREUR : %s\033[0m\n' "$*" >&2; exit 1; }

compose() { docker compose --progress quiet -f "$NET/config/docker-compose.yaml" "$@"; }

check_tools() {
  docker info >/dev/null 2>&1 || die "Docker ne repond pas. Lance Docker Desktop et active l'integration WSL."
  [[ -x "$NET/bin/peer" && -x "$NET/bin/fabric-ca-client" ]] || die "Programmes Fabric absents. Lance d'abord : ./fabric-network/scripts/install.sh"
}

# retry <essais> <commande...> : recommence toutes les 2 secondes, affiche la derniere erreur.
retry() {
  local tries=$1 out='' i; shift
  for ((i = 1; i <= tries; i++)); do
    if out="$("$@" 2>&1)"; then printf '%s\n' "$out"; return 0; fi
    sleep 2
  done
  printf '%s\n' "$out" >&2
  return 1
}

# as_org <org> : les commandes "peer" suivantes sont faites par l'administrateur de cette organisation.
as_org() {
  export CORE_PEER_TLS_ENABLED=true
  export CORE_PEER_LOCALMSPID="${MSP[$1]}"
  export CORE_PEER_ADDRESS="localhost:${PEER_PORT[$1]}"
  export CORE_PEER_TLS_ROOTCERT_FILE="$ORGS_DIR/$1/node/tls/ca.crt"
  export CORE_PEER_MSPCONFIGPATH="$ORGS_DIR/$1/admin/msp"
}

# sees_all_peers <org> : le peer de cette organisation connait-il les 4 peers du canal ?
sees_all_peers() {
  local count
  count="$(discover --peerTLSCA "$ORGS_DIR/$1/node/tls/ca.crt" --userCert "$(ls "$ORGS_DIR/$1/admin/msp/signcerts/"*.pem)" \
    --userKey "$(ls "$ORGS_DIR/$1/admin/msp/keystore/"*)" --MSP "${MSP[$1]}" \
    peers --channel "$CHANNEL" --server "localhost:${PEER_PORT[$1]}" | grep -c '"MSPID"')"
  [[ "$count" -eq ${#ORGS[@]} ]]
}

ORDERER_ARGS=(-o localhost:7050 --tls --cafile "$ORGS_DIR/orderer/node/tls/ca.crt")

# ---------- Identites (Fabric CA) ----------

# ca <org> <commande...> : lance fabric-ca-client en tant qu'administrateur de la CA.
ca() {
  local org=$1; shift
  FABRIC_CA_CLIENT_HOME="$ORGS_DIR/$org/ca-admin" fabric-ca-client "$@" \
    --caname "ca-$org" --tls.certfiles "$ORGS_DIR/ca/$org/ca-cert.pem" --loglevel warning
}

# enroll <org> <nom> <secret> <dossier> [options] : recupere un certificat et sa cle privee.
enroll() {
  local org=$1 name=$2 secret=$3 dir=$4; shift 4
  ca "$org" enroll -u "https://$name:$secret@localhost:${CA_PORT[$org]}" -M "$dir" "$@"
}

# finish_msp <org> <dossier msp> : range le certificat racine et active les roles (admin, peer, client...).
finish_msp() {
  local dir="${2:?}"
  rm -rf "${dir:?}/cacerts"
  mkdir -p "$dir/cacerts" "$dir/tlscacerts"
  cp "$ORGS_DIR/ca/$1/ca-cert.pem" "$dir/cacerts/ca.pem"
  cp "$ORGS_DIR/ca/$1/ca-cert.pem" "$dir/tlscacerts/ca.pem"
  {
    echo "NodeOUs:"
    echo "  Enable: true"
    for ou in Client Peer Admin Orderer; do
      echo "  ${ou}OUIdentifier: { Certificate: cacerts/ca.pem, OrganizationalUnitIdentifier: ${ou,,} }"
    done
  } > "$dir/config.yaml"
}

# create_user <nom> <role> <org> : identite d'un utilisateur de l'API, copiee dans backend/wallet.
create_user() {
  local name=$1 role=$2 org=$3 secret dir
  secret="$(openssl rand -hex 16)"
  dir="$ORGS_DIR/$org/users/$name"
  # ":ecert" ecrit le role DANS le certificat : le chaincode le lit et l'utilisateur ne peut pas le changer.
  ca "$org" register --id.name "$name" --id.secret "$secret" --id.type client --id.attrs "role=$role:ecert" >/dev/null
  enroll "$org" "$name" "$secret" "$dir"
  mkdir -p "$WALLET/$name" "$WALLET/tls"
  cp "$dir/signcerts/"*.pem "$WALLET/$name/cert.pem"
  cp "$dir/keystore/"* "$WALLET/$name/key.pem"
  cp "$ORGS_DIR/ca/$org/ca-cert.pem" "$WALLET/tls/${MSP[$org]}.pem"
  chmod 600 "$WALLET/$name/key.pem"
  echo "  $name (role $role, ${MSP[$org]})"
}
