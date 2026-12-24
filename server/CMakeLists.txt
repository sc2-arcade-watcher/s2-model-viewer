include(FetchContent)
find_package(ZLIB REQUIRED) # compresses responses

# Path rules, model index and static files: no HTTP and no engine, so the tests
# build in seconds.
add_library(server_core STATIC sc2_index.cpp static_site.cpp)
target_include_directories(server_core PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}")
target_link_libraries(server_core PUBLIC ZLIB::ZLIB)

if(S2MV_BUILD_SERVER)
    # Header-only. SOURCE_SUBDIR=no-such-dir skips its own CMakeLists; Crow finds
    # it through ASIO_INCLUDE_DIR.
    FetchContent_Declare(asio
        GIT_REPOSITORY https://github.com/chriskohlhoff/asio.git
        GIT_TAG        asio-1-38-0
        GIT_SHALLOW    TRUE
        SOURCE_SUBDIR  no-such-dir)
    FetchContent_MakeAvailable(asio)
    set(ASIO_INCLUDE_DIR "${asio_SOURCE_DIR}/include" CACHE PATH "Asio headers (for Crow)" FORCE)

    set(CROW_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
    set(CROW_BUILD_TESTS    OFF CACHE BOOL "" FORCE)
    set(CROW_INSTALL        OFF CACHE BOOL "" FORCE)
    FetchContent_Declare(crow
        GIT_REPOSITORY https://github.com/CrowCpp/Crow.git
        GIT_TAG        v1.3.2
        GIT_SHALLOW    TRUE)
    FetchContent_MakeAvailable(crow)

    # Reads through the engine's own storage code, so a model finds the same
    # files here as in the desktop viewer.
    add_executable(wf_sc2_server sc2_server.cpp)
    target_link_libraries(wf_sc2_server PRIVATE server_core WhiteoutFlakesLib Crow::Crow)
    # Crow doesn't hand ASIO_INCLUDE_DIR on to its users.
    target_include_directories(wf_sc2_server PRIVATE "${ASIO_INCLUDE_DIR}")
    target_compile_definitions(wf_sc2_server PRIVATE ASIO_STANDALONE)
endif()

# https://github.com/catchorg/Catch2/blob/v3.7.1/docs/cmake-integration.md
FetchContent_Declare(Catch2
    GIT_REPOSITORY https://github.com/catchorg/Catch2.git
    GIT_TAG        v3.7.1
    GIT_SHALLOW    TRUE)
FetchContent_MakeAvailable(Catch2)
list(APPEND CMAKE_MODULE_PATH "${catch2_SOURCE_DIR}/extras")
include(Catch)
add_executable(server_test tests/server_test.cpp)
target_link_libraries(server_test PRIVATE server_core Catch2::Catch2WithMain)
catch_discover_tests(server_test)
