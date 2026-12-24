#!/usr/bin/env bash
# Build what is out of date, then run the server (port 8082) and the app with
# live reload (port 5173).
set -euo pipefail
cd "$(dirname "$0")"
. ./env.sh
need SC2_DIR; need EMSDK
build server
build web
build/server/server/wf_sc2_server --sc2-dir "$SC2_DIR" --port 8082 \
    --web-root build/web/web --cache-dir build/cache &
trap 'kill %1 2>/dev/null' EXIT
cd app && SC2_SERVER=http://127.0.0.1:8082 pnpm dev
