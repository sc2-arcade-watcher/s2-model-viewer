#pragma once

// The web app's own files, held in memory with what HTTP caching needs: a
// validator that follows the content, and a compressed copy where it helps.

#include <cstdint>
#include <filesystem>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <unordered_map>

namespace wf_sc2 {

/// `level` as zlib counts it, 1 fastest to 9 smallest. Empty on failure.
std::string Gzip(std::string_view in, int level);

/// FNV-1a, for validators; not a defence against anyone.
std::uint64_t Hash(std::string_view in);

class StaticSite {
public:
    struct File {
        std::string etag;
        std::string body;
        std::string gzip; // empty when compressing gains nothing
        std::filesystem::file_time_type modified;
        std::uintmax_t size = 0;
    };

    explicit StaticSite(std::filesystem::path root) : root_(std::move(root)) {}

    /// The file at `relPath`, reread when it has changed on disk. Null when
    /// there is none, or the path would leave the root.
    std::shared_ptr<const File> Find(const std::string& relPath);

    /// Whether this URL never means other bytes: the app's build puts a content
    /// hash in the names under `app/`, and the engine asks for its large files
    /// by build (`?v=`).
    static bool IsPermanent(std::string_view relPath, bool hasVersion) {
        return hasVersion || relPath.starts_with("app/");
    }

private:
    std::filesystem::path root_;
    std::mutex mutex_;
    std::unordered_map<std::string, std::shared_ptr<const File>> files_;
};

} // namespace wf_sc2
