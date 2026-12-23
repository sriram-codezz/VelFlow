# Builds the VLC 3.0.x plugin into build/plugins/.
#
# Needs libvlccore-dev, libvulkan-dev (headers only) and glslang-tools.
#   make          the plugin
#   make check    HDR conversion tests (needs a Vulkan GPU)
#   make quality  the stand-alone quality and speed test

CC      ?= gcc
GLSLANG ?= glslangValidator
CFLAGS  ?= -O3 -g
WARN     = -Wall -Wextra -Wno-unused-parameter -Wno-sign-compare

VLC_CFLAGS ?= $(shell pkg-config --cflags vlc-plugin)
VLC_LIBS   ?= $(shell pkg-config --libs vlc-plugin)

SPV  = $(patsubst shaders/%.comp,build/shaders/%.h,$(wildcard shaders/*.comp))
CORE = $(wildcard src/core/*.c)
HDRS = $(wildcard src/*/*.h) $(SPV)

all: build/plugins/libvelflow_plugin.so
quality: build/quality
check: build/color
	build/color

build/shaders/%.h: shaders/%.comp
	@mkdir -p $(@D)
	$(GLSLANG) -V --target-env vulkan1.0 --quiet --vn $*_spv -o $@ $<

build/plugins/libvelflow_plugin.so: $(wildcard src/smooth/*.c) $(CORE) $(HDRS)
	@mkdir -p $(@D)
	$(CC) -std=gnu11 $(CFLAGS) $(WARN) $(VLC_CFLAGS) -Ibuild/shaders -fPIC -shared \
	    -fvisibility=hidden -DMODULE_STRING='"velflow"' \
	    -o $@ $(filter %.c,$^) $(LDFLAGS) $(VLC_LIBS) -ldl -lm

build/quality build/color: build/%: tests/%.c $(CORE) $(HDRS)
	$(CC) -std=gnu11 $(CFLAGS) $(WARN) -Ibuild/shaders -o $@ $(filter %.c,$^) -ldl -lm

clean:
	rm -rf build

.PHONY: all quality check clean
