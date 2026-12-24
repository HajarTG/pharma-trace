#!/usr/bin/env bash
# Relance un reseau deja cree (par exemple apres un redemarrage du PC), sans perdre les donnees.
source "$(dirname "$0")/env.sh"
check_tools
[[ -d "$ORGS_DIR" ]] || die "Aucun reseau a relancer. Lance d'abord : ./fabric-network/scripts/up.sh"
compose up -d
if docker inspect "$CC_CONTAINER" >/dev/null 2>&1; then docker start "$CC_CONTAINER" >/dev/null; fi
step "Reseau relance"
