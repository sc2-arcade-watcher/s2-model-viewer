// ============================================================================
// wf_sc2_server without its HTTP: which request paths it will serve, the model
// index the app browses, and the app's static files. The path rules are the
// server's only gate in front of a storage read, so what they refuse matters as
// much as what they accept.
// ============================================================================

#include <catch2/catch_test_macros.hpp>

#include "sc2_index.h"
#include "static_site.h"

#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

using wf_sc2::AssetPathFromUrl;
using wf_sc2::BuildModelIndex;
using wf_sc2::ModelIndexJson;

TEST_CASE("Asset URLs decode to lowercase storage paths", "[sc2server]") {
    CHECK(AssetPathFromUrl("Assets/Units/Terran/Marine/Marine.m3") ==
          "assets/units/terran/marine/marine.m3");
    CHECK(AssetPathFromUrl("assets%5Ctextures%5Crecall%20logo.PNG") ==
          "assets/textures/recall logo.png");
    CHECK(AssetPathFromUrl("mods/liberty.sc2mod/base.sc2assets/assets/x.m3a").has_value());
    // Dots inside a name are ordinary; only whole dot segments climb.
    CHECK(AssetPathFromUrl("assets/a..b/x.dds").has_value());
}

TEST_CASE("Asset URLs that climb, mount or escape badly are refused", "[sc2server]") {
    for (const char* bad : {
             "", "/etc/passwd.dds", "assets//x.dds", "assets/../x.dds", "../x.dds", "./x.dds",
             "assets/%2e%2e/x.dds", "assets%2F..%2Fx.dds", "assets\\..\\x.dds", "%2Fetc/x.dds",
             "war3.w3mod:units/x.dds", "c%3A/x.dds", "assets/x.dds%00", "assets/x%0a.dds",
             "assets/%zz.dds", "assets/x.dds%", "assets/x.dds%2", "assets/x.dds/"}) {
        INFO(bad);
        CHECK_FALSE(AssetPathFromUrl(bad).has_value());
    }
}

TEST_CASE("Only models, animations, textures and sounds are served", "[sc2server]") {
    CHECK(AssetPathFromUrl("assets/a.ogg").has_value());
    CHECK_FALSE(AssetPathFromUrl("base.sc2data/gamedata/modeldata.xml").has_value());
    CHECK_FALSE(AssetPathFromUrl("scripts/natives.galaxy").has_value());
    CHECK_FALSE(AssetPathFromUrl("assets/noextension").has_value());
}

TEST_CASE("The model index joins models to the animation files that ship", "[sc2server]") {
    const std::vector<std::string> listing = {
        "mods/b.sc2mod/base.sc2assets/assets/units/zealot.m3",
        "mods/a.sc2mod/base.sc2assets/assets/units/marine.m3",
        "mods/a.sc2mod/base.sc2assets/assets/units/zealot_anims.m3a",
        "mods/a.sc2mod/base.sc2assets/assets/textures/x.dds",
    };
    const auto index = BuildModelIndex(listing, [](const std::string& model) {
        if (model.ends_with("zealot.m3"))
            return std::vector<std::string>{"assets/units/missing.m3a",
                                            "assets/units/zealot_anims.m3a"};
        return std::vector<std::string>{};
    });
    REQUIRE(index.models.size() == 2);
    CHECK(index.models[0].path.ends_with("marine.m3")); // sorted by path
    CHECK(index.models[0].animations.empty());
    CHECK(index.animations == std::vector<std::string>{"assets/units/zealot_anims.m3a"});
    CHECK(index.models[1].animations == std::vector<int>{0});

    CHECK(ModelIndexJson("5.0-r1", index) ==
          R"({"build":"5.0-r1","animations":["assets/units/zealot_anims.m3a"],"models":[)"
          R"(["mods/a.sc2mod/base.sc2assets/assets/units/marine.m3"],)"
          R"(["mods/b.sc2mod/base.sc2assets/assets/units/zealot.m3",[0]]]})");
}

TEST_CASE("Index JSON escapes what a path could break it with", "[sc2server]") {
    const auto index = BuildModelIndex({"assets/a\"b\\c\n.m3"}, [](const std::string&) {
        return std::vector<std::string>{};
    });
    CHECK(ModelIndexJson("b", index) ==
          R"({"build":"b","animations":[],"models":[["assets/a\"b\\c\u000a.m3"]]})");
}

TEST_CASE("Static files carry a validator that follows their content", "[sc2server]") {
    namespace fs = std::filesystem;
    const fs::path root = fs::temp_directory_path() / "wf_static_site_test";
    fs::remove_all(root);
    fs::create_directories(root / "app");
    const auto write = [&](const char* name, const std::string& text) {
        std::ofstream(root / name, std::ios::binary) << text;
    };
    write("index.html", std::string(5000, 'a'));
    write("app/tiny.js", "x");

    wf_sc2::StaticSite site(root);
    const auto first = site.Find("index.html");
    REQUIRE(first);
    REQUIRE(first->body.size() == 5000);
    REQUIRE(first->gzip.size() < 200);
    REQUIRE(site.Find("index.html") == first); // held, not reread

    write("index.html", std::string(5001, 'b'));
    const auto second = site.Find("index.html");
    REQUIRE(second->etag != first->etag);
    REQUIRE(second->body.front() == 'b');

    REQUIRE(site.Find("app/tiny.js")->gzip.empty()); // would only grow
    REQUIRE_FALSE(site.Find("missing.js"));
    REQUIRE_FALSE(site.Find("app"));
    REQUIRE_FALSE(site.Find("../wf_static_site_test/index.html"));
    REQUIRE_FALSE(site.Find((root / "index.html").string()));
    // Each other spelling would be held as a file of its own.
    for (const char* spelling : {"./index.html", "././index.html", "app//tiny.js", "app/./tiny.js", "app/../index.html"})
        REQUIRE_FALSE(site.Find(spelling));

    REQUIRE(wf_sc2::StaticSite::IsPermanent("app/tiny.js", false));
    REQUIRE(wf_sc2::StaticSite::IsPermanent("whiteout-js-viewer/wf-core.wasm", true));
    REQUIRE_FALSE(wf_sc2::StaticSite::IsPermanent("index.html", false));
    fs::remove_all(root);
}
