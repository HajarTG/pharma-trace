#!/usr/bin/env bash
# A lancer une seule fois : telecharge les programmes Fabric officiels et les images Docker.
source "$(dirname "$0")/env.sh"

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) arch=linux-amd64 ;;
  *) die "Systeme non prevu : $(uname -s) $(uname -m). Sous Windows, utilise le terminal Ubuntu (WSL)." ;;
esac

if [[ ! -x "$NET/bin/peer" || ! -x "$NET/bin/fabric-ca-client" ]]; then
  step "Telechargement de Fabric $FABRIC_VERSION et Fabric CA $CA_VERSION"
  releases=https://github.com/hyperledger
  mkdir -p "$NET/bin" "$NET/fabric-config"
  curl -fL --progress-bar "$releases/fabric/releases/download/v$FABRIC_VERSION/hyperledger-fabric-$arch-$FABRIC_VERSION.tar.gz" -o "$NET/bin/fabric.tar.gz"
  curl -fL --progress-bar "$releases/fabric-ca/releases/download/v$CA_VERSION/hyperledger-fabric-ca-$arch-$CA_VERSION.tar.gz" -o "$NET/bin/ca.tar.gz"
  tar -xzf "$NET/bin/fabric.tar.gz" -C "$NET" bin
  tar -xzf "$NET/bin/fabric.tar.gz" -C "$NET/fabric-config" --strip-components=1 config
  tar -xzf "$NET/bin/ca.tar.gz" -C "$NET" bin
  rm -f "${NET:?}/bin/fabric.tar.gz" "${NET:?}/bin/ca.tar.gz"
fi

step "Telechargement des images Docker"
docker info >/dev/null 2>&1 || die "Docker ne repond pas. Lance Docker Desktop, active l'integration WSL, puis relance ce script."
docker compose -f "$NET/config/docker-compose.yaml" pull

step "Installation terminee. Etape suivante : ./fabric-network/scripts/up.sh"
