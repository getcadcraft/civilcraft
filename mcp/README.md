# ТЗ-007 — Plugin access through MCP

This adds a read-only plugin registry, script inspection, parameter validation, script execution
(preview/run), reports and verification to CivilCraft, and publishes them as MCP tools, resources
and a workflow prompt. All 269 existing CivilCraft MCP tools keep their signatures.

## Layout

| Path | Role |
| --- | --- |
| `app/plugin-mcp/registry.js` | Plugin discovery (`plugin.json` → embedded `SCRIPT_CATALOG` → file extensions), sha256, `denyRead`, symlink/traversal guards, 2 MB limit |
| `app/plugin-mcp/files.js` | `plugin_file_read`, `plugin_file_search`, `plugin_file_info` (UTF-8, CRLF preserved, numbered lines) |
| `app/plugin-mcp/params.js` | `plugin_script_schema`, `plugin_script_validate`, `plugin_script_presets` (types, enums, units, CRS) |
| `app/plugin-mcp/runner.js` | `plugin_script_run` (preview/run, one undo step, timeout, `runId`, report tagging, audit) |
| `app/plugin-mcp/reports.js` | `plugin_reports_list`, `plugin_report_read`, `plugin_report_summary`, `plugin_report_diff` |
| `app/plugin-mcp/verify.js` | `plugin_script_check`, `plugin_self_test`, `plugin_check_history` (fixtures, tolerances) |
| `app/plugin-mcp/mcp-extras.js` | plugin resources (scheme `plugin:`) and the `plugin_workflow` prompt |
| `app/plugin-mcp/host-bridge.js` | Desktop bridge filesystem adapter, ABI 1 plugin executor, one-step project undo |
| `app/civilcraft.js` | `mountPluginMcp(fileHost.control, …)` registers all 18 tools on `host.control` |
| `mcp/plugin-server.mjs` | Standalone headless stdio MCP server (tools + resources + prompt, `--connect` Disabled mode) |

## Tools (18)

`plugins_list`, `plugin_describe`, `plugin_scripts_list`, `plugin_directory_tree`,
`plugin_file_read`, `plugin_file_search`, `plugin_file_info`,
`plugin_script_schema`, `plugin_script_validate`, `plugin_script_presets`, `plugin_script_run`,
`plugin_reports_list`, `plugin_report_read`, `plugin_report_summary`, `plugin_report_diff`,
`plugin_script_check`, `plugin_self_test`, `plugin_check_history`.

Host-side registration goes through `host.control.tool()`, so the already configured
`civilcraft` / `civilcraft-window` MCP servers publish these tools automatically —
no OpenCode config change is required for the tools themselves.

For headless reading, checks and plugin resources + `plugin_workflow`, run:

```sh
node mcp/plugin-server.mjs --root ~/Documents/ArtCraft/Agents --allow read,edit,save,export
```

With `--connect`, while CadCraft Studio is unavailable, the server reports `Disabled`
(rather than a spawn/connection `Error`), matching `window-mcp-gate.ts`.

## Resources and prompt

- `plugin:<plugin>/manifest`
- `plugin:<plugin>/scripts`
- `plugin:<plugin>/reports`
- prompt `plugin_workflow` (schema → validate → preview → run → reports → check)

(`plugin:` stands for the two-slash URI scheme at runtime; see `PLUGIN_SCHEME` in `mcp-extras.js`.)

## Security

- Plugin source roots are **read-only**: no tool writes into a plugin directory.
- `denyRead` (manifest + defaults) blocks `update-key.pem`, `*.pem`, `*.key`, `.env`,
  `billing-secrets.*`, billing/token files, `backups/*`, `.git/*` and `node_modules/*`.
- `..`, absolute paths outside the registered root and symlinks are refused; files over 2 MB
  and binary files return metadata with an explicit refusal.
- `plugin_script_run(mode="preview")` changes nothing and returns a plan.
- `mode="run"` creates one undo step `Assistant: run <plugin>.<script>`; when the session has
  no `edit` permission, `confirmEdit=true` is required. `timeoutSec` aborts hanging scripts.
- `runId` is passed to the executor and kept in report metadata (an HTML comment in the report;
  an executor may also emit a `.run.json` sidecar), and every
  read, run and check is recorded in the audit journal with `hostVersion`, `pluginVersion`
  and the script's `sha256`.

## Tests

```sh
pnpm test -- --offline --only test-civilcraft-plugin-mcp.mjs
```
