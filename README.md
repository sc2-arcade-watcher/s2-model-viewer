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
| `engine/` | Submodule: [WhiteoutFlakes](https://github.com/FernandoS27/WhiteoutFlakes). The server links it; its `packages/whiteout-js-viewer` is the browser engine |
| `patches/` | Our changes to the engine, applied by CMake |
| `deploy/` | A container image with the server, the page and nginx, and `stackctl`, which runs it |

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

WebGPU needs HTTPS or localhost. The server handles caching, compression and the content security policy.

**On a public host, put a proxy in front** (the image under [Deploy](#deploy) has one). Alone, the server can be stopped by a few visitors who read slowly, and takes
requests of any size. The proxy has to buffer answers, limit request bodies, terminate HTTPS and add
`Strict-Transport-Security`: see [server/nginx.example.conf](server/nginx.example.conf). The game's version is read at
the start, so restart the server after a game patch.

## Deploy

Needs Docker with Compose, and jq. The settings of each environment stay outside the repository, in
`~/.config/stackctl/s2-model-viewer/<env>/stack.env`: copy [stack.env.example](deploy/stack/stack.env.example) there and
set the address, `GAME_DIR` (where the server's copy of the game is kept) and `GAME_SOURCE` (the install to copy from).
Then, for an environment named `dev`:

```sh
deploy/stackctl dev check
deploy/stackctl dev game push                            # copies the game, 29 GB; prints its version
image=$(deploy/build-image | tail -n 1)                  # from the last commit; compiles everything the first time
deploy/stackctl dev deploy "$image" <game version>       # later without the version, to keep the current one
```

A deploy that does not come up healthy puts the previous image and game version back; `rollback` does so on request.
After a game patch: `game push`, then `game use <version>`. Old versions in `GAME_DIR` are yours to delete.

With `STACK_DOCKER_CONTEXT` set, all this happens on another machine's Docker engine. The site answers over plain HTTP:
put it behind a proxy that terminates HTTPS, and name that proxy in `EDGE_ADDRESS`.

## Change the engine

`engine/` is a plain commit of [WhiteoutFlakes](https://github.com/FernandoS27/WhiteoutFlakes). CMake puts `patches/*.patch` on
it when it configures, in order of their names, and stops if one does not fit. Do not edit `engine/` itself.

To change a patch, work in a checkout of your own, and set `S2MV_ENGINE_DIR` in `local.env` to build against it:

```sh
git clone https://github.com/FernandoS27/WhiteoutFlakes.git && cd WhiteoutFlakes
git checkout -b s2mv <the commit engine/ is on> && git am <this repository>/patches/*.patch
# edit, commit, then:
git format-patch --zero-commit -N -o <this repository>/patches <the commit engine/ is on>
```

To move the pin, rebase that branch, write the patches again, then
`cmake -P cmake/engine-patches.cmake && git -C engine fetch && git -C engine checkout <commit>`, and commit both.

The server uses engine headers that are not public API (the `#include`s at the top of `server/sc2_server.cpp`), so a new
pin can break its build.

## License

BSD-3-Clause, see [LICENSE](LICENSE). The engine and WhiteoutLib are BSD-3-Clause too; their notices, and the other
components, are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

StarCraft II's models, textures and sounds belong to Blizzard Entertainment and are not covered by this license.
