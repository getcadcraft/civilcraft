#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Builds dev-nc1-runner, a test-only black-box DSTV reader (see src/main.rs). Fetches shared/nc1.rs from D.E.V.'s public
# NC1 importer (MIT OR Apache-2.0) at a pinned commit into vendor/ (git-ignored), then builds bin/dev-nc1-runner.
# Needs git and a Rust toolchain (cargo). Nothing here is part of the app.
set -euo pipefail
cd "$(dirname "$0")"
REPO=https://github.com/DraftCraft-DEV/nc1-import-plugin
COMMIT=7a8c7a71b20b231e890a409e2d44718503612b04
SHA256=c69fac9b1644c8dbd33693770606e6746817ed6c580f0af074896bbce2664860
mkdir -p vendor bin
if [ ! -f vendor/nc1.rs ] || ! echo "$SHA256  vendor/nc1.rs" | sha256sum -c --quiet - 2>/dev/null; then
  tmp=$(mktemp -d)
  git -C "$tmp" init -q && git -C "$tmp" remote add origin "$REPO"
  git -C "$tmp" fetch -q --depth 1 origin "$COMMIT" && git -C "$tmp" checkout -q FETCH_HEAD
  cp "$tmp/shared/nc1.rs" vendor/nc1.rs
  rm -rf "$tmp"
  echo "$SHA256  vendor/nc1.rs" | sha256sum -c --quiet -
fi
cargo build -q --release --offline 2>/dev/null || cargo build -q --release
cp target/release/dev-nc1-runner bin/dev-nc1-runner
echo "built $(pwd)/bin/dev-nc1-runner"
