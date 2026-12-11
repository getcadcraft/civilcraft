#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware-hinge.mjs — 0.14 MW.460 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel). Beside browser-hardware.mjs.
 * Printed hardware > Hinge: Click-on (two pieces, the clips' mouth narrower than the pin by the snap value, measured in the mesh); Living (strip 0.4, fold 180, V relief:
 * strain and the print direction, an allowed strain typed under the figure turns it red); the print check on a printed-in-place hinge with clearance 0.1 (a gap line,
 * a click on it lights the place) and 0.3 (empty, said so); Save and open again keeps the modes and sizes.
 *   PC_EXACT=0 node tools/partcraft-test/browser-hardware-hinge.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw460/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const pieces = () => page.evaluate(() => {
  const m = window.partcraft.regen.mesh; if (!m) return [];
  const I = m.indices, Pp = m.positions, par = Array.from({ length: Pp.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const g = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]); if (!g.has(r)) g.set(r, { vol: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
    const c = g.get(r), a = [...Pp.slice(I[i] * 3, I[i] * 3 + 3)], b = [...Pp.slice(I[i + 1] * 3, I[i + 1] * 3 + 3)], d = [...Pp.slice(I[i + 2] * 3, I[i + 2] * 3 + 3)];
    c.vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    for (const p of [a, b, d]) for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); }
  }
  return [...g.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[0] - y.lo[0]);
});
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));

