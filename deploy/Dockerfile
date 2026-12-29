# syntax=docker/dockerfile:1
# The server, the page and nginx in one image, so that one tag deploys and rolls back all three.
# Build it with deploy/build-image, which sends the committed files and the engine's revision.
#
# Same tools and versions as .github/actions/toolchain, whose weekly run builds a release from nothing.
FROM ubuntu:26.04 AS toolchain
SHELL ["/bin/bash", "-euo", "pipefail", "-c"]
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates ccache cmake curl g++ git ninja-build python3 xz-utils zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*
ARG SLANG_VERSION=2026.10
ARG SLANG_SHA256=e5db0d7b7fddec1ba11e5ab2079db6d706e0087e3e1a5fc9f88f00bb79e70b62
RUN curl -fsSLo /tmp/slang.tar.gz "https://github.com/shader-slang/slang/releases/download/v$SLANG_VERSION/slang-$SLANG_VERSION-linux-x86_64-glibc-2.28.tar.gz" \
    && echo "$SLANG_SHA256  /tmp/slang.tar.gz" | sha256sum -c \
    && mkdir /opt/slang && tar -xzf /tmp/slang.tar.gz -C /opt/slang && rm /tmp/slang.tar.gz
ENV SLANG_DIR=/opt/slang CCACHE_DIR=/cache/ccache CCACHE_MAXSIZE=2G

FROM toolchain AS engine
WORKDIR /src
COPY .gitmodules setup.sh ./
COPY cmake cmake
ARG ENGINE_REVISION
# The sent files have no git history. This names the submodule's commit as the repository does, for setup.sh.
# https://git-scm.com/docs/git-update-index#Documentation/git-update-index.txt---cacheinfomodeobjectpath
RUN git init -q . && git update-index --add --cacheinfo "160000,$ENGINE_REVISION,engine" \
    && git submodule update --init --depth 1 engine && ./setup.sh engine
COPY CMakeLists.txt CMakePresets.json env.sh ./
COPY patches patches

FROM engine AS server
COPY server server
# How many files to build at once. Empty: one per core.
ARG JOBS=
# https://docs.docker.com/reference/dockerfile/#run---mounttypecache
RUN --mount=type=cache,target=/cache \
    . ./env.sh && export CMAKE_BUILD_PARALLEL_LEVEL="$JOBS" && build server && ctest --preset server \
    && install -D build/server/server/wf_sc2_server /out/wf_sc2_server && rm -rf build

# Apart from the engine, so that a new patch does not fetch it again.
FROM toolchain AS emscripten
RUN git clone --depth 1 https://github.com/emscripten-core/emsdk.git /opt/emsdk \
    && /opt/emsdk/emsdk install 5.0.7 && /opt/emsdk/emsdk activate 5.0.7

FROM emscripten AS web
WORKDIR /src
COPY --from=engine /src ./
ENV EMSDK=/opt/emsdk EM_CACHE=/cache/emscripten
ARG JOBS=
RUN --mount=type=cache,target=/cache \
    . ./env.sh && export CMAKE_BUILD_PARALLEL_LEVEL="$JOBS" && build web && mkdir /out && cp -r build/web/web/whiteout-js-viewer /out/ && rm -rf build

FROM node:26-slim AS app
WORKDIR /src/app
COPY app/package.json app/pnpm-lock.yaml ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')" && pnpm install --frozen-lockfile
COPY app ./
RUN pnpm build

FROM ubuntu:26.04
RUN apt-get update && apt-get install -y --no-install-recommends curl libstdc++6 nginx zlib1g \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 10001 s2mv && useradd -u 10001 -g s2mv -M -s /usr/sbin/nologin s2mv \
    && install -d -o s2mv -g s2mv /var/lib/s2mv/cache /var/lib/s2mv/proxy
WORKDIR /opt/s2mv
COPY LICENSE THIRD-PARTY-NOTICES.md ./
COPY LICENSE THIRD-PARTY-NOTICES.md web/
COPY --from=app /src/app/dist web/
COPY --from=web /out/whiteout-js-viewer web/whiteout-js-viewer
COPY --from=server /out/wf_sc2_server ./
COPY deploy/nginx.conf deploy/proxy.sh ./
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
USER s2mv
CMD ["/opt/s2mv/wf_sc2_server", "--sc2-dir", "/game", "--web-root", "/opt/s2mv/web", "--cache-dir", "/var/lib/s2mv/cache", "--bind", "0.0.0.0", "--port", "8081"]
