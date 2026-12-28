// StarCraft II asset server: the game's CASC over HTTP for the web viewer,
// plus the model index it browses.
//
// Routes:
//   GET /v1/build.json          current build and its index URL (never cached)
//   GET /v1/index/<build>.json  every model and its external animations
//   GET /v1/stock/<build>/<p>   one file; <p> is a storage path, or an
//                               `assets/...` path as an `.m3` names it
//   GET /healthz, GET /<file>   liveness, and static files from --web-root
//   GET /m/<model>, GET /local  the web app's own pages: its index.html
//
// The build is part of the URL, so a file's bytes never change under it and
// responses can be cached for good; a game patch moves every URL.

#include "http_common.h"
#include "sc2_index.h"
#include "static_site.h"

#include "io/file_content_provider.h"
#include "io/storage/casc_registry.h"
#include "io/storage/game_rules.h"
#include "io/storage/install_locator.h"
#include "renderer/profiles/sc2_heroes/sc2_model_catalog.h"

#include <cstdint>
#include <cstdlib>

namespace fs = std::filesystem;
namespace io = whiteout::flakes::io;
using whiteout::flakes::ContentRef;
using whiteout::flakes::ProductId;
using whiteout::flakes::renderer::profiles::sc2_heroes::Sc2ModelCatalog;

