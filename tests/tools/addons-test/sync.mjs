#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync.mjs — copy the canonical add-on trust module into every app build (0.4 part 2, A.8; session addons).
 *
 *   node tools/addons-test/sync.mjs           copy public_html/assets/scripts/addons-trust.js → <app>/dev/addons/trust.js
 *   node tools/addons-test/sync.mjs --check   exit 1 when a copy differs or is missing
 *
 * Also (AC.23): public_html/assets/scripts/addons-tool-hub.js → <app>/dev/addons/tool-hub.js for the apps that offer assistant tools from
 * add-ons (BimCraft, CadCraft, PartCraft, ModelCraft): one implementation of the grants, the tool registry and api.tools.
 * And (MW.599) addons-tool-ui.js → <app>/dev/addons/tools-ui.js, the grant list in Settings, for PartCraft and ModelCraft.
 *
 * Only builds that carry the loader (dev/addons.js) get a copy. Never edit a copy: change the canonical file and run this.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = path.join(ROOT, 'public_html/assets/scripts/addons-trust.js');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const check = process.argv.includes('--check');
const want = fs.readFileSync(SRC);
let bad = 0, wrote = 0;
for (const app of fs.readdirSync(APPS).sort()) {
  const dev = path.join(APPS, app, 'dev');
  if (!fs.existsSync(path.join(dev, 'addons.js'))) continue;
  const dst = path.join(dev, 'addons', 'trust.js');
  const have = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
  if (have && have.equals(want)) continue;
  // SuperCad Studio (0.12 DOME.7) re-exports ModelCraft's copy instead of keeping a second one: that shim is in step by design, never overwrite it.
  if (have && /^export \* from '\/assets\/apps\/[a-z]+\/dev\/addons\/trust\.js';$/m.test(have.toString('utf8'))) continue;
  if (check) { console.log('differs: ' + path.relative(ROOT, dst)); bad++; continue; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, want);
  console.log('copied: ' + path.relative(ROOT, dst));
  wrote++;
}
const HUB_SRC = path.join(ROOT, 'public_html/assets/scripts/addons-tool-hub.js');
const HUB_APPS = ['bimcraft', 'cadcraft', 'partcraft', 'modelcraft'];
const wantHub = fs.readFileSync(HUB_SRC);
for (const app of HUB_APPS) {
  const dst = path.join(APPS, app, 'dev', 'addons', 'tool-hub.js');
  const have = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
  if (have && have.equals(wantHub)) continue;
  if (check) { console.log('differs: ' + path.relative(ROOT, dst)); bad++; continue; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, wantHub);
  console.log('copied: ' + path.relative(ROOT, dst));
  wrote++;
}
// MW.599: the grant list of Settings › Add-ons, for the apps that use this one (BimCraft and CadCraft draw their own)
const UI_SRC = path.join(ROOT, 'public_html/assets/scripts/addons-tool-ui.js');
const UI_APPS = ['partcraft', 'modelcraft'];
const wantUi = fs.readFileSync(UI_SRC);
for (const app of UI_APPS) {
  const dst = path.join(APPS, app, 'dev', 'addons', 'tools-ui.js');
  const have = fs.existsSync(dst) ? fs.readFileSync(dst) : null;
  if (have && have.equals(wantUi)) continue;
  if (check) { console.log('differs: ' + path.relative(ROOT, dst)); bad++; continue; }
  fs.writeFileSync(dst, wantUi);
  console.log('copied: ' + path.relative(ROOT, dst));
  wrote++;
}
if (check) { console.log(bad ? bad + ' copies differ' : 'every copy matches'); process.exit(bad ? 1 : 0); }
console.log(wrote ? wrote + ' copied' : 'every copy already matches');
