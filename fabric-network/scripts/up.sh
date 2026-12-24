#!/usr/bin/env bash
# Demarre le reseau : identites, orderer, 4 peers, canal pharmachannel, puis le wallet du backend.
source "$(dirname "$0")/env.sh"
check_tools
[[ ! -d "$ORGS_DIR" ]] || die "Le reseau existe deja.
  Repartir de zero          : ./fabric-network/scripts/down.sh
  Relancer sans rien perdre : ./fabric-network/scripts/restart.sh"

step "1/6 Demarrage des autorites de certification"
cas=()
for org in "${ORGS[@]}" orderer; do
  mkdir -p "$ORGS_DIR/ca/$org"
  cas+=("ca.$org.pharma.local")
done
compose up -d "${cas[@]}"
for org in "${ORGS[@]}" orderer; do
  retry 30 test -s "$ORGS_DIR/ca/$org/ca-cert.pem" || die "La CA de $org n'a pas demarre : docker logs ca.$org.pharma.local"
  retry 30 enroll "$org" admin adminpw "$ORGS_DIR/$org/ca-admin/msp" >/dev/null || die "La CA de $org ne repond pas"
done

step "2/6 Creation des identites"
for org in "${ORGS[@]}" orderer; do
  type=peer; host="peer0.$org.pharma.local"
  if [[ $org == orderer ]]; then type=orderer; host=orderer.pharma.local; fi
  dir="$ORGS_DIR/$org"
  node_pw="$(openssl rand -hex 16)"; admin_pw="$(openssl rand -hex 16)"

  # Le noeud (peer ou orderer) : un certificat d'identite et un certificat TLS (chiffrement).
  ca "$org" register --id.name node --id.secret "$node_pw" --id.type "$type" >/dev/null
  enroll "$org" node "$node_pw" "$dir/node/msp"
  enroll "$org" node "$node_pw" "$dir/node/tls" --enrollment.profile tls --csr.hosts "$host,localhost"
  cp "$dir/node/tls/tlscacerts/"* "$dir/node/tls/ca.crt"
  cp "$dir/node/tls/signcerts/"* "$dir/node/tls/server.crt"
  cp "$dir/node/tls/keystore/"* "$dir/node/tls/server.key"

  # L'administrateur de l'organisation.
  ca "$org" register --id.name orgadmin --id.secret "$admin_pw" --id.type admin >/dev/null
  enroll "$org" orgadmin "$admin_pw" "$dir/admin/msp"

  for msp in msp node/msp admin/msp; do finish_msp "$org" "$dir/$msp"; done
  echo "  $org : ok"
done

step "3/6 Creation du premier bloc du canal $CHANNEL"
mkdir -p "$NET/channel-artifacts"
FABRIC_CFG_PATH="$NET/config" configtxgen -profile PharmaChannel -channelID "$CHANNEL" -outputBlock "$NET/channel-artifacts/$CHANNEL.block" 2>"$NET/channel-artifacts/configtxgen.log" \
  || { cat "$NET/channel-artifacts/configtxgen.log" >&2; die "Le bloc du canal n'a pas pu etre cree"; }

step "4/6 Demarrage de l'orderer, des peers et de CouchDB"
compose up -d

step "5/6 Les organisations rejoignent le canal"
tls="$ORGS_DIR/orderer/node/tls"
retry 30 osnadmin channel join --channelID "$CHANNEL" --config-block "$NET/channel-artifacts/$CHANNEL.block" -o localhost:7053 \
  --ca-file "$tls/ca.crt" --client-cert "$tls/server.crt" --client-key "$tls/server.key" >/dev/null || die "L'orderer n'a pas rejoint le canal"
for org in "${ORGS[@]}"; do
  as_org "$org"
  retry 45 peer channel list >/dev/null || die "Le peer de $org ne demarre pas : docker logs peer0.$org.pharma.local"
  out="$(peer channel join -b "$NET/channel-artifacts/$CHANNEL.block" 2>&1)" || { echo "$out" >&2; die "$org n'a pas rejoint le canal : docker logs peer0.$org.pharma.local"; }
  echo "  $org : ok"
done

step "6/6 Creation des 5 utilisateurs de demonstration (backend/wallet)"
rm -rf "${WALLET:?}"
for org in "${ORGS[@]}"; do create_user "${org}1" "$org" "$org"; done
create_user sensor1 sensor manufacturer

step "Reseau pret. Etape suivante : ./fabric-network/scripts/deploy-chaincode.sh"