namespace {

constexpr const char* kImmutable = "public, max-age=31536000, immutable";
constexpr const char* kShort = "public, max-age=300";

// Part of the build tag: raise it when the same game build would answer
// differently (mod precedence, index format), or clients keep the old bytes.
constexpr int kServerRevision = 2;

struct Args {
    std::string sc2Dir;
    std::string webRoot = "web";
    std::string cacheDir;
    std::string bind = "127.0.0.1";
    int port = 8081;
};

[[noreturn]] void Usage(const char* prog) {
    std::fprintf(stderr,
        "usage: %s [--sc2-dir <install>] [--port N] [--bind ADDR]\n"
        "          [--web-root DIR] [--cache-dir DIR]\n"
        "  --sc2-dir    StarCraft II install (auto-discovered when omitted)\n"
        "  --port       HTTP port (default 8081)\n"
        "  --bind       Listen address (default 127.0.0.1)\n"
        "  --web-root   Static file root (default ./web)\n"
        "  --cache-dir  Keep the model index here between runs\n",
        prog);
    std::exit(2);
}

Args ParseArgs(int argc, char** argv) {
    Args a;
    for (int i = 1; i < argc; ++i) {
        const std::string_view k = argv[i];
        auto next = [&]() -> std::string {
            if (i + 1 >= argc) Usage(argv[0]);
            return argv[++i];
        };
        if      (k == "--sc2-dir")   a.sc2Dir   = next();
        else if (k == "--port")      a.port     = std::atoi(next().c_str());
        else if (k == "--bind")      a.bind     = next();
        else if (k == "--web-root")  a.webRoot  = next();
        else if (k == "--cache-dir") a.cacheDir = next();
        else Usage(argv[0]);
    }
    if (a.port <= 0 || a.port > 65535) Usage(argv[0]);
    return a;
}

// Safe in a URL segment and a file name.
std::string BuildTag(const std::string& root) {
    std::string error, tag;
    io::CascOpenKey key; // the one BuildGameStorage opened, so this shares it
    key.root = root;
    if (const auto casc = io::AcquireSharedCasc(key, error))
        if (const auto product = casc->Storage().product())
            tag = product->version.empty() ? product->buildId : product->version;
    for (char& c : tag)
        if (!std::isalnum(static_cast<unsigned char>(c)) && c != '.') c = '_';
    return tag.empty() ? tag : tag + "-r" + std::to_string(kServerRevision);
}

// Empty when the game's catalog cannot be read. Without it the index would lack
// the external animations, and clients keep an index for good.
std::string BuildIndexJson(const std::string& build, const std::string& sc2Dir,
                           const io::GameStorage& storage) {
    std::vector<std::string> listing;
    storage.List([&](std::string p) { listing.push_back(std::move(p)); });

    // The catalog reads through a provider; this one shares the open storage.
    io::FileContentProvider provider;
    provider.SetGame(ProductId::Sc2);
    provider.SetInstallPath(sc2Dir);
    Sc2ModelCatalog catalog;
    catalog.SetContentProvider(&provider);
    if (!catalog.Prewarm()) return {};

    const auto index = wf_sc2::BuildModelIndex(listing, [&](const std::string& model) {
        return catalog.AnimationsFor(ContentRef::FromPath(model));
    });
    std::printf("[wf_sc2_server] index: %zu models, %zu animation files\n",
                index.models.size(), index.animations.size());
    return wf_sc2::ModelIndexJson(build, index);
}

std::string LoadOrBuildIndex(const Args& args, const std::string& build,
                             const io::GameStorage& storage) {
    const fs::path file = args.cacheDir.empty() ? fs::path() : fs::path(args.cacheDir) / ("index-" + build + ".json");
    if (!file.empty())
        if (auto bytes = wf_http::ReadDiskFile(file); bytes && !bytes->empty())
            return std::string(bytes->begin(), bytes->end());

    std::string json = BuildIndexJson(build, args.sc2Dir, storage);
    if (!file.empty() && !json.empty()) {
        // Written aside and renamed, so an interrupted run leaves no half file.
        std::error_code ec;
        fs::create_directories(file.parent_path(), ec);
        const fs::path tmp = file.string() + ".tmp";
        std::ofstream out(tmp, std::ios::binary);
        out.write(json.data(), static_cast<std::streamsize>(json.size()));
        out.close();
        if (out) fs::rename(tmp, file, ec);
        if (!out || ec)
            std::fprintf(stderr, "[wf_sc2_server] could not save %s\n", file.string().c_str());
    }
    return json;
}

// The bytes follow from build and path alone, so the path is the validator.
// Weak, as it also stands for the compressed copy.
std::string ETagFor(const std::string& build, const std::string& path) {
    char hex[17];
    std::snprintf(hex, sizeof hex, "%016llx",
                  static_cast<unsigned long long>(wf_sc2::Hash(path)));
    return "W/\"" + build + "-" + hex + "\"";
}

bool AcceptsGzip(const crow::request& req) {
    return req.get_header_value("Accept-Encoding").find("gzip") != std::string::npos;
}

// Any of the validators the client holds; a proxy may send several.
bool Unchanged(const crow::request& req, const std::string& etag) {
    return req.get_header_value("If-None-Match").find(etag) != std::string::npos;
}

crow::response NotModified(const std::string& etag, const char* cacheControl) {
    crow::response res(304);
    res.add_header("ETag", etag);
    res.add_header("Cache-Control", cacheControl);
    res.add_header("Vary", "Accept-Encoding");
    return res;
}

// The page runs its own scripts and the engine's WASM, talks to this server
// alone, and cannot be framed. `blob:` is how a visitor's own files are read.
// https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy
constexpr const char* kPagePolicy =
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; "
    "font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob:; "
    "connect-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

crow::response SiteFile(wf_sc2::StaticSite& site, const crow::request& req, const std::string& path) {
    const auto file = site.Find(path);
    if (!file) return wf_http::Text(404, "not found");
    // no-cache keeps the copy but checks it each time, which costs an unchanged
    // file one empty answer.
    const char* cache = wf_sc2::StaticSite::IsPermanent(path, req.url_params.get("v") != nullptr)
                            ? kImmutable : "no-cache";
    if (Unchanged(req, file->etag)) return NotModified(file->etag, cache);

    crow::response res(200);
    wf_http::AddCommonHeaders(res, wf_http::MimeFor(path), cache);
    res.add_header("ETag", file->etag);
    res.add_header("Vary", "Accept-Encoding");
    if (wf_http::IEndsWith(path, ".html")) res.add_header("Content-Security-Policy", kPagePolicy);
    if (!file->gzip.empty() && AcceptsGzip(req)) {
        res.add_header("Content-Encoding", "gzip");
        res.body = file->gzip;
    } else {
        res.body = file->body;
    }
    return res;
}

// On every answer, errors included. https://crowcpp.org/master/guides/middleware/
struct SecurityHeaders {
    struct context {};
    void before_handle(crow::request&, crow::response&, context&) {}
    void after_handle(crow::request&, crow::response& res, context&) {
        res.set_header("X-Content-Type-Options", "nosniff");
        res.set_header("Referrer-Policy", "strict-origin-when-cross-origin");
        res.set_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        // Or Crow states a length of 0, as if the unchanged file were empty. Set
        // here because it does not survive the handler's return.
        if (res.code == 304) res.manual_length_header = true;
    }
};

} // namespace

