#!/usr/bin/env bash
# Arrete le reseau et EFFACE toutes ses donnees (blockchain, identites, wallet du backend).
source "$(dirname "$0")/env.sh"
docker info >/dev/null 2>&1 || die "Docker ne repond pas. Lance Docker Desktop."

step "Arret des conteneurs"
docker rm -f "$CC_CONTAINER" >/dev/null 2>&1 || true
compose down --volumes --remove-orphans

step "Suppression des identites et des fichiers generes"
if [[ -d "$ORGS_DIR/ca" ]]; then
  # Les CA ecrivent leurs fichiers en tant que root : on les efface depuis un conteneur.
  docker run --rm -v "$ORGS_DIR:/work/organizations" "hyperledger/fabric-ca:$CA_VERSION" rm -rf /work/organizations/ca
fi
rm -rf "${ORGS_DIR:?}" "${NET:?}/channel-artifacts" "${WALLET:?}"
step "Reseau supprime"
