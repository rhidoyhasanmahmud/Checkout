#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
make deploy-all
bash script/update-envs.sh
