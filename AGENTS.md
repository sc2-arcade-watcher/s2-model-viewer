# SC2 model viewer

See `README.md` for the layout, setup and scripts.

- `./test.sh` is the gate before every commit. It covers no engine, no rendering and no game files: after changing the
  server, the stage or the engine pin, also run `./build.sh` and open a model in Chrome.
- `app/` talks to the server over HTTP and loads the engine by URL (`/whiteout-js-viewer/`); it bundles neither.
- `server/sc2_index.*` and `server/static_site.*` include no engine or HTTP headers, so their tests build in seconds.
  Keep it so.
- Raise `kServerRevision` (`server/sc2_server.cpp`) when the same game build would answer differently; clients keep
  stock files for good.
- `engine/` is plain upstream, pinned. Our changes to it are `patches/*.patch`, which CMake applies; never edit `engine/`.
  Keep them few and small: each has to be fitted again when the pin moves.
- No game files, map files or keys in the repository or its fixtures.
- Local files a visitor opens never leave their browser.
