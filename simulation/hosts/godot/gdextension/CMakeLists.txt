cmake_minimum_required(VERSION 3.22)
project(craftera_quickjs VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

# ------------------------------------------------------------------------------
# Build configuration options (override via -D... or local vendor paths)
# ------------------------------------------------------------------------------
set(CRAFTERA_QUICKJS_DIR "" CACHE PATH "Optional local path to quickjs-ng checkout (skips FetchContent)")
set(CRAFTERA_QUICKJS_TAG "v0.18.0" CACHE STRING "quickjs-ng git tag when fetched via FetchContent")

set(CRAFTERA_GODOT_CPP_DIR "" CACHE PATH "Optional local path to godot-cpp checkout (skips FetchContent)")
set(CRAFTERA_GODOT_CPP_TAG "godot-4.5-stable" CACHE STRING "godot-cpp git tag/branch when fetched via FetchContent")

set(GODOTCPP_TARGET "template_debug" CACHE STRING "godot-cpp build target (template_debug|template_release|editor)")
set_property(CACHE GODOTCPP_TARGET PROPERTY STRINGS "template_debug" "template_release" "editor")

option(CRAFTERA_BUILD_STATIC "Build static library (required for iOS .xcframework / static console linking)" OFF)

include(FetchContent)

# ------------------------------------------------------------------------------
# 1. godot-cpp (Godot 4.x GDExtension bindings)
#    Configured FIRST so godot-cpp's CMAKE_MSVC_RUNTIME_LIBRARY (/MT by default
#    on Windows) is in effect before quickjs-ng creates its static `qjs` target.
# ------------------------------------------------------------------------------
if(CRAFTERA_GODOT_CPP_DIR)
    add_subdirectory("${CRAFTERA_GODOT_CPP_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/godot-cpp" EXCLUDE_FROM_ALL)
else()
    FetchContent_Declare(
        godot_cpp
        GIT_REPOSITORY https://github.com/godotengine/godot-cpp.git
        GIT_TAG "${CRAFTERA_GODOT_CPP_TAG}"
        GIT_SHALLOW TRUE
    )
    FetchContent_MakeAvailable(godot_cpp)
endif()

# ------------------------------------------------------------------------------
# 2. QuickJS-NG (C99, zero JIT, zero libc/os/filesystem sandbox)
# ------------------------------------------------------------------------------
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(QJS_BUILD_LIBC OFF CACHE BOOL "" FORCE)
set(QJS_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(QJS_ENABLE_INSTALL OFF CACHE BOOL "" FORCE)
set(QJS_BUILD_WERROR OFF CACHE BOOL "" FORCE)

if(CRAFTERA_QUICKJS_DIR)
    add_subdirectory("${CRAFTERA_QUICKJS_DIR}" "${CMAKE_CURRENT_BINARY_DIR}/quickjs-ng" EXCLUDE_FROM_ALL)
else()
    FetchContent_Declare(
        quickjs_ng
        GIT_REPOSITORY https://github.com/quickjs-ng/quickjs.git
        GIT_TAG "${CRAFTERA_QUICKJS_TAG}"
        GIT_SHALLOW TRUE
    )
    FetchContent_MakeAvailable(quickjs_ng)
endif()

# ------------------------------------------------------------------------------
# 3. craftera_quickjs GDExtension target
# ------------------------------------------------------------------------------
set(CRAFTERA_QUICKJS_SOURCES
    src/craftera_js_runtime.hpp
    src/craftera_js_runtime.cpp
    src/register_types.cpp
)

if(CRAFTERA_BUILD_STATIC)
    add_library(craftera_quickjs STATIC ${CRAFTERA_QUICKJS_SOURCES})
else()
    add_library(craftera_quickjs SHARED ${CRAFTERA_QUICKJS_SOURCES})
endif()

target_include_directories(craftera_quickjs PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/src"
)

target_link_libraries(craftera_quickjs PRIVATE
    godot::cpp
    qjs
)

# Normalize binary name to match craftera_quickjs.gdextension across targets
get_target_property(GODOTCPP_SUFFIX_PROP godot::cpp GODOTCPP_SUFFIX)
if(GODOTCPP_SUFFIX_PROP)
    set(CRAFTERA_LIB_SUFFIX "${GODOTCPP_SUFFIX_PROP}")
else()
    set(CRAFTERA_LIB_SUFFIX ".${GODOTCPP_TARGET}")
endif()

set_target_properties(craftera_quickjs PROPERTIES
    OUTPUT_NAME "craftera_quickjs${CRAFTERA_LIB_SUFFIX}"
    CXX_VISIBILITY_PRESET hidden
    VISIBILITY_INLINES_HIDDEN ON
)

if(WIN32)
    set_target_properties(craftera_quickjs PROPERTIES PREFIX "")
endif()

if(MSVC)
    target_compile_options(craftera_quickjs PRIVATE /W4 /wd4100 /utf-8)
else()
    target_compile_options(craftera_quickjs PRIVATE -Wall -Wextra -Wno-unused-parameter)
endif()
