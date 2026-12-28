#!/usr/bin/env bash
# Fetch the pinned engine and the submodules of its own it needs here (ImGui
# for a font it embeds), then the app's packages. `./setup.sh engine` leaves
# the packages out.
set -euo pipefail
cd "$(dirname "$0")"
git submodule sync --quiet engine
[ ! -e engine/.git ] || cmake -P cmake/engine-patches.cmake
git submodule update --init engine
git -C engine submodule update --init --depth 1 externals/WhiteoutLib externals/imgui externals/Wc3Shaders
[ "${1:-}" = engine ] || (cd app && pnpm install --frozen-lockfile)
