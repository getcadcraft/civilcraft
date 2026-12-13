#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-brep.mjs — MW.3 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, the default mesh kernel):
 * Open a .brep and Export a part to .brep, with the real file dialog route (the hidden file input) and the real download.
 *   1. Open: three files OpenCascade wrote (tools/partcraft-test/fixtures-brep) go through File > Open: the dialog says what it read (BREP, solids,
 *      faces), the body opens, its volume is the oracle's; a damaged file and a STEP-looking one are refused in words.
 *   2. Export: a part built on the page (the flange) is exported with Export > BREP; the downloaded file is read by native OpenCascade (brep-oracle.py,
 *      cadquery-ocp): valid shape, 14 faces, the exact volume; the status line is read back.
 *   3. Round trip: the opened .brep body is exported again, OpenCascade reads that, same volume.
 *   PC_EXACT=0 node tools/partcraft-test/browser-brep.mjs [--state <file>] [--out <dir>]
 * (An init script sets localStorage cc-autofocus off, as the other area checks do.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const FIX = path.join(HERE, 'fixtures-brep');
const PY = path.join(HERE, 'venv/bin/python');
const TMP = path.join(out, 'brep-downloads');
fs.mkdirSync(TMP, { recursive: true });
const numbers = {};
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const oracle = (f) => JSON.parse(spawnSync(PY, [path.join(HERE, 'brep-oracle.py'), 'check', f], { encoding: 'utf8' }).stdout.trim().split('\n').pop())[0];
const facts = () => pc(() => { const r = window.partcraft.regen; return { vol: r.stats?.volume ?? null, tris: r.mesh ? r.mesh.indices.length / 3 : 0, features: window.partcraft.part.features.map((f) => f.type + ':' + f.name), status: document.querySelector('[data-status]')?.textContent || '' }; });

/** Open a file through the hidden input on an empty part: the import dialog opens (its text), then a button of it (data-key). */
const EMPTY = async () => { await dismissRecover(); const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'); await pc(([t]) => window.partcraft.openText(t, 'Empty.partcraft.json'), [P.toJSON(P.newPart('Empty'))]); await built(); };
async function openFile(file, key = 'new') {
  await dismissRecover();
  await EMPTY();
  await page.setInputFiles('input[data-file]', file);
  await page.waitForSelector('dialog.pc-dialog[open]', { timeout: 20000 });
  const text = await page.locator('dialog.pc-dialog[open]').last().innerText();
  if (key) await page.locator('dialog.pc-dialog[open] button[data-key="' + key + '"]').click();
  return text;
}
/** The crash-recovery offer (shell autosave) a reload can raise over the page: dismissed, as a person would. */
async function dismissRecover() {
  for (let i = 0; i < 3 && await page.locator('dialog[data-autosave-dialog][open]').count(); i++) {
    await page.keyboard.press('Escape');
    if (await page.locator('dialog[data-autosave-dialog][open]').count()) await page.locator('dialog[data-autosave-dialog][open] [data-autosave-discard]').first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
}
async function exportBrep() {
  await dismissRecover();
  await page.click('[data-export-menu] summary');
  const item = page.locator('[data-export-menu] [data-cmd="export-brep"]');
  const enabled = await item.isEnabled();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), item.click()]);
  const file = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(file);
  await page.waitForTimeout(200);
  return { file, name: dl.suggestedFilename(), enabled, status: await h.statusText() };
}

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');

  console.log('\n== the menus and the file filter');
  const accept = await page.getAttribute('input[data-file]', 'accept');
  ok(/\.brep\b/.test(accept), `the Open filter takes .brep: ${accept}`);
  await page.click('[data-export-menu] summary');
  const items = await page.locator('[data-export-menu] [data-cmd]').evaluateAll((els) => els.map((e) => e.dataset.cmd));
  ok(items.includes('export-brep') && items.indexOf('export-brep') === items.indexOf('export-step') + 1, `Export menu lists BREP right after STEP: ${items.slice(items.indexOf('export-step') - 1, items.indexOf('export-step') + 3).join(', ')}`);
  ok(await page.locator('[data-export-menu] [data-cmd="export-brep"]').textContent().then((t) => /BREP/.test(t)), 'the item says BREP: ' + (await page.locator('[data-export-menu] [data-cmd="export-brep"]').textContent()).trim());
  await page.keyboard.press('Escape'); await page.click('body', { position: { x: 5, y: 5 } }).catch(() => {});

  console.log('\n== Open: .brep files written by OpenCascade');
  const cases = [['cyl_hole', 'a cylinder with an off-centre hole'], ['fillet_box', 'a box with six filleted edges'], ['loft', 'a loft: B-spline faces']];
  const opened = {};
  for (const [name, what] of cases) {
    const ref = JSON.parse(fs.readFileSync(path.join(FIX, name + '.json'), 'utf8'));
    const dialog = await openFile(path.join(FIX, name + '.brep'), null);
    ok(/BREP file: 1 solid, \d+ faces/.test(dialog) && new RegExp('\\b' + ref.faces + ' faces').test(dialog), `${name} (${what}): the dialog says "${(dialog.match(/BREP file: [^.]*\./) || [''])[0]}"`);
    ok(!/not closed|open edges|holes?\b.*left/i.test(dialog) && await page.locator('dialog.pc-dialog[open] [data-mesh-closed="1"]').count() === 1, `${name}: the dialog's closed verdict is yes ("${dialog.replace(/\s+/g, ' ').slice(60, 250)}")`);
    if (name === 'cyl_hole') await shot('brep-1-open-dialog');
    await page.locator('dialog.pc-dialog[open] button[data-key="new"]').click();
    await page.waitForFunction(() => window.partcraft.part.features.some((x) => x.type === 'import') && /is a solid body|Cannot|error/i.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
    await built();
    const f = await facts();
    opened[name] = f;
    ok(f.features.some((x) => /^import:/.test(x)) && rel(f.vol, ref.volume) < 6e-3, `${name}: opened as an imported body, volume ${f.vol && f.vol.toFixed(3)} against OpenCascade's ${ref.volume.toFixed(3)} (rel ${f.vol && rel(f.vol, ref.volume).toExponential(1)})`);
    ok(/is a solid body/.test(f.status), `${name}: the status line says "${f.status.slice(0, 90)}"`);
    if (name === 'cyl_hole') await shot('brep-2-opened-cyl-hole');
  }

  console.log('\n== Open: files that are refused');
  fs.writeFileSync(path.join(TMP, 'not.brep'), 'ISO-10303-21;\nHEADER;\nENDSEC;\n');
  fs.writeFileSync(path.join(TMP, 'cut.brep'), fs.readFileSync(path.join(FIX, 'box.brep'), 'latin1').slice(0, 300));
  for (const [file, re, label] of [['not.brep', /not an OpenCASCADE BREP file/, 'a STEP file named .brep'], ['cut.brep', /cut off|damaged/, 'a file cut off in its geometry']]) {
    await EMPTY();
    await page.setInputFiles('input[data-file]', path.join(TMP, file));
    await page.waitForSelector('dialog.pc-dialog[open]', { timeout: 15000 });
    const t = await page.locator('dialog.pc-dialog[open]').last().innerText();
    ok(re.test(t), `${label}: refused in words ("${t.replace(/\s+/g, ' ').slice(0, 130)}")`);
    await page.locator('dialog.pc-dialog[open] button').first().click();
  }

  console.log('\n== Export > BREP of a part built on the page (the flange), read by OpenCascade');
  const fl = h.F.flange();
  await pc(([t]) => window.partcraft.openText(t, 'Flange.partcraft.json'), [P.toJSON(fl.part)]);
  await built();
  let x = await exportBrep();
  ok(x.enabled && x.name === 'Flange.brep', `the item is enabled and the download is ${x.name}`);
  ok(/Exported Flange\.brep \(BREP, mm, Z up\): 14 faces/.test(x.status), `status line: ${x.status}`);
  const txt = fs.readFileSync(x.file, 'latin1');
  ok(/^DBRep_DrawableShape\n\nCASCADE Topology V3, \(c\) Open Cascade\nLocations 0\n/.test(txt) && /\nTShapes \d+\n/.test(txt), `a text B-rep, version 3 (${txt.length} bytes)`);
  const o = oracle(x.file);
  const exactV = Math.PI * 302160;
  ok(o.read && o.valid, `OpenCascade reads it and BRepCheck says the shape is valid (${o.read ? 'valid ' + o.valid : 'not read'})`);
  ok(o.solids === 1 && o.faces === 14 && Object.keys(o.surfaces).includes('cylinder'), `${o.solids} solid, ${o.faces} faces, surfaces ${JSON.stringify(o.surfaces)}`);
  ok(rel(o.volume, exactV) < 2e-5, `volume ${o.volume.toFixed(3)} = pi x 302160 = ${exactV.toFixed(3)} (rel ${rel(o.volume, exactV).toExponential(1)})`);
  numbers.flange = { faces: o.faces, volume: o.volume, exact: exactV, surfaces: o.surfaces };

  console.log('\n== Round trip: the opened .brep body exported again');
  await openFile(path.join(FIX, 'cyl_hole.brep'));
  await page.waitForFunction(() => window.partcraft.part.features.some((x) => x.type === 'import') && /is a solid body/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  await built();
  const before = await facts();
  x = await exportBrep();
  const o2 = oracle(x.file);
  const refCH = JSON.parse(fs.readFileSync(path.join(FIX, 'cyl_hole.json'), 'utf8'));
  ok(o2.read && o2.valid, `the exported body is read by OpenCascade and valid (${o2.valid})`);
  ok(o2.solids === 1 && rel(o2.volume, refCH.volume) < 6e-3, `${o2.solids} solid, ${o2.faces} faces, volume ${o2.volume.toFixed(3)} against the original ${refCH.volume.toFixed(3)} (rel ${rel(o2.volume, refCH.volume).toExponential(1)}); the surfaces ${JSON.stringify(o2.surfaces)}`);
  ok(o2.surfaces.cylinder >= 2 && o2.surfaces.plane >= 2, 'the round faces and the flat ones came out as true surfaces (the imported body kept them)');
  await shot('brep-3-round-trip');

  console.log('\n== with the Exact Solids add-on on: the part is built on the exact kernel, the BREP is written from the same exact faces');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is active');
  const fl2 = h.F.flange();
  await pc(([t]) => window.partcraft.openText(t, 'Flange.partcraft.json'), [P.toJSON(fl2.part)]);
  await built();
  const kr = await pc(() => { const r = window.partcraft.regen; return r.krn ? { engine: r.krn.engine, method: r.krn.method, fallback: r.krn.fallback || null } : null; });
  ok(kr && kr.method === 'exact' && !kr.fallback, `the flange is built on the exact kernel (${JSON.stringify(kr)})`);
  x = await exportBrep();
  const o3 = oracle(x.file);
  ok(x.enabled && /^Exported Flange\.brep \(BREP, from the exact solid, mm, Z up\): 14 faces/.test(x.status), `Export > BREP with the add-on on says: ${x.status.slice(0, 120)}`);
  ok(o3.read && o3.valid && o3.solids === 1 && o3.faces === 14, `OpenCascade reads it: valid ${o3.valid}, ${o3.solids} solid, ${o3.faces} faces ${JSON.stringify(o3.surfaces)}`);
  ok(rel(o3.volume, exactV) < 2e-5, `volume ${o3.volume.toFixed(3)} against pi x 302160 = ${exactV.toFixed(3)} (rel ${rel(o3.volume, exactV).toExponential(1)})`);
  // a part the exact kernel cannot hand over as plain topology (a fitted edge: a hole across a shaft) says why and still writes
  const shaft = P.newPart('Shaft');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const sk1 = S.newSketch(); S.addCircle(sk1, [0, 0], 15);
  const f1 = P.addFeature(shaft, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk1 });
  P.addFeature(shaft, 'extrude', { sketch: f1.id, depth: 60 });
  const sk2 = S.newSketch(); S.addCircle(sk2, [0, 30], 5);
  const f2 = P.addFeature(shaft, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk2 });
  P.addFeature(shaft, 'extrude', { sketch: f2.id, op: 'cut', end: 'mid', depth: 80 });
  await pc(([t]) => window.partcraft.openText(t, 'Shaft.partcraft.json'), [P.toJSON(shaft)]);
  await built();
  const kr2 = await pc(() => { const r = window.partcraft.regen; return r.krn ? { method: r.krn.method, fallback: r.krn.fallback || null } : null; });
  x = await exportBrep();
  const o4 = oracle(x.file);
  ok(o4.read && o4.valid && o4.solids === 1, `a shaft with a cross hole (kernel ${JSON.stringify(kr2)}): the file is written and valid (${o4.valid}); the status line: ${x.status.slice(0, 200)}`);
  numbers.exactSolidsOn = { kernel: kr, faces: o3.faces, volume: o3.volume, valid: o3.valid, shaft: { kernel: kr2, faces: o4.faces, volume: o4.volume, valid: o4.valid, status: x.status } };

  console.log('\n== the page stayed clean');
  const bad = h.problems.filter((p) => !/favicon|ERR_BLOCKED|net::ERR/.test(p));
  ok(!bad.length, `no console or page errors${bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''}`);
  console.log('\nnumbers ' + JSON.stringify(numbers));
} catch (err) { await h.failed(err); }
await h.finish();
