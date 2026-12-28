#include "static_site.h"

#include "sc2_index.h"

#include <zlib.h>

#include <cstdio>
#include <fstream>
#include <iterator>

namespace fs = std::filesystem;

namespace wf_sc2 {

std::string Gzip(std::string_view in, int level) {
    z_stream z{};
    // 15 + 16: the largest window, with a gzip header. https://zlib.net/manual.html
    if (deflateInit2(&z, level, Z_DEFLATED, 15 + 16, 9, Z_DEFAULT_STRATEGY) != Z_OK)
        return {};
    std::string out(deflateBound(&z, static_cast<uLong>(in.size())), '\0');
    z.next_in = reinterpret_cast<Bytef*>(const_cast<char*>(in.data()));
    z.avail_in = static_cast<uInt>(in.size());
    z.next_out = reinterpret_cast<Bytef*>(out.data());
    z.avail_out = static_cast<uInt>(out.size());
    const bool ok = deflate(&z, Z_FINISH) == Z_STREAM_END;
    out.resize(ok ? z.total_out : 0);
    deflateEnd(&z);
    return out;
}

std::uint64_t Hash(std::string_view in) {
    std::uint64_t h = 1469598103934665603ull;
    for (const char c : in)
        h = (h ^ static_cast<unsigned char>(c)) * 1099511628211ull;
    return h;
}

std::shared_ptr<const StaticSite::File> StaticSite::Find(const std::string& relPath) {
    // The spelling is the key below, so a file held once per spelling would let
    // anyone fill the memory. An absolute path ("//etc/passwd" on the wire) has
    // an empty segment; path's operator/ would drop the root for it.
    if (!HasPlainSegments(relPath) || relPath.find('\0') != std::string::npos ||
        fs::path(relPath).has_root_path())
        return nullptr;
    const fs::path path = root_ / relPath;
    std::error_code ec;
    if (!fs::is_regular_file(path, ec)) return nullptr;
    const auto modified = fs::last_write_time(path, ec);
    const auto size = ec ? 0 : fs::file_size(path, ec);
    if (ec) return nullptr;

    // Held while reading, so a burst of first visitors compresses each file once.
    const std::lock_guard lock(mutex_);
    auto& entry = files_[relPath];
    if (entry && entry->modified == modified && entry->size == size) return entry;

    std::ifstream in(path, std::ios::binary);
    if (!in) return nullptr;
    auto file = std::make_shared<File>();
    file->body.assign(std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>());
    file->modified = modified;
    file->size = size;
    char etag[24];
    std::snprintf(etag, sizeof etag, "W/\"%016llx\"",
                  static_cast<unsigned long long>(Hash(file->body)));
    file->etag = etag;
    file->gzip = Gzip(file->body, 9);
    // Fonts and images are compressed already.
    if (file->gzip.size() > file->body.size() / 10 * 9) file->gzip.clear();
    entry = std::move(file);
    return entry;
}

} // namespace wf_sc2
