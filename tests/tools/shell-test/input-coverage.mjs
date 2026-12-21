#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * input-coverage.mjs — which commands each built-in menu style (and so each PRO-cad layout, which draws the app's style) gives no place.
 *   node tools/shell-test/input-coverage.mjs [--build dev|x.y] [--json] [--check]
 * A command a style places nowhere (no menu, ribbon panel, More list or bar) can only be reached by the command line or search (owner 2026-12-20:
 * every command is available on the PRO-cad layouts). --check exits 1 when any style of any app leaves a command unplaced.
 */
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const args = process.argv.slice(2);
const bi = args.indexOf('--build'); const build = bi >= 0 ? args[bi + 1] : 'dev';
const IP = await import(path.join(ROOT, 'public_html/assets/scripts/app-input.js'));
const out = {};
for (const app of fs.readdirSync(path.join(ROOT, 'public_html/assets/apps')).sort()) {
  const file = path.join(ROOT, 'public_html/assets/apps', app, build, `input-${app}.js`);
  if (!fs.existsSync(file)) continue;
  const { COMMANDS, STYLES } = await import(file);
  out[app] = { commands: COMMANDS.length, styles: {} };
  for (const [id, style] of Object.entries(STYLES)) out[app].styles[id] = IP.unplaced(style, COMMANDS);
}
if (args.includes('--json')) console.log(JSON.stringify(out, null, 1));
else for (const [app, o] of Object.entries(out)) {
  console.log(`${app} (${o.commands} commands)`);
  for (const [id, un] of Object.entries(o.styles)) console.log(`  ${id.padEnd(14)} ${un.length ? un.length + ' unplaced: ' + un.slice(0, 8).join(', ') + (un.length > 8 ? ' …' : '') : 'all placed'}`);
}
process.exit(args.includes('--check') && Object.values(out).some((o) => Object.values(o.styles).some((u) => u.length)) ? 1 : 0);
