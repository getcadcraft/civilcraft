<!-- SPDX-License-Identifier: Apache-2.0 -->
# render-mitsuba (example render-engine add-on)

Adds **Mitsuba 3** to the Render dialog of ModelCraft and BimCraft in CadCraft Studio. The worked example of docs/ADDONS-SPEC.md § 16:
`addon.json` (permission `engine.run`), `main.js` (one `api.renderEngines.register` call) and `engine/cc_mitsuba_render.py`, the script
Studio runs with Python after asking you once. You install Mitsuba yourself: `pip install mitsuba`.

Status: **draft, never run in Mitsuba or Studio** (nothing was run outside CadCraft's own tests). Planned home: its own public repo
(decision O3), published only after the owner's go. Needs API 1.4 (the loader's `api.renderEngines`, asked of the add-on API's owner).

Tests (no Mitsuba): `node bin/test-engines.mjs` in the CadCraft site tree runs `engine/test_script.py` against a stand-in `mitsuba`.