const field = (id, k) => page.locator(`input[data-param-key="${id}.${k}"]`).first();
const setField = async (id, k, v) => { const i = field(id, k); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const panelText = () => page.textContent('[data-props]');
const notes = () => page.$$eval('[data-props] .pc-note', (n) => n.map((x) => x.textContent.trim()).slice(0, 4).join(' | '));
const hasField = async (id, k) => (await field(id, k).count()) > 0;

const mouth = () => page.evaluate(() => {   // widths between two vertex rows across the pin's axis, above the ring's middle
  const m = window.partcraft.regen.mesh, Pp = m.positions, rows = new Map();
  for (let i = 0; i < Pp.length; i += 3) if (Pp[i + 1] > 3.6) { const k = Pp[i].toFixed(3) + '|' + Pp[i + 1].toFixed(3); if (!rows.has(k)) rows.set(k, new Set()); rows.get(k).add(+Pp[i + 2].toFixed(4)); }
  const out = new Set();
  for (const [, s] of rows) { const v = [...s].sort((a, b) => a - b); for (let i = 0; i + 1 < v.length; i++) out.add(+(v[i + 1] - v[i]).toFixed(4)); }
  return [...out];
});
const overlay = () => pc(() => window.partcraft.view.overlays.has('hinge-check'));
const strip = (s) => (s || '').replace(/\s+/g, ' ');

try {
  console.log('\n== MW.460 click-on and living hinge, the print check');
  await newPart(); await settle();
  await cmd('hardware-hinge');
  const Hh = await idAt(0); let f = await feat(Hh);
  ok(f.kind === 'hinge' && f.mode === 'inplace' && f.snap === 15 && (await bad()).length === 0, 'Hinge added in the old default mode');
  const opts = await page.$$eval('[data-props] select option[value="clickon"], [data-props] select option[value="living"]', (o) => o.map((x) => x.textContent.trim()));
  ok(opts.length === 2, 'the mode list has the two new choices: ' + opts.join(' | '));

  // 1. click-on
  await selectBy('clickon', 'clickon');
  f = await feat(Hh); let pcs = await pieces();
  ok(f.mode === 'clickon' && (await bad()).length === 0 && pcs.length === 2, `Click-on: ${pcs.length} pieces, no error`);
  ok((await hasField(Hh, 'snap')) && !(await hasField(Hh, 'strip')) && (await hasField(Hh, 'pin')), 'Properties shows the snap size and no strip size');
  const open = 3 * 0.85, ws = await mouth();
  ok(ws.some((w) => near(w, open, 0.002)), `a section through a clip shows the mouth ${open.toFixed(4)} mm (the pin 3 less 15 %); rows found: ${ws.slice(0, 8).join(', ')}`);
  ok(pcs[0].vol !== pcs[1].vol, 'the two pieces differ: one carries the pins, the other the clips');
  const t1 = strip(await panelText());
  ok(/Clip opening 2\.55 mm, narrower than the 3 mm pin by 0\.45 mm/.test(t1) && /Strain while it opens/.test(t1), 'Properties words the opening and the strain: ' + (t1.match(/Clip opening.*?\(the clip/) || [''])[0]);
  await shot('mw460-1-clickon');
  await setField(Hh, 'snap', 30);
  ok((await mouth()).some((w) => near(w, 2.1, 0.002)), 'snap 30: the mouth is 2.1 mm');
  await setField(Hh, 'snap', 15);

  // 2. living
  await selectBy('clickon', 'living');
  await setField(Hh, 'strip', 0.4); await setField(Hh, 'fold', 180);
  f = await feat(Hh); pcs = await pieces();
  ok(f.mode === 'living' && f.relief === 'v' && f.strip === 0.4 && f.fold === 180 && (await bad()).length === 0 && pcs.length === 1, `Living: one piece, V relief, strip ${f.strip}, fold ${f.fold}`);
  const e = 100 * 0.4 * Math.PI / 6, t2 = strip(await panelText());
  const shown = await page.$eval('[data-living-strain]', (n) => Number(n.dataset.livingStrain));
  ok(near(shown, e, 1e-6), `strain shown ${shown.toFixed(4)} % = strip x fold / (2 x strip length) = ${e.toFixed(4)} %`);
  ok(/Print with the strip flat on the plate/.test(t2) && /Bend radius/.test(t2), 'Properties says the print direction and the bend radius');
  ok(!(await hasField(Hh, 'pin')) && (await hasField(Hh, 'stripW')) && (await hasField(Hh, 'strip')), 'living shows the strip sizes and no pin');
  ok((await page.locator('.pc-note.is-over').count()) === 0, 'no allowed strain typed: nothing is red');
  await setField(Hh, 'allow', 5);
  ok((await page.locator('.pc-note.is-over').count()) === 1, 'allowed strain 5 % typed under the figure: it turns red');
  const red = await page.$eval('.pc-note.is-over', (n) => getComputedStyle(n).color);
  const warn = await pc((id) => window.partcraft.regen.results.get(id).warning || '', Hh);
  ok(/passes the allowed/.test(warn), 'and the feature warns in words: ' + warn + ' (colour ' + red + ')');
  await shot('mw460-2-living-red');
  await setField(Hh, 'allow', 25);
  ok((await page.locator('.pc-note.is-over').count()) === 0, 'allowed strain 25 % (the figure is 20.94 %): not red');
  await selectBy('v', 'round'); ok((await bad()).length === 0 && (await pieces()).length === 1, 'round relief builds one piece');
  await selectBy('round', 'flat'); ok((await bad()).length === 0 && (await pieces()).length === 1, 'flat relief builds one piece');
  await selectBy('flat', 'v');

  // 3. the print check on a hinge printed in place
  await selectBy('living', 'inplace'); await setField(Hh, 'clearance', 0.1);
  await page.click('[data-hinge-check]'); await page.waitForTimeout(200);
  const lines = await page.$$eval('[data-hinge-line]', (b) => b.map((x) => x.dataset.hingeLine + ': ' + x.textContent.trim()));
  ok(lines.length >= 1 && lines.some((l) => /^gap: The clearance 0\.1 mm is under the least gap 0\.2 mm/.test(l)), 'clearance 0.1: a line says the gap is under the least gap: ' + lines.join(' | '));
  ok(!(await overlay()), 'no marker before a line is clicked');
  await page.click('[data-hinge-line="gap"]'); await page.waitForTimeout(250);
  ok(await overlay(), 'a click on the line lights the place in the view');
  const placeAt = await page.$eval('[data-hinge-said]', (n) => n.dataset.hingePlace);
  ok(/^-?[\d.]+,-?[\d.]+,-?[\d.]+$/.test(placeAt || ''), 'the place is a point in the model: ' + placeAt);
  await shot('mw460-3-check-gap');
  await setField(Hh, 'clearance', 0.3);
  ok(!(await overlay()), 'the marker is gone after an edit');
  await page.click('[data-hinge-check]'); await page.waitForTimeout(200);
  ok((await page.$$('[data-hinge-line]')).length === 0, 'clearance 0.3: the list is empty');
  const said = strip(await page.textContent('[data-hinge-said]'));
  ok(/Nothing found/.test(said), 'and says so: ' + said);
  await shot('mw460-3-check-empty');

  // 4. save and reopen
  await selectBy('inplace', 'clickon'); await setField(Hh, 'snap', 25);
  const savedA = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const fa = JSON.parse(savedA);
  ok(fa.version >= 42 && fa.features[0].mode === 'clickon' && fa.features[0].snap === 25, `click-on saved as file version ${fa.version}`);
  await selectBy('clickon', 'living'); await setField(Hh, 'strip', 0.5); await setField(Hh, 'stripW', 4); await setField(Hh, 'fold', 120); await setField(Hh, 'allow', 7);
  await selectBy('v', 'round');
  const savedB = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  for (const [name, text, want] of [['click-on', savedA, { mode: 'clickon', snap: 25 }], ['living', savedB, { mode: 'living', strip: 0.5, stripW: 4, fold: 120, allow: 7, relief: 'round' }]]) {
    await pc((x) => window.partcraft.openText(x, 'h.partcraft.json'), text); await settle();
    const id = await idAt(-1), g = await feat(id);
    ok((await bad()).length === 0 && Object.entries(want).every(([k, v]) => g[k] === v), `${name}: opened again, modes and sizes kept ${JSON.stringify(want)}`);
  }
  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
