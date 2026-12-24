#!/usr/bin/env bash
# A release in publish/: the server, and web/ for its --web-root.
set -euo pipefail
cd "$(dirname "$0")"
. ./env.sh
need EMSDK
build server
build web
(cd app && pnpm build)
rm -rf publish
mkdir -p publish/web
cp build/server/server/wf_sc2_server LICENSE THIRD-PARTY-NOTICES.md publish/
cp -r app/dist/. build/web/web/whiteout-js-viewer publish/web/
cp LICENSE THIRD-PARTY-NOTICES.md publish/web/
