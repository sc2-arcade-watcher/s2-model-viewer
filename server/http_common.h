#pragma once

// HTTP plumbing: content types, response headers and reading a file. Taken from
// WhiteoutFlakes' wf_casc_server; see THIRD-PARTY-NOTICES.md.

#include <crow.h>

#include <algorithm>
#include <cctype>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace wf_http {

inline bool IEndsWith(std::string_view s, std::string_view suffix) {
    if (s.size() < suffix.size()) return false;
    return std::equal(suffix.rbegin(), suffix.rend(), s.rbegin(),
        [](char a, char b) { return std::tolower(static_cast<unsigned char>(a))
                                 == std::tolower(static_cast<unsigned char>(b)); });
}

inline const char* MimeFor(std::string_view path) {
    if (IEndsWith(path, ".html") || IEndsWith(path, ".htm")) return "text/html; charset=utf-8";
    if (IEndsWith(path, ".js") || IEndsWith(path, ".mjs"))   return "application/javascript; charset=utf-8";
    if (IEndsWith(path, ".wasm"))                            return "application/wasm";
    if (IEndsWith(path, ".css"))                             return "text/css; charset=utf-8";
    if (IEndsWith(path, ".json"))                            return "application/json; charset=utf-8";
    if (IEndsWith(path, ".png"))                             return "image/png";
    if (IEndsWith(path, ".jpg") || IEndsWith(path, ".jpeg")) return "image/jpeg";
    if (IEndsWith(path, ".mp3"))                             return "audio/mpeg";
    if (IEndsWith(path, ".wav"))                             return "audio/wav";
    if (IEndsWith(path, ".ogg"))                             return "audio/ogg";
    // Viewer reads everything else as ArrayBuffer.
    return "application/octet-stream";
}

inline std::optional<std::vector<char>> ReadDiskFile(const std::filesystem::path& p) {
    std::error_code ec;
    if (!std::filesystem::is_regular_file(p, ec)) return std::nullopt;
    std::ifstream f(p, std::ios::binary);
    if (!f) return std::nullopt;
    return std::vector<char>(std::istreambuf_iterator<char>(f),
                             std::istreambuf_iterator<char>());
}

inline void AddCommonHeaders(crow::response& res, std::string_view contentType,
                             std::string_view cacheControl = "no-store") {
    res.add_header("Access-Control-Allow-Origin", "*");
    res.add_header("Cache-Control", std::string(cacheControl));
    res.add_header("Content-Type", std::string(contentType));
}

inline crow::response Text(int code, std::string body, std::string_view cacheControl = "no-store") {
    crow::response res(code);
    AddCommonHeaders(res, "text/plain; charset=utf-8", cacheControl);
    res.body = std::move(body);
    return res;
}

} // namespace wf_http
