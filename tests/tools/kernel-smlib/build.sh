#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# build.sh — NVIDIA SMLib (the kernel `source/SMLib` and its C API `source/SM_API` from usd-brep, Apache-2.0) and our binding
# (tools/kernel-smlib/bind/*.cpp) to one WebAssembly module, from source. KRN.1 phase 4 (docs/0.12-KERNEL-SPEC.md).
#
#   tools/kernel-smlib/build.sh objects            compile the kernel + API to <build>/obj/*.o and <build>/libsmlib.a
#   tools/kernel-smlib/build.sh link               compile bind/*.cpp, link <build>/smlib.mjs + smlib.wasm
#   tools/kernel-smlib/build.sh probe <file.cpp>   link one stand-alone C++ program (main) against the kernel → <build>/probe/<name>.mjs
#   tools/kernel-smlib/build.sh vendor             copy the linked module into public_html/assets/vendor/smlib/<version>/ with
#                                                  LICENSE, THIRD_PARTY_NOTICES.txt (the Emscripten runtime linked in) and
#                                                  SOURCE.txt, and point `current` at it
#   tools/kernel-smlib/build.sh all                objects, link, vendor
#
# Environment (defaults in brackets):
#   SMLIB_SRC   the usd-brep checkout                         [/var/www/CADCRAFT/work/usd-brep]
#   SMLIB_BUILD the build tree (outside the repo)             [/var/www/CADCRAFT/work/kernel-smlib-build]
#   SMLIB_TAG   the upstream tag the checkout must be at      [v1.0.2]
#   SMLIB_COMMIT its commit; the build refuses another        [9701dd0cf4b8f4fe379290b3032e9407deb220df]
#   JOBS        parallel compiles, 3 at most (server rule)    [3]
#   EMXX        em++                                          [/opt/cadcraft-cpp/emsdk/upstream/emscripten/em++]
#
# Every compile runs on the capped slice (systemd-run --scope --slice=forkrust.slice nice -n 19 ionice -c3), never more than 3
# jobs, and one build at a time (flock on <build>/.lock). Emscripten's cache is used read-only (EM_FROZEN_CACHE=1).
# Flags follow usd-brep's release build: C++17, NDEBUG NOMINMAX, no debug / graphics code, -ffp-contract=off (their note: one
# rounding on every platform); SM_USE_TBB stays undefined, as in their shipped build (single-threaded). No upstream source is edited.
# Only Apache-2.0 files are compiled: every file is checked for its SPDX line first, and a file without it stops the build.
set -euo pipefail
HERE=$(dirname "$(realpath "$0")")
REPO=$(realpath "$HERE/../..")
SRC=$(realpath "${SMLIB_SRC:-/var/www/CADCRAFT/work/usd-brep}")
OUT=$(realpath -m "${SMLIB_BUILD:-/var/www/CADCRAFT/work/kernel-smlib-build}")
TAG=${SMLIB_TAG:-v1.0.2}
COMMIT=${SMLIB_COMMIT:-9701dd0cf4b8f4fe379290b3032e9407deb220df}
JOBS=${JOBS:-3}; [ "$JOBS" -gt 3 ] && JOBS=3
EMXX=${EMXX:-/opt/cadcraft-cpp/emsdk/upstream/emscripten/em++}
EMAR=$(dirname "$EMXX")/emar
VERSION=${TAG#v}
VENDOR="$REPO/public_html/assets/vendor/smlib"
CAP=(systemd-run --scope --quiet --slice=forkrust.slice nice -n 19 ionice -c3)
export EM_FROZEN_CACHE=1
mkdir -p "$OUT/obj" "$OUT/bind" "$OUT/probe"
exec 9>"$OUT/.lock"; flock -n 9 || { echo "another kernel-smlib build is running ($OUT/.lock)" >&2; exit 3; }

CFLAGS=(-O2 -std=c++17 -DNDEBUG -DNOMINMAX -DSM_NO_DEBUG_CODE -DSM_NO_GFX_OUTPUT_CODE -ffp-contract=off -fwasm-exceptions
  -Wno-everything -I"$SRC/source/SMLib/inc" -I"$SRC/source/SM_API/inc")
LFLAGS=(-O2 -fwasm-exceptions -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB -sSTACK_SIZE=8MB)
MODFLAGS=(-lembind -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createSmlib -sENVIRONMENT=web,worker,node -sFILESYSTEM=0
  -sEXIT_RUNTIME=0 -sDYNAMIC_EXECUTION=0 -sMALLOC=dlmalloc)

check_source() {
  local head; head=$(git -C "$SRC" rev-parse HEAD)
  [ "$head" = "$COMMIT" ] || { echo "checkout is at $head, the pin is $COMMIT ($TAG)" >&2; exit 2; }
  [ -z "$(git -C "$SRC" status --porcelain -- source/SMLib source/SM_API)" ] || { echo "the kernel source has local edits" >&2; exit 2; }
  local bad; bad=$(grep -L 'SPDX-License-Identifier: Apache-2.0' -r "$SRC/source/SMLib" "$SRC/source/SM_API" || true)
  [ -z "$bad" ] || { echo "files without an Apache-2.0 SPDX line, not compiled:" >&2; echo "$bad" >&2; exit 2; }
}

sources() { ls "$SRC"/source/SMLib/src/*.cpp "$SRC"/source/SM_API/src/*.cpp | grep -v '/StdAfx.cpp$'; }

# a file that leans on the Windows precompiled header for a declaration (SmApiImportExport.cpp) gets one retry with StdAfx.h
# forced in; their source is not edited
compile() { local f=$1 o; o="$OUT/obj/$(basename "$(dirname "$(dirname "$f")")")_$(basename "${f%.cpp}").o"
  [ -s "$o" ] && [ "$o" -nt "$f" ] && return 0; mapfile -t F < "$OUT/cflags.txt"
  "$EMXX" "${F[@]}" -c "$f" -o "$o" 2>/dev/null && return 0
  "$EMXX" "${F[@]}" -include "$(dirname "$(dirname "$f")")/inc/StdAfx.h" -c "$f" -o "$o" 2>>"$OUT/build.log" && { echo "needed StdAfx.h: ${f#$SRC/}" >>"$OUT/build.log"; return 0; }
  echo "FAILED ${f#$SRC/}" >>"$OUT/build.log"; return 1; }
export -f compile; export EMXX OUT SRC

do_objects() {
  check_source
  printf '%s\n' "${CFLAGS[@]}" > "$OUT/cflags.txt"
  sources | sed "s#^$SRC/##" > "$OUT/files.txt"
  : > "$OUT/build.log"
  local start; start=$(date +%s)
  sources | "${CAP[@]}" xargs -P "$JOBS" -I{} bash -c 'compile "$@"' _ {}
  rm -f "$OUT/libsmlib.a"
  "${CAP[@]}" "$EMAR" rcs "$OUT/libsmlib.a" "$OUT"/obj/*.o
  echo "objects: $(wc -l < "$OUT/files.txt") files in $(( $(date +%s) - start )) s at $JOBS jobs" | tee -a "$OUT/build.log"
}

do_link() {
  [ -s "$OUT/libsmlib.a" ] || { echo "run 'build.sh objects' first" >&2; exit 2; }
  local start; start=$(date +%s) objs=()
  for f in "$HERE"/bind/*.cpp; do
    local o="$OUT/bind/$(basename "${f%.cpp}").o"; objs+=("$o")
    if [ ! -s "$o" ] || [ "$f" -nt "$o" ] || [ -n "$(find "$HERE/bind" -name '*.h' -newer "$o" | head -1)" ]; then
      "${CAP[@]}" "$EMXX" "${CFLAGS[@]}" -I"$HERE/bind" -c "$f" -o "$o"
    fi
  done
  "${CAP[@]}" "$EMXX" "${LFLAGS[@]}" "${MODFLAGS[@]}" "${objs[@]}" "$OUT/libsmlib.a" -o "$OUT/smlib.mjs"
  printf '%s\n' "${LFLAGS[@]}" "${MODFLAGS[@]}" > "$OUT/lflags.txt"
  echo "link: $(( $(date +%s) - start )) s; smlib.wasm $(stat -c %s "$OUT/smlib.wasm") bytes, gzip -9 $(gzip -9 -c "$OUT/smlib.wasm" | wc -c) bytes; smlib.mjs $(stat -c %s "$OUT/smlib.mjs") bytes" | tee -a "$OUT/build.log"
}

do_probe() {
  local f; f=$(realpath "$1"); local n; n=$(basename "${f%.cpp}")
  "${CAP[@]}" "$EMXX" "${CFLAGS[@]}" "${LFLAGS[@]}" "$f" "$OUT/libsmlib.a" -o "$OUT/probe/$n.mjs" -sENVIRONMENT=node -sEXIT_RUNTIME=1
  echo "$OUT/probe/$n.mjs"
}

do_vendor() {
  [ -s "$OUT/smlib.wasm" ] || { echo "run 'build.sh link' first" >&2; exit 2; }
  check_source
  local d="$VENDOR/$VERSION"; mkdir -p "$d"
  cp "$OUT/smlib.mjs" "$OUT/smlib.wasm" "$d/"
  git -C "$SRC" show "$COMMIT:LICENSE" > "$d/LICENSE"
  {
    echo "NVIDIA SMLib (the kernel and its C API from USD BRep), built to WebAssembly by CadCraft"
    echo
    echo "Upstream:  https://github.com/NVIDIA-Omniverse/usd-brep"
    echo "Tag:       $TAG"
    echo "Commit:    $COMMIT"
    echo "License:   Apache-2.0 (LICENSE beside this file; SPDX line checked on every file compiled)"
    echo "Used:      source/SMLib, source/SM_API only. Not used: the USD layer, the OpenCASCADE converters, the Python packages,"
    echo "           oneTBB (SM_USE_TBB undefined: single-threaded). No upstream file was edited."
    echo "Binding:   tools/kernel-smlib/bind/*.cpp in the CadCraft site repository (ours, Apache-2.0)"
    echo "Built:     $(date -u +%Y-%m-%d) with $("$EMXX" --version | head -1)"
    echo "Script:    tools/kernel-smlib/build.sh all"
    echo
    echo "Compile flags:"; sed 's#^-I.*/source/#-I<checkout>/source/#; s/^/  /' "$OUT/cflags.txt"
    echo "Link flags:"; sed 's/^/  /' "$OUT/lflags.txt"
    echo "One file is compiled with -include source/SM_API/inc/StdAfx.h (it leans on the Windows precompiled header):"
    grep '^needed StdAfx.h' "$OUT/build.log" | sed 's/^needed StdAfx.h: /  /' || true
    echo
    echo "Sizes:     smlib.wasm $(stat -c %s "$d/smlib.wasm") bytes ($(gzip -9 -c "$d/smlib.wasm" | wc -c) gzip -9), smlib.mjs $(stat -c %s "$d/smlib.mjs") bytes"
    echo "SHA-256:   $(sha256sum "$d/smlib.wasm" | cut -d' ' -f1)  smlib.wasm"
    echo "           $(sha256sum "$d/smlib.mjs" | cut -d' ' -f1)  smlib.mjs"
    echo
    echo "Files compiled ($(wc -l < "$OUT/files.txt")):"; sed 's/^/  /' "$OUT/files.txt"
    echo "  tools/kernel-smlib/bind/*.cpp:"; (cd "$HERE" && ls bind/*.cpp bind/*.h 2>/dev/null | sed 's/^/    /')
  } > "$d/SOURCE.txt"
  # what the Emscripten SDK links into the module besides SMLib: its runtime and embind (MIT / NCSA), musl libc (MIT), libc++,
  # libc++abi, compiler-rt and libunwind (Apache-2.0 with the LLVM exception), dlmalloc (public domain). None is GPL or LGPL.
  local em; em=$(dirname "$EMXX")
  {
    echo "smlib.wasm and smlib.mjs also hold parts of the Emscripten SDK's runtime, linked in when the module is built:"
    echo "  Emscripten runtime and embind      MIT or University of Illinois/NCSA (text below)"
    echo "  musl libc                          MIT (COPYRIGHT below)"
    echo "  libc++, libc++abi, compiler-rt,    Apache-2.0 WITH LLVM-exception (LLVM's LICENSE.TXT below; the same text for all four)"
    echo "  libunwind"
    echo "  dlmalloc                           public domain (Doug Lea; CC0)"
    echo "SMLib itself: Apache-2.0, see LICENSE. Built with $("$EMXX" --version | head -1)."
    for f in "$em/LICENSE" "$em/system/lib/libc/musl/COPYRIGHT" "$em/system/lib/libcxx/LICENSE.TXT"; do
      echo; echo "==================== ${f#$em/} ===================="; echo; cat "$f"
    done
  } > "$d/THIRD_PARTY_NOTICES.txt"
  ln -sfn "$VERSION" "$VENDOR/current"
  echo "vendor: $d (current -> $VERSION)"
}

case "${1:-all}" in
  objects) do_objects ;;
  link) do_link ;;
  probe) do_probe "$2" ;;
  vendor) do_vendor ;;
  all) do_objects; do_link; do_vendor ;;
  *) echo "usage: build.sh objects | link | probe <file.cpp> | vendor | all" >&2; exit 1 ;;
esac
