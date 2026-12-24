# SC2 model viewer

Web app for browsing StarCraft II's models in 3D, or opening your own `.m3`, `.m3a` and `.dds` files in the page.

- **Unofficial.** Not affiliated with or endorsed by Blizzard Entertainment.
- **Ships no game files.** The server reads a StarCraft II install that you provide.
- **Your own files stay with you.** Files you open are never uploaded.
- **Work in progress.** Rendering is not complete: some models, such as low-yield minerals and
  the high-yield geyser, draw wrongly.

| Path | Contents |
| --- | --- |
| `app/` | The page: Vue 3, Vite, Tailwind 4 |
| `server/` | `wf_sc2_server`: reads a StarCraft II install, serves its files, a model index and the page (C++, Crow) |
| `engine/` | Submodule: our WhiteoutFlakes fork, branch `s2-viewer`. The server links it; its `packages/whiteout-js-viewer` is the browser engine |

## Set up

Needs CMake 3.25+, Ninja, a C++20 compiler, zlib, Node with pnpm, `slangc` (in the LunarG Vulkan SDK) and Emscripten
5.0.7. ccache is used when present. Name the last two, and the game, in `local.env`:

```sh
EMSDK=/path/to/emsdk
SLANG_DIR=/path/to/VulkanSDK/x86_64
SC2_DIR="/path/to/StarCraft II"
```

Then `./setup.sh` fetches the engine and the app's packages.

## Work

```sh
./test.sh    # types, app and server tests; needs neither the engine nor the game
./dev.sh     # builds what changed; server on 8082, app with live reload on http://localhost:5173
./build.sh   # a release in publish/
```

Run a release with `publish/wf_sc2_server --sc2-dir "<install>" --web-root publish/web --cache-dir <dir>`.

WebGPU needs HTTPS or localhost. The server handles caching, compression and the content security policy; whatever
terminates HTTPS in front of it should add `Strict-Transport-Security`.

## Change the engine

Set `S2MV_ENGINE_DIR` in `local.env` to a WhiteoutFlakes checkout to build against it instead of the pin. When the change
is pushed to the fork, move the pin: `git -C engine fetch && git -C engine checkout <commit>`, then commit `engine`.

The server uses engine headers that are not public API (the `#include`s at the top of `server/sc2_server.cpp`), so a new
pin can break its build.

## License

BSD-3-Clause, see [LICENSE](LICENSE). The engine and WhiteoutLib are BSD-3-Clause too; their notices, and the other
components, are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

StarCraft II's models, textures and sounds belong to Blizzard Entertainment and are not covered by this license.
