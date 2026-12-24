#!/usr/bin/env bash
# Ajoute un utilisateur : add-user.sh <nom> <role> [organisation]
#   ./add-user.sh pharmacy2 pharmacy
#   ./add-user.sh sensor2 sensor distributor     (un capteur peut etre dans n'importe quelle organisation)
source "$(dirname "$0")/env.sh"
check_tools
name="${1:-}"; role="${2:-}"; org="${3:-$role}"
[[ "$name" =~ ^[a-z][a-z0-9]{1,30}$ ]] || die "Usage : add-user.sh <nom> <role> [organisation] (nom en minuscules et chiffres)"
[[ " ${ORGS[*]} " == *" $org "* ]] || die "Organisation inconnue : '$org' (choix : ${ORGS[*]})"
[[ "$role" == sensor || "$role" == "$org" ]] || die "Le role doit etre 'sensor' ou '$org'"
[[ -d "$ORGS_DIR/$org" ]] || die "Lance d'abord le reseau : ./fabric-network/scripts/up.sh"

create_user "$name" "$role" "$org"
echo "Ajoute aussi $name dans SEED_USERS (backend/src/config/index.js) et SEED_PASSWORD_${name^^} dans .env."