int main(int argc, char** argv) {
    Args args = ParseArgs(argc, argv);
    if (args.sc2Dir.empty()) args.sc2Dir = io::InstallLocator().Sc2();
    if (args.sc2Dir.empty()) {
        std::fprintf(stderr, "[wf_sc2_server] no StarCraft II install found; pass --sc2-dir\n");
        return 1;
    }

    io::StorageConfig config;
    config.game = ProductId::Sc2;
    config.installPath = args.sc2Dir;
    const auto storage = io::BuildGameStorage(config, nullptr);
    if (!storage->HasCasc()) {
        std::fprintf(stderr, "[wf_sc2_server] no CASC storage at '%s'\n", args.sc2Dir.c_str());
        return 1;
    }
    const std::string build = BuildTag(args.sc2Dir);
    if (build.empty()) {
        std::fprintf(stderr, "[wf_sc2_server] the storage names no build\n");
        return 1;
    }
    const std::string indexJson = LoadOrBuildIndex(args, build, *storage);
    if (indexJson.empty()) {
        std::fprintf(stderr, "[wf_sc2_server] the game's model catalog cannot be read; is the install complete?\n");
        return 1;
    }
    // A few MB of near-identical paths that every visit starts with.
    const std::string indexGzip = wf_sc2::Gzip(indexJson, 9);
    wf_sc2::StaticSite site(fs::absolute(args.webRoot));

    crow::App<SecurityHeaders> app;
    app.loglevel(crow::LogLevel::Warning);

    CROW_ROUTE(app, "/healthz")([] { return wf_http::Text(200, "ok"); });

    CROW_ROUTE(app, "/v1/build.json")
    ([&build] {
        crow::response res(200);
        wf_http::AddCommonHeaders(res, "application/json; charset=utf-8", "no-cache");
        res.body = "{\"build\":\"" + build + "\",\"index\":\"/v1/index/" + build +
                   ".json\",\"stock\":\"/v1/stock/" + build + "/\"}";
        return res;
    });

    CROW_ROUTE(app, "/v1/index/<string>")
    ([&](const crow::request& req, const std::string& name) {
        if (name != build + ".json") return wf_http::Text(404, "unknown build");
        crow::response res(200);
        wf_http::AddCommonHeaders(res, "application/json; charset=utf-8", kImmutable);
        res.add_header("Vary", "Accept-Encoding");
        if (!indexGzip.empty() && AcceptsGzip(req)) {
            res.add_header("Content-Encoding", "gzip");
            res.body = indexGzip;
        } else {
            res.body = indexJson;
        }
        return res;
    });

    CROW_ROUTE(app, "/v1/stock/<string>/<path>")
    ([&](const crow::request& req, const std::string& urlBuild, const std::string& tail) {
        if (urlBuild != build) return wf_http::Text(404, "unknown build");
        const auto path = wf_sc2::AssetPathFromUrl(tail);
        if (!path) return wf_http::Text(400, "not a servable path");

        const std::string etag = ETagFor(build, *path);
        if (Unchanged(req, etag)) return NotModified(etag, kImmutable);
        io::SourceRead read;
        // The art tier picks between Warcraft III's two sets of files; other games ignore it.
        if (!storage->Read(*path, whiteout::flakes::Wc3ArtTier::Classic, read)) return wf_http::Text(404, "not found", kShort);
        crow::response res(200);
        // By what was read: a `.tga` request can be answered with a `.dds`.
        wf_http::AddCommonHeaders(res, wf_http::MimeFor(read.actualExt), kImmutable);
        res.add_header("ETag", etag);
        res.add_header("Vary", "Accept-Encoding");
        const std::string_view bytes(reinterpret_cast<const char*>(read.data.data()), read.data.size());
        // Quick rather than small, as this runs per request. Proxies leave these
        // types alone, not knowing them to compress well.
        if (AcceptsGzip(req))
            if (std::string packed = wf_sc2::Gzip(bytes, 4);
                !packed.empty() && packed.size() < bytes.size() / 10 * 9) {
                res.add_header("Content-Encoding", "gzip");
                res.body = std::move(packed);
                return res;
            }
        res.body.assign(bytes);
        return res;
    });

    CROW_ROUTE(app, "/")([&site](const crow::request& req) { return SiteFile(site, req, "index.html"); });
    // Links into the app: it reads the address itself.
    CROW_ROUTE(app, "/m/<path>")
    ([&site](const crow::request& req, const std::string&) { return SiteFile(site, req, "index.html"); });
    CROW_ROUTE(app, "/local")
    ([&site](const crow::request& req) { return SiteFile(site, req, "index.html"); });
    CROW_ROUTE(app, "/<path>")
    ([&site](const crow::request& req, const std::string& path) { return SiteFile(site, req, path); });

    std::printf("[wf_sc2_server] build %s, http://%s:%d/\n", build.c_str(), args.bind.c_str(), args.port);
    std::fflush(stdout);
    app.bindaddr(args.bind).port(static_cast<std::uint16_t>(args.port)).multithreaded().run();
    // run() also returns when the port is taken, having logged it.
    // https://crowcpp.org/master/reference/classcrow_1_1_crow.html
    return app.is_bound() ? 0 : 1;
}
