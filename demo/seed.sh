#!/usr/bin/env bash
# Seeds demo data and runs the five acceptance scenarios (they create the sample batches).
# Run it with the network, the API and IPFS up (see `make demo`). Extra arguments go to the runner,
# for example: ./demo/seed.sh --only 3,4
set -euo pipefail
cd "$(dirname "$0")/.."

API="${SIM_API_URL:-http://localhost:4000/api/v1}"
echo "Waiting for the API at ${API}/health ..."
for i in $(seq 1 30); do
  if curl -fsS "${API}/health" >/dev/null 2>&1; then break; fi
  [ "$i" = 30 ] && { echo "The API does not answer. Start it with: make api-dev"; exit 1; }
  sleep 2
done

node demo/run-scenarios.mjs "$@"
