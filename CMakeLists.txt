# Two builds from one tree, chosen by the toolchain (see CMakePresets.json):
#   native       wf_sc2_server and its tests
#   Emscripten   the browser engine, from the engine's own package
cmake_minimum_required(VERSION 3.25)
project(s2_model_viewer LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

option(S2MV_BUILD_SERVER "Build the server, which links the engine" ON)
set(S2MV_ENGINE_DIR "" CACHE PATH "Engine checkout, with our patches, to use instead of the submodule")
if(NOT S2MV_ENGINE_DIR)
    set(S2MV_ENGINE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/engine")
endif()

if(EMSCRIPTEN OR S2MV_BUILD_SERVER)
    if(NOT EXISTS "${S2MV_ENGINE_DIR}/externals/WhiteoutLib/CMakeLists.txt")
        message(FATAL_ERROR "No engine at ${S2MV_ENGINE_DIR}. Run ./setup.sh.")
    endif()
    if(S2MV_ENGINE_DIR STREQUAL "${CMAKE_CURRENT_SOURCE_DIR}/engine")
        include(cmake/engine-patches.cmake)
        engine_patches("${S2MV_ENGINE_DIR}" "${CMAKE_CURRENT_SOURCE_DIR}/patches" apply)
        file(GLOB patches CONFIGURE_DEPENDS patches/*.patch)
        set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${patches})
    endif()
    if(NOT EMSCRIPTEN AND NOT MSVC)
        # Some compilers target processors that fuse a multiplication with the addition after it (Ubuntu's amd64v3
        # packages do). The engine's particle code compiles for those only when told that fusing is off.
        # https://gcc.gnu.org/onlinedocs/gcc/Optimize-Options.html#index-ffp-contract
        add_compile_options(-ffp-contract=off)
        add_compile_definitions(CORNFLAKES_FP_CONTRACT_DISABLED)
    endif()
    # Only what our own targets need of it gets built.
    add_subdirectory("${S2MV_ENGINE_DIR}" engine EXCLUDE_FROM_ALL)
endif()

if(EMSCRIPTEN)
    add_custom_target(browser_engine ALL DEPENDS wf_web)
else()
    enable_testing()
    add_subdirectory(server)
endif()
