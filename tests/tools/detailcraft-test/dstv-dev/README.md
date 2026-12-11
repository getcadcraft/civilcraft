# dev-nc1-runner — a third black-box DSTV reader for the tests

`bin/test-detailcraft-nc1.mjs` checks every NC1 file DetailCraft writes, and the files in `fixtures/nc1/`, against this
reader when it is built. It is D.E.V.'s NC1 reader (`shared/nc1.rs` of
[DraftCraft-DEV/nc1-import-plugin](https://github.com/DraftCraft-DEV/nc1-import-plugin), MIT OR Apache-2.0), written
for SolidCraft's NC1 importer and exporter from the published format description and checked by its authors against
about 14,000 real plate files.

- `build.sh` fetches `shared/nc1.rs` at a pinned commit into `vendor/` (checked by sha256), builds `src/main.rs` around
  it, and puts the runner in `bin/`. Needs git and a Rust toolchain (edition 2024). `vendor/`, `bin/` and `target/` are
  git-ignored: nothing of D.E.V.'s is kept in this repository.
- `src/main.rs` (ours) prints one JSON line per file: header, holes (face, x, y, Ø, the rest with flags), outlines,
  cut-outs, kept blocks, notes.
- Test-only, like the other reference readers (PROVENANCE.md): never part of the app, never linked into it. DetailCraft's
  reader is written from the standard and these rules, not from this code.
- Without the runner the test says so and skips that section.
