#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * start-guard-test.mjs — suggestion #2112 (2026-11-24). Node, no browser.
 *   node tools/bimcraft-test/start-guard-test.mjs
 * 1. No file the BimCraft lab build serves has a name a common content-blocker rule matches (one blocked static import leaves the app dead).
 *    Rules checked 2026-11-24 with @ghostery/adblocker against EasyList, EasyPrivacy and uBlock Origin's filters + privacy lists; only these hit
 *    a CadCraft-style URL (/assets/apps/<app>/<build>/<file>.js?v=…): EasyPrivacy "/stat.js?" and "/beacon.js". Add a rule here when a list grows one.
 * 2. acoustics-ui.js imports the reverberation engine as room-reverb.js, and room-reverb.js is byte-identical to lib/acoustics/stat.js (tools/acoustics/sync.mjs).
 * 3. start-guard.js's failedFromTiming picks the failed files out of Resource Timing entries.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/bimcraft/dev');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };

const RULES = [/\/stat\.js\?/, /\/beacon\.js/];
const imported = new Set();
function walk(d) {
  for (const n of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, n.name);
    if (n.isDirectory()) { if (n.name !== 'node_modules') walk(p); continue; }
    if (!/\.m?js$/.test(n.name)) continue;
    const src = fs.readFileSync(p, 'utf8');
    for (const m of src.matchAll(/(?:import|export)[^'"`;]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
      const spec = m[1] || m[2];
      if (spec.startsWith('.')) imported.add(path.resolve(path.dirname(p), spec));
    }
  }
}
walk(DEV);
const hits = [...imported].filter((f) => f.startsWith(DEV)).map((f) => '/assets/apps/bimcraft/dev/' + path.relative(DEV, f) + '?v=1').filter((u) => RULES.some((r) => r.test(u)));
ok(hits.length === 0, 'no imported file name matches a blocker rule (' + imported.size + ' imports read)', hits.join(', '));

const ui = fs.readFileSync(path.join(DEV, 'acoustics-ui.js'), 'utf8');
ok(/from '\.\/room-reverb\.js'/.test(ui) && !/from '\.\/stat\.js'/.test(ui), 'acoustics-ui.js imports room-reverb.js, not stat.js');
ok(Buffer.compare(fs.readFileSync(path.join(DEV, 'room-reverb.js')), fs.readFileSync(path.join(REPO, 'lib/acoustics/stat.js'))) === 0, 'room-reverb.js = lib/acoustics/stat.js');
ok(/start-guard\.js/.test(fs.readFileSync(path.join(DEV, 'ui.inc'), 'utf8')), 'ui.inc loads start-guard.js');

// failedFromTiming: a browser-ish global for location
globalThis.location = new URL('https://getcadcraft.com/lab/bimcraft');
const { failedFromTiming } = await import(path.join(DEV, 'start-guard.js'));
const B = '/assets/apps/bimcraft/dev/';
const got = failedFromTiming([
  { name: 'https://getcadcraft.com' + B + 'room-reverb.js?v=1', responseStatus: 0 },
  { name: 'https://getcadcraft.com' + B + 'bimcraft.js?v=1', responseStatus: 200 },
  { name: 'https://getcadcraft.com' + B + 'ifc/model.js?v=1', responseStatus: 404 },
  { name: 'https://getcadcraft.com/assets/js/app-shell.js?v=1', responseStatus: 500 },
  { name: 'https://getcadcraft.com' + B + 'bimcraft.css?v=1', responseStatus: 0 },
  { name: 'https://example.com/x.js', responseStatus: 0 },
  { name: 'https://getcadcraft.com' + B + 'old.js', },   // a browser without responseStatus: never guessed
], B);
ok(JSON.stringify(got) === JSON.stringify(['room-reverb.js', 'ifc/model.js', '/assets/js/app-shell.js']), 'failedFromTiming names the failed scripts only', JSON.stringify(got));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
