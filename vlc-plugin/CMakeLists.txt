cmake_minimum_required(VERSION 3.16)
project(velflow-vlc LANGUAGES C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS ON)

option(BUILD_PLUGIN "Build the VLC 3.0.x video filter plugin" ON)
option(BUILD_TESTS "Build the standalone color and quality tests" ON)
set(VLC_SDK_DIR "" CACHE PATH "Path to VLC 3.0.x SDK directory (containing include/ and lib/)")
set(VLC_INCLUDE_DIR "" CACHE PATH "Path to VLC plugin headers (containing vlc_plugin.h)")
set(VLC_CORE_LIB "" CACHE FILEPATH "Path to libvlccore library")

# ---------------------------------------------------------------------------
# Shader compiler (glslangValidator)
# ---------------------------------------------------------------------------
find_program(GLSLANG_VALIDATOR
    NAMES glslangValidator glslang
    HINTS "$ENV{VULKAN_SDK}/Bin" "$ENV{VULKAN_SDK}/bin"
)
if(NOT GLSLANG_VALIDATOR)
    message(FATAL_ERROR "glslangValidator not found. Install glslang-tools (Linux), Vulkan SDK / MSYS2 glslang (Windows), or 'brew install glslang' (macOS).")
endif()

file(GLOB SHADER_SOURCES CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/shaders/*.comp")
set(SHADER_OUT_DIR "${CMAKE_BINARY_DIR}/shaders")
file(MAKE_DIRECTORY "${SHADER_OUT_DIR}")

set(GENERATED_SHADERS "")
foreach(SHADER_FILE ${SHADER_SOURCES})
    get_filename_component(SHADER_NAME "${SHADER_FILE}" NAME_WE)
    set(SHADER_HEADER "${SHADER_OUT_DIR}/${SHADER_NAME}.h")
    add_custom_command(
        OUTPUT "${SHADER_HEADER}"
        COMMAND "${GLSLANG_VALIDATOR}" -V --target-env vulkan1.0 --quiet
                --vn "${SHADER_NAME}_spv" -o "${SHADER_HEADER}" "${SHADER_FILE}"
        DEPENDS "${SHADER_FILE}"
        COMMENT "Compiling shader ${SHADER_NAME}.comp"
        VERBATIM
    )
    list(APPEND GENERATED_SHADERS "${SHADER_HEADER}")
endforeach()

add_custom_target(smooth_shaders DEPENDS ${GENERATED_SHADERS})

# ---------------------------------------------------------------------------
# Vulkan headers (runtime-loaded via VK_NO_PROTOTYPES; headers only)
# ---------------------------------------------------------------------------
find_package(Vulkan QUIET)
if(Vulkan_INCLUDE_DIRS)
    set(SMOOTH_VULKAN_INCLUDE "${Vulkan_INCLUDE_DIRS}")
else()
    find_path(SMOOTH_VULKAN_INCLUDE vulkan/vulkan.h
        HINTS "$ENV{VULKAN_SDK}/Include" "$ENV{VULKAN_SDK}/include"
              /usr/include /usr/local/include /opt/homebrew/include
    )
endif()
if(NOT SMOOTH_VULKAN_INCLUDE)
    message(FATAL_ERROR "Vulkan headers (vulkan/vulkan.h) not found. Install libvulkan-dev, vulkan-headers, or the Vulkan SDK.")
endif()

# ---------------------------------------------------------------------------
# Core engine library
# ---------------------------------------------------------------------------
add_library(smooth_core STATIC
    src/core/analysis.c
    src/core/engine.c
    src/core/nvfruc.c
)
add_dependencies(smooth_core smooth_shaders)
target_include_directories(smooth_core PUBLIC
    "${CMAKE_CURRENT_SOURCE_DIR}/src/core"
    "${SHADER_OUT_DIR}"
    "${SMOOTH_VULKAN_INCLUDE}"
)
set_target_properties(smooth_core PROPERTIES POSITION_INDEPENDENT_CODE ON)

if(CMAKE_C_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(smooth_core PRIVATE -Wall -Wextra -Wno-unused-parameter -Wno-sign-compare)
endif()

if(UNIX)
    target_link_libraries(smooth_core PUBLIC m ${CMAKE_DL_LIBS})
endif()

# ---------------------------------------------------------------------------
# VLC plugin target
# ---------------------------------------------------------------------------
if(BUILD_PLUGIN)
    set(VLC_FOUND_MODE "")

    if(VLC_INCLUDE_DIR AND VLC_CORE_LIB)
        set(VLC_PLUGIN_INCLUDE_DIRS "${VLC_INCLUDE_DIR}")
        set(VLC_PLUGIN_LIBRARIES "${VLC_CORE_LIB}")
        set(VLC_FOUND_MODE "manual")
    elseif(VLC_SDK_DIR)
        find_path(_VLC_INC vlc_plugin.h
            PATHS "${VLC_SDK_DIR}/include/vlc/plugins" "${VLC_SDK_DIR}/include"
            NO_DEFAULT_PATH
        )
        find_library(_VLC_LIB
            NAMES vlccore libvlccore
            PATHS "${VLC_SDK_DIR}/lib" "${VLC_SDK_DIR}"
            NO_DEFAULT_PATH
        )
        if(NOT _VLC_INC OR NOT _VLC_LIB)
            message(FATAL_ERROR "Could not find vlc_plugin.h or libvlccore under VLC_SDK_DIR='${VLC_SDK_DIR}'.")
        endif()
        set(VLC_PLUGIN_INCLUDE_DIRS "${_VLC_INC}" "${VLC_SDK_DIR}/include")
        set(VLC_PLUGIN_LIBRARIES "${_VLC_LIB}")
        set(VLC_FOUND_MODE "sdk")
    else()
        find_package(PkgConfig QUIET)
        if(PkgConfig_FOUND)
            pkg_check_modules(VLC_PLUGIN QUIET vlc-plugin)
            if(VLC_PLUGIN_FOUND)
                set(VLC_FOUND_MODE "pkgconfig")
            endif()
        endif()
    endif()

    if(NOT VLC_FOUND_MODE)
        message(FATAL_ERROR
            "VLC plugin SDK not found.\n"
            "  Linux:   install libvlccore-dev and pkg-config\n"
            "  Windows: pass -DVLC_SDK_DIR=C:/path/to/vlc-3.0.x/sdk\n"
            "  macOS:   pass -DVLC_SDK_DIR=/path/to/vlc-sdk (or -DVLC_INCLUDE_DIR=... -DVLC_CORE_LIB=...)\n"
            "Or pass -DBUILD_PLUGIN=OFF to build only the standalone Vulkan tests."
        )
    endif()

    add_library(smooth_plugin MODULE
        src/smooth/smooth.c
        src/smooth/display.c
    )
    target_link_libraries(smooth_plugin PRIVATE smooth_core ${VLC_PLUGIN_LIBRARIES})
    target_include_directories(smooth_plugin PRIVATE ${VLC_PLUGIN_INCLUDE_DIRS})
    target_compile_definitions(smooth_plugin PRIVATE
        MODULE_STRING="velflow"
        __PLUGIN__
    )

    if(VLC_PLUGIN_CFLAGS_OTHER)
        target_compile_options(smooth_plugin PRIVATE ${VLC_PLUGIN_CFLAGS_OTHER})
    endif()
    if(VLC_PLUGIN_LDFLAGS_OTHER)
        target_link_options(smooth_plugin PRIVATE ${VLC_PLUGIN_LDFLAGS_OTHER})
    endif()

    if(CMAKE_C_COMPILER_ID MATCHES "GNU|Clang")
        target_compile_options(smooth_plugin PRIVATE
            -Wall -Wextra -Wno-unused-parameter -Wno-sign-compare -fvisibility=hidden
        )
    endif()

    if(APPLE)
        find_library(COREGRAPHICS_FRAMEWORK CoreGraphics REQUIRED)
        target_link_libraries(smooth_plugin PRIVATE "${COREGRAPHICS_FRAMEWORK}")
    endif()

    # VLC expects lib<name>_plugin.{so,dylib,dll}
    set_target_properties(smooth_plugin PROPERTIES
        PREFIX "lib"
        OUTPUT_NAME "velflow_plugin"
        LIBRARY_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/plugins"
        RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/plugins"
    )
    if(APPLE)
        set_target_properties(smooth_plugin PROPERTIES SUFFIX ".dylib")
    endif()
endif()

# ---------------------------------------------------------------------------
# Standalone tests (no VLC required)
# ---------------------------------------------------------------------------
if(BUILD_TESTS)
    enable_testing()

    add_executable(color tests/color.c)
    target_link_libraries(color PRIVATE smooth_core)
    set_target_properties(color PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}")
    add_test(NAME color COMMAND color)

    add_executable(quality tests/quality.c)
    target_link_libraries(quality PRIVATE smooth_core)
    set_target_properties(quality PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}")
endif()
