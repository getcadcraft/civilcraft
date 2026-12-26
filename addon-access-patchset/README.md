# Independent add-on access patch set for CivilCraft 0.16

A self-contained set of patches and modules that brings **all 26 CivilCraft add-ons** to AI assistants
and adds sequential numbering plus **Enable all / Disable all** buttons to `Settings › Add-ons`.

This folder lives inside `civilcraft-003/` (a full, standalone CivilCraft 0.16 checkout with the patch set
already applied). It can also be applied to any other stock CivilCraft 0.16 root with `apply.mjs`:
only `patches/` and `src/` in this folder are installed.

## What it implements

| Requirement | Implementation |
|---|---|
| Tool hub (API 1.6) | `002`/`003`/`004` register `window.ccAddonTools` before `AddonLoader` starts, raise `apiVersion` to `1.6` and enable `api.tools.add / granted` |
| Hyphenated add-on IDs and capabilities crash | `001` fixes the `addon_([a-z0-9]+)_` regex and guards `g[grp].push` in `app/host.js` |
| Bridge for all 26 add-ons | `src/addon-catalog.js` + `src/addon-tools-hub.js`: stable `civil_addon_<id>_<action>` tools, structured JSON results, validation, `preview`, `confirm` |
| Settings numbering | `005` prints `1. … 26.` in `Settings › Add-ons`, exposes `data-addon-index`; `civil_addon_list` returns the same `index` |
| Enable all / Disable all | `006` adds both buttons with dependency order, confirmation, progress and `{ done, failed, skipped, reloadNeeded }` report |
| Service tools | `civil_addon_list`, `describe`, `invoke`, `probe`, `selftest`, `set`, `set_all`, `network_get` (`src/addon-tools-hub.js`) |
| Live external data | `src/network-sources.js`: allowlisted live connectors to OpenStreetMap/Nominatim/Overpass, BAN, IGN RGE ALTI, BD TOPO, PCI, PLU, Open-Meteo; wired to the 9 `needs-network` actions and `civil_addon_network_get` |
| Every UI control reachable | `civil_addon_invoke` accepts `uiPress`, `uiType`, `text`, `command` with a stable key from `ui_list`, so any add-on control/command can be driven even beyond the declarative catalog |
| Test fixtures | `../fixtures/`: `network.inp`, `land-records.csv`, `field-walk.gpx`, `test.py`, `cloud.ply`, `sample.geojson`, `fixture-site.json` |
| Stable UI keys | `001` adds stable `key` values to `ui_list` and resolves them in `ui_press` / `ui_type` |
| Isolated testing | `src/isolated-project.js`: `civil_addon_selftest` uses a snapshot, never the open document |

## Apply to a stock CivilCraft 0.16 root

```sh
node apply.mjs --target /path/to/civilcraft-0.16 --check   # dry-run verification only
node apply.mjs --target /path/to/civilcraft-0.16            # backup + apply
```

`apply.mjs` checks the target version, dry-runs every patch, creates `.civilcraft-003-backup/` once,
copies `src/*.js` into `<target>/app/addon-tools/`, writes `.civilcraft-003-applied.json`, and is idempotent.

## Tests

```sh
pnpm test
```

Node built-in test runner (`node:test`), no external dependencies. Tests cover numbering, stable keys,
dependency ordering, fail-soft bulk toggle, argument validation, destructive confirmation, delegate JSON
results, path allowlist, probe/selftest and isolated project state.

## Scope notes

- Add-ons that need network services (OpenStreetMap, BAN, RGE ALTI, BD TOPO, PCI, PLU, weather) or user
  input (point cloud files, water networks, swept-path geometry) report `needs-network`, `needs-file` or
  `needs-data` instead of inventing results.
- Assistant tools from add-ons remain opt-in (`api.tools.granted()` / Settings › Add-ons) and do not bypass
  package signature verification, licenses or permission gates.
- `examples/hyphen-addon/` is a minimal fixture with a hyphen in its id for the `addon_` regex regression.
