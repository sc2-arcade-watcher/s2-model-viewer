# engine/ is pinned to plain upstream; our changes to it are patches/*.patch.
#
# Included while configuring, this puts them on the submodule's files. Run as
# a script, `cmake -P cmake/engine-patches.cmake`, it takes them off again:
# git will not move the pin over patched files, so setup.sh does that first.
cmake_minimum_required(VERSION 3.25)

function(engine_patches engine patches action)
    find_program(GIT_EXECUTABLE git REQUIRED)
    set(git "${GIT_EXECUTABLE}" -C "${engine}")
    execute_process(COMMAND ${git} rev-parse --absolute-git-dir
        OUTPUT_VARIABLE git_dir OUTPUT_STRIP_TRAILING_WHITESPACE COMMAND_ERROR_IS_FATAL ANY)
    # The server and the browser engine may configure at the same time.
    file(LOCK "${git_dir}/s2mv-patches.lock" GUARD FUNCTION TIMEOUT 60)
    set(applied "${git_dir}/s2mv-applied.patch") # what is on the files now
    set(wanted "${git_dir}/s2mv-wanted.patch")

    if(action STREQUAL "apply")
        # Several of them change one file, and git applies and checks patch files
        # one by one. So make a single patch of their sum, in an index of its own.
        file(GLOB series "${patches}/*.patch") # sorted by name
        set(index "${CMAKE_COMMAND}" -E env "GIT_INDEX_FILE=${git_dir}/s2mv-index" ${git})
        execute_process(COMMAND ${index} read-tree HEAD COMMAND_ERROR_IS_FATAL ANY)
        execute_process(COMMAND ${index} apply --cached --whitespace=nowarn ${series}
            RESULT_VARIABLE failed ERROR_VARIABLE error)
        if(failed)
            message(FATAL_ERROR "patches/ does not fit the commit engine/ is on:\n${error}")
        endif()
        execute_process(COMMAND ${index} diff-index --cached --patch --binary HEAD
            OUTPUT_FILE "${wanted}" COMMAND_ERROR_IS_FATAL ANY)
        # Already there: leave the files alone, or everything would be built again.
        # Not when something else is recorded, which may hold more than this.
        execute_process(COMMAND "${CMAKE_COMMAND}" -E compare_files "${wanted}" "${applied}"
            RESULT_VARIABLE differs OUTPUT_QUIET ERROR_QUIET)
        execute_process(COMMAND ${git} apply -R --check "${wanted}"
            RESULT_VARIABLE missing OUTPUT_QUIET ERROR_QUIET)
        if(NOT missing AND (NOT differs OR NOT EXISTS "${applied}"))
            file(RENAME "${wanted}" "${applied}")
            return()
        endif()
    endif()

    if(EXISTS "${applied}")
        execute_process(COMMAND ${git} apply -R --whitespace=nowarn "${applied}"
            RESULT_VARIABLE failed ERROR_VARIABLE error OUTPUT_QUIET)
        if(failed)
            # Fine when they would go on: then the files were reset by hand.
            execute_process(COMMAND ${git} apply --check "${applied}"
                RESULT_VARIABLE changed OUTPUT_QUIET ERROR_QUIET)
            if(changed)
                message(FATAL_ERROR "Cannot take patches/ off engine/, its files were changed since:\n${error}"
                    "`git -C engine status` lists them. Save what is yours, then undo it, new files included.")
            endif()
        endif()
        file(REMOVE "${applied}")
    endif()
    if(NOT action STREQUAL "apply")
        return()
    endif()

    execute_process(COMMAND ${git} apply --whitespace=nowarn "${wanted}"
        RESULT_VARIABLE failed ERROR_VARIABLE error)
    if(failed)
        message(FATAL_ERROR "Other changes in engine/ are in the way of patches/:\n${error}"
            "`git -C engine diff` shows them.")
    endif()
    file(RENAME "${wanted}" "${applied}")
    list(LENGTH series count)
    message(STATUS "Applied ${count} patches to engine/")
endfunction()

if(CMAKE_SCRIPT_MODE_FILE STREQUAL CMAKE_CURRENT_LIST_FILE)
    get_filename_component(root "${CMAKE_CURRENT_LIST_DIR}" DIRECTORY)
    engine_patches("${root}/engine" "${root}/patches" remove)
endif()
