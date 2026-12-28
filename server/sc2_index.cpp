#include "sc2_index.h"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <unordered_map>
#include <unordered_set>

namespace wf_sc2 {

namespace {

int HexDigit(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

std::optional<std::string> PercentDecode(std::string_view in) {
    std::string out;
    out.reserve(in.size());
    for (std::size_t i = 0; i < in.size(); ++i) {
        if (in[i] != '%') {
            out += in[i];
            continue;
        }
        if (i + 2 >= in.size()) return std::nullopt;
        const int hi = HexDigit(in[i + 1]), lo = HexDigit(in[i + 2]);
        if (hi < 0 || lo < 0) return std::nullopt;
        out += static_cast<char>(hi * 16 + lo);
        i += 2;
    }
    return out;
}

bool HasServedExtension(std::string_view path) {
    static constexpr std::string_view kExts[] = {".m3",  ".m3a", ".dds", ".tga",
                                                 ".png", ".ogg", ".wav", ".mp3"};
    return std::any_of(std::begin(kExts), std::end(kExts),
                       [&](std::string_view e) { return path.ends_with(e); });
}

// The `assets/...` part, which is how the catalog and an `.m3` name a file.
std::string_view AssetTail(std::string_view path) {
    if (path.starts_with("assets/")) return path;
    const auto at = path.find("/assets/");
    return at == std::string_view::npos ? path : path.substr(at + 1);
}

void AppendJsonString(std::string& out, std::string_view s) {
    out += '"';
    for (const char c : s) {
        if (c == '"' || c == '\\') {
            out += '\\';
            out += c;
        } else if (static_cast<unsigned char>(c) < 0x20) {
            char buf[8];
            std::snprintf(buf, sizeof buf, "\\u%04x", static_cast<unsigned>(c));
            out += buf;
        } else {
            out += c;
        }
    }
    out += '"';
}

} // namespace

bool HasPlainSegments(std::string_view path) {
    for (std::size_t at = 0; at <= path.size();) {
        const std::size_t end = std::min(path.find('/', at), path.size());
        const std::string_view segment = path.substr(at, end - at);
        if (segment.empty() || segment == "." || segment == "..") return false;
        at = end + 1;
    }
    return true;
}

std::optional<std::string> AssetPathFromUrl(std::string_view urlTail) {
    auto path = PercentDecode(urlTail);
    if (!path) return std::nullopt;
    for (char& c : *path) {
        // ':' names a CASC mount; control bytes have no business in a path.
        if (c == ':' || static_cast<unsigned char>(c) < 0x20) return std::nullopt;
        c = c == '\\' ? '/' : static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    if (!HasPlainSegments(*path) || !HasServedExtension(*path)) return std::nullopt;
    return path;
}

ModelIndex BuildModelIndex(const std::vector<std::string>& listing,
                           const AnimationLookup& animationsFor) {
    std::unordered_set<std::string_view> shipped;
    ModelIndex index;
    for (const std::string& path : listing) {
        if (path.ends_with(".m3a")) shipped.insert(AssetTail(path));
        else if (path.ends_with(".m3")) index.models.push_back({path, {}});
    }
    std::sort(index.models.begin(), index.models.end(),
              [](const ModelEntry& a, const ModelEntry& b) { return a.path < b.path; });

    std::unordered_map<std::string, int> ids;
    for (ModelEntry& model : index.models) {
        for (std::string& anim : animationsFor(model.path)) {
            if (!shipped.contains(AssetTail(anim))) continue;
            const auto [it, added] = ids.try_emplace(anim, static_cast<int>(index.animations.size()));
            if (added) index.animations.push_back(std::move(anim));
            model.animations.push_back(it->second);
        }
    }
    return index;
}

std::string ModelIndexJson(const std::string& build, const ModelIndex& index) {
    std::string out = "{\"build\":";
    AppendJsonString(out, build);
    out += ",\"animations\":[";
    for (std::size_t i = 0; i < index.animations.size(); ++i) {
        if (i) out += ',';
        AppendJsonString(out, index.animations[i]);
    }
    out += "],\"models\":[";
    for (std::size_t i = 0; i < index.models.size(); ++i) {
        const ModelEntry& model = index.models[i];
        out += i ? ",[" : "[";
        AppendJsonString(out, model.path);
        for (std::size_t a = 0; a < model.animations.size(); ++a) {
            out += a ? "," : ",[";
            out += std::to_string(model.animations[a]);
        }
        out += model.animations.empty() ? "]" : "]]";
    }
    out += "]}";
    return out;
}

} // namespace wf_sc2
