#!/usr/bin/env bash
# Installe le chaincode sur les 4 peers. A relancer apres chaque modification du code Go :
# le numero de version augmente tout seul.
source "$(dirname "$0")/env.sh"
check_tools
[[ -d "$ORGS_DIR" ]] || die "Lance d'abord le reseau : ./fabric-network/scripts/up.sh"

CC_DIR="$NET/../chaincode/pharmatrace"
CC_PORT=9999

as_org manufacturer
current="$(peer lifecycle chaincode querycommitted -C "$CHANNEL" -n "$CHAINCODE" 2>/dev/null | sed -n 's/.*Sequence: \([0-9]*\).*/\1/p' || true)"
seq=$(( ${current:-0} + 1 ))
label="${CHAINCODE}_$seq"

step "1/5 Compilation du chaincode (version 1.$seq)"
docker build -t "$CHAINCODE-chaincode:$seq" "$CC_DIR"

# Le paquet installe sur les peers ne contient pas le code, seulement l'adresse du
# conteneur qui l'execute et les index CouchDB ("chaincode as a service").
step "2/5 Installation sur les 4 peers"
work="$(mktemp -d)"
trap 'rm -rf "${work:?}"' EXIT
echo "{\"address\":\"$CC_CONTAINER:$CC_PORT\",\"dial_timeout\":\"10s\",\"tls_required\":false}" > "$work/connection.json"
echo "{\"type\":\"ccaas\",\"label\":\"$label\"}" > "$work/metadata.json"
cp -r "$CC_DIR/META-INF" "$work/META-INF"
tar -C "$work" -czf "$work/code.tar.gz" connection.json META-INF
tar -C "$work" -czf "$work/$label.tgz" metadata.json code.tar.gz
package_id="$(peer lifecycle chaincode calculatepackageid "$work/$label.tgz")"
for org in "${ORGS[@]}"; do
  as_org "$org"
  peer lifecycle chaincode install "$work/$label.tgz" >/dev/null 2>"$work/err" || { cat "$work/err" >&2; die "Installation impossible sur $org"; }
  echo "  $org : ok"
done

step "3/5 Demarrage du conteneur du chaincode"
docker rm -f "$CC_CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CC_CONTAINER" --network pharma_fabric --restart on-failure \
  -e CHAINCODE_ID="$package_id" -e CHAINCODE_SERVER_ADDRESS="0.0.0.0:$CC_PORT" "$CHAINCODE-chaincode:$seq" >/dev/null

DEF=(--channelID "$CHANNEL" --name "$CHAINCODE" --version "1.$seq" --sequence "$seq")

step "4/5 Chaque organisation approuve la version"
for org in "${ORGS[@]}"; do
  as_org "$org"
  peer lifecycle chaincode approveformyorg "${ORDERER_ARGS[@]}" "${DEF[@]}" --package-id "$package_id" 2>"$work/err" || { cat "$work/err" >&2; die "Approbation impossible pour $org"; }
  echo "  $org : ok"
done

step "5/5 Activation sur le canal"
peers=()
for org in "${ORGS[@]}"; do peers+=(--peerAddresses "localhost:${PEER_PORT[$org]}" --tlsRootCertFiles "$ORGS_DIR/$org/node/tls/ca.crt"); done
peer lifecycle chaincode commit "${ORDERER_ARGS[@]}" "${DEF[@]}" "${peers[@]}" 2>"$work/err" || { cat "$work/err" >&2; die "Activation impossible"; }

# Verification : une vraie lecture sur chaque peer.
for org in "${ORGS[@]}"; do
  as_org "$org"
  retry 15 peer chaincode query -C "$CHANNEL" -n "$CHAINCODE" -c '{"Args":["QueryBatches","{}"]}' >/dev/null || die "Le chaincode ne repond pas sur $org : docker logs $CC_CONTAINER"
done
echo "  attente : les 4 peers doivent se connaitre (moins d'une minute)"
for org in "${ORGS[@]}"; do retry 60 sees_all_peers "$org" >/dev/null || die "Le peer de $org ne voit pas les 3 autres"; done
step "Chaincode 1.$seq actif sur les 4 organisations"
