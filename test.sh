#!/usr/bin/env bash
# Types, app tests and server tests. Needs neither the engine nor game files.
set -euo pipefail
cd "$(dirname "$0")"
. ./env.sh
(cd app && pnpm check)
build unit
ctest --preset unit
