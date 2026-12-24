# Sourced by the scripts beside it. local.env, not committed, says where this
# machine keeps EMSDK, SLANG_DIR, SC2_DIR and, optionally, S2MV_ENGINE_DIR.
[ ! -f local.env ] || . ./local.env
export EMSDK="${EMSDK:-}" SLANG_DIR="${SLANG_DIR:-}" S2MV_ENGINE_DIR="${S2MV_ENGINE_DIR:-}"
if command -v ccache > /dev/null; then
    # https://cmake.org/cmake/help/latest/envvar/CMAKE_LANG_COMPILER_LAUNCHER.html
    export CMAKE_C_COMPILER_LAUNCHER=ccache CMAKE_CXX_COMPILER_LAUNCHER=ccache
fi

build() { cmake --preset "$1" && cmake --build --preset "$1"; }
need() { [ -n "${!1:-}" ] || { echo "Set $1 in local.env (see README.md)" >&2; exit 1; }; }
