#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync-hosted.mjs — the hosted connector's client for a browser tab (roadmap FX.1351): assets/scripts/hosted-client.js is
 * tools/mcp/hosted-client.mjs (the tested source; never edit the copy) with its three Node-only lines made browser-safe, the same three
 * swaps Studio's pack makes for the hub page (studio/pack/suite.mjs). host.js loads it on first use in a plain browser tab.
 *
 *   node tools/mcp/sync-hosted.mjs            write the copy, then: node tools/shell/sync.mjs --module hosted-client.js (the app copies)
 *   node tools/mcp/sync-hosted.mjs --check    exit 1 when the copy differs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = path.join(ROOT, 'tools/mcp/hosted-client.mjs');
const DST = path.join(ROOT, 'public_html/assets/scripts/hosted-client.js');
const SWAPS = [["import os from 'node:os';", "const os = { homedir: () => '' };"],
  ["Buffer.from(v, 'utf8').toString('base64')", "btoa(String.fromCharCode(...new TextEncoder().encode(v)))"],
  ["Buffer.byteLength(JSON.stringify(a))", "new TextEncoder().encode(JSON.stringify(a)).length"]];

let text = fs.readFileSync(SRC, 'utf8');
for (const [a, b] of SWAPS) { if (!text.includes(a)) { console.error('hosted-client.mjs changed: ' + a); process.exit(2); } text = text.replace(a, b); }
const have = fs.existsSync(DST) ? fs.readFileSync(DST, 'utf8') : null;
if (have === text) { console.log('hosted-client.js: up to date'); process.exit(0); }
if (process.argv.includes('--check')) { console.log('hosted-client.js differs from tools/mcp/hosted-client.mjs: run node tools/mcp/sync-hosted.mjs'); process.exit(1); }
fs.writeFileSync(DST, text);
try { const st = fs.statSync(path.dirname(DST)); fs.chownSync(DST, st.uid, st.gid); } catch { /* not root */ }
console.log('hosted-client.js written; now node tools/shell/sync.mjs --module hosted-client.js');
