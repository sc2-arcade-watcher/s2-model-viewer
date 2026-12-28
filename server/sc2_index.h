#pragma once

// ============================================================================
// What the StarCraft II asset server may serve, and the model index the web
// viewer browses. No HTTP and no storage here, so both are unit-tested.
// ============================================================================

#include <functional>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace wf_sc2 {

/// Whether every segment of a relative path is a name: none empty, `.` or
/// `..`. So nothing climbs, and one file has one spelling.
bool HasPlainSegments(std::string_view path);

/// The storage path a request URL's tail names, lowercased with `/`
/// separators, or nullopt when it must not be served: malformed escapes, a
/// path that is absolute, mount-qualified or climbs, or a file that is not a
/// model, animation, texture or sound. Expects the tail still
/// percent-encoded, which is how Crow hands it over.
std::optional<std::string> AssetPathFromUrl(std::string_view urlTail);

struct ModelEntry {
    std::string path;            ///< Full storage path.
    std::vector<int> animations; ///< Indices into ModelIndex::animations.
};

struct ModelIndex {
    std::vector<ModelEntry> models;      ///< Sorted by path.
    std::vector<std::string> animations; ///< `.m3a` paths as a model names them.
};

/// The `.m3a` files the game's catalog names for one model path.
using AnimationLookup = std::function<std::vector<std::string>(const std::string&)>;

/// Index every `.m3` in @p listing (lowercase, `/`-separated). An animation
/// file the listing does not carry is left out, so the page never asks for it.
ModelIndex BuildModelIndex(const std::vector<std::string>& listing,
                           const AnimationLookup& animationsFor);

/// `{"build":…,"animations":[…],"models":[["path",[0,1]],["path"],…]}`
std::string ModelIndexJson(const std::string& build, const ModelIndex& index);

} // namespace wf_sc2
