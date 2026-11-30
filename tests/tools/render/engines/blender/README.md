<!-- SPDX-License-Identifier: Apache-2.0 -->
# Blender engine scripts — retired (RE.4 decided 2026-10-30)

Blender is GPL, and rule 43 says CadCraft never launches a GPL program through Studio, so there is **no Blender engine and no "Open in
Blender"** (docs/0.8-sessions/KICKOFF.md § Round 4, decision table, RE.4). The page side (`render/engine-blender.js`) was removed, the
render registry refuses any GPL program (`render/engines.js` `GPL_PROGRAMS`), and in Studio the Blender rows of `engines.rs` exist only behind
the cargo feature `blender`, which is off in every build we ship.

These scripts are kept as the record of the RE.4 spike (docs/spikes/RE.4.md). Nothing here is shipped, tested in the suites, or copied into
a build we publish. Do not pass `--with-engines blender` to desktop-shell's `build.mjs` for any build that leaves the owner's machine.
