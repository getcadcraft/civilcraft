#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** CVT.3 (2026-12-10): the lab CadCraft opens R10 / R12 DWG files (cc-dwg read-r12.js) through the app's own open path and shows them.
 *  Files: testfiles/r12-public (US Forest Service drawings, public domain). Never a private drawing.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-r12-1210.mjs   (as root) */
import fs from 'node:fs';
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1206-harness.mjs';
const DIR = '/var/www/CADCRAFT/testfiles/r12-public';
// model space of each file as the ODA File Converter's DXF has it: [count, how many fewer the app may show]. The app converts SOLID to
// hatch, LWPOLYLINE to poly, and drops what has no shape (a one-vertex polyline, an empty text), as it does for any DWG.
const WANT = {
  'usfs-vrh1-retaining-wall.dwg': { line: [76, 0], arc: [37, 0], circle: [6, 0], insert: [309, 0], text: [70, 1], poly: [206, 1], hatch: [22, 0] },
  'usfs-rplo3-play-structure-climbing-bars.dwg': { line: [471, 0], circle: [44, 0], arc: [3, 0], insert: [2, 0], text: [19, 0], poly: [65, 7], hatch: [39, 0] },
  'usfs-ib3-entrance-sign-structure.dwg': { line: [351, 0], circle: [25, 0], poly: [29, 0], text: [119, 1], dim: [18, 1], hatch: [39, 0], point: [6, 0] },
  'usfs-ldwa2003-native-rock-drive-construction-wall.dwg': { line: [1065, 0], insert: [5, 0], text: [19, 1], dim: [2, 1], hatch: [4, 0], poly: [1, 1] },
  'usfs-as020002-residence.dwg': { line: [1299, 0], arc: [88, 0], circle: [71, 0], insert: [57, 0], text: [483, 0], poly: [97, 0], hatch: [49, 0] },
};
const H = await start('r12cad', 'cad-r12');
const t0 = Date.now();
try {
  for (const [name, want] of Object.entries(WANT)) {
    const T = await H.open({});
    await T.page.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer: fs.readFileSync(path.join(DIR, name)) });
    await T.page.waitForTimeout(2500);
    const got = await T.cc(() => { const c = {}; for (const e of window.cadcraft.doc.all()) c[e.type] = (c[e.type] || 0) + 1; return { c, layers: window.cadcraft.doc.layers ? Object.keys(window.cadcraft.doc.layers).length : -1, status: document.body.innerText.match(/could not|cannot|not supported|unreadable/i)?.[0] || '' }; });
    console.log(name, JSON.stringify(got.c));
    for (const [t, [n, slack]] of Object.entries(want)) ok(got.c[t] <= n && got.c[t] >= n - slack, `${name}: ${n}${slack ? ' (up to ' + slack + ' fewer)' : ''} ${t} in the drawing`, 'got ' + got.c[t]);
    ok(!got.status, name + ': no refusal message on the page', got.status);
    await T.typeCmd('ZOOM'); await T.page.waitForTimeout(150); await T.typeCmd('E'); await T.page.waitForTimeout(1200);
    await T.shot(name.replace(/\.dwg$/, ''));
    await T.ctx.close();
  }
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
