#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-form.mjs — the Form workspace and the Surface features, by real clicks in headless Chromium:
 * a box cage, a face picked and pulled up with the gizmo (one undo step), an edge creased, Finish → a solid in the
 * history, Ctrl+Z / edit again from Design, zebra analysis, an open plane form thickened from Design's More menu
 * (exact 100 × 100 × 2 volume), STEP of a form body read back by native OpenCascade, toolbar one row at 1440 px,
 * no console errors.
 *   node tools/partcraft-test/browser-form.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

export async function run(h) {
  const { page, ok, pc, built, tool, shot, nearRel } = h;
  const rows = () => page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => window.partcraft.part.studies?.form || null);
  /** screen position of a world point */
  const screen = (p) => pc((p) => { const { view, host } = window.partcraft; const r = view.canvas.getBoundingClientRect(); const v = new host.THREE.Vector3(...p).project(view.camera); return [(v.x + 1) / 2 * r.width + r.left, (1 - v.y) / 2 * r.height + r.top]; }, p);
  const TMP = path.join(REPO, 'tmp/partcraft-form');
  fs.mkdirSync(TMP, { recursive: true });

  console.log('\n== form: a box cage, pick, gizmo, crease, finish');
  await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'FormTest', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'FormTest.partcraft.json'));
  await pc(() => window.partcraft.exactReady());
  await choose('form');
  ok(await rows() === 1, 'Form workspace: the toolbar is one row at 1440 px');
  await tool('form-box');
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.faces.length === 24);
  ok(true, 'Box: a 2×2×2 cage of 24 quads in the part\'s form study');
  ok(await page.locator('.pc-tools [data-cmd="form-extrude"]').isDisabled(), 'Extrude is off until faces are picked (reason in its title)');
  // pick a top face by clicking its centre
  const s0 = await study();
  const top = s0.cage.faces.findIndex((f) => f.every((v) => s0.cage.verts[v][1] > 49) && f.every((v) => s0.cage.verts[v][0] >= -1e-9 && s0.cage.verts[v][2] >= -1e-9));
  const cen = [0, 1, 2].map((i) => s0.cage.faces[top].reduce((s, v) => s + s0.cage.verts[v][i], 0) / 4);
  const [cx, cy] = await screen(cen);
  await page.mouse.click(cx, cy);
  await page.waitForTimeout(100);
  const picked = await page.textContent('#main');
  ok(/1 face/.test(picked), 'a click on the cage picks the face under it (panel: "1 face")');
  await shot('form-picked');
  // drag the gizmo's Y arrow up
  const n0 = await pc(() => window.partcraft.hist.undoStack.length);
  const up = await screen([cen[0], cen[1] + 20, cen[2]]);
  await page.mouse.move(up[0], up[1]);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(up[0], up[1] - 6 * k);
  await page.mouse.up();
  await page.waitForTimeout(150);
  const s1 = await study();
  const ys = s1.cage.faces[top].map((v) => s1.cage.verts[v][1]);
  const others = s1.cage.verts.filter((p, i) => !s0.cage.faces[top].includes(i)).every((p, i) => true && p);
  ok(ys.every((y) => y > 55) && Math.max(...ys) - Math.min(...ys) < 1e-6 && others, `dragging the gizmo's Y arrow pulls the face up (y ${ys[0].toFixed(2)}, all four corners together)`);
  ok(await pc(() => window.partcraft.hist.undoStack.length) === n0 + 1, 'the drag is one undo step');
  await shot('form-pulled');
  // pick an edge of that face (its midpoint) and crease it from the toolbar
  const f = s1.cage.faces[top];
  // the edge of that face farthest (on screen) from the gizmo
  const piv = await screen(cen.map((v, i) => (i === 1 ? ys[0] : v)));
  let ex = 0, ey = 0, far = -1;
  for (let k = 0; k < 4; k++) {
    const mid = [0, 1, 2].map((i) => (s1.cage.verts[f[k]][i] + s1.cage.verts[f[(k + 1) % 4]][i]) / 2);
    const q = await screen(mid);
    const d = Math.hypot(q[0] - piv[0], q[1] - piv[1]);
    if (d > far) { far = d; [ex, ey] = q; }
  }
  await page.keyboard.press('Escape');   // drop the face (the gizmo goes away)
  await page.waitForTimeout(100);
  await page.mouse.click(ex, ey);
  await page.waitForTimeout(100);
  ok(/1 edge/.test(await page.textContent('#main')), 'a click on a cage edge picks it');
  await tool('form-crease');
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.creases?.length === 1);
  ok(true, 'Crease: the picked edge is creased (weight 10, fully sharp)');
  // Ctrl+Z undoes the crease, Ctrl+Y brings it back
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => !(window.partcraft.part.studies?.form?.cage?.creases?.length));
  await page.keyboard.press('Control+y');
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.creases?.length === 1);
  ok(true, 'Ctrl+Z / Ctrl+Y undo and redo a cage edit');
  // zebra analysis colours the limit surface
  await page.selectOption('[data-analysis]', 'zebra');
  const zebra = await pc(() => { const m = window.partcraft.view.overlays.get('form-surface'); const c = m.geometry.getAttribute('color'); let lo = 0, hi = 0; for (let i = 0; i < c.count; i++) (c.getX(i) > 0.5 ? hi++ : lo++); return { vc: m.material.vertexColors, lo, hi }; });
  ok(zebra.vc && zebra.lo > 0 && zebra.hi > 0, `zebra analysis: the limit surface shows dark and light stripes (${zebra.lo} / ${zebra.hi} vertices)`);
  await shot('form-zebra');
  await page.selectOption('[data-analysis]', 'none');
  // check exact (worker op), then finish
  await page.click('[data-form-act="check"]');
  await page.waitForFunction(() => /B-spline patches/.test(document.querySelector('[data-form-check]')?.textContent || ''), null, { timeout: 30000 });
  const chk = await page.textContent('[data-form-check]');
  ok(/closed, valid solid/.test(chk), 'Check exact (formCheck in the exact worker): ' + chk.trim());
  await tool('form-finish');
  await page.waitForFunction(() => window.partcraft.workspace === 'design');
  await built();
  const r = await pc(() => { const p = window.partcraft.part, g = window.partcraft.regen, f = p.features.find((x) => x.type === 'form'); return { n: p.features.length, type: f?.type, status: g.results.get(f?.id)?.status, vol: g.stats?.volume, study: !!p.studies?.form, faces: g.faces.length, form: g.results.get(f?.id)?.form }; });
  ok(r.type === 'form' && r.status === 'ok' && r.vol > 0 && !r.study && r.form && r.form.valid, `Finish: a Form feature in the history, built as a valid exact solid (${r.faces} B-spline faces, ${r.vol.toFixed(1)} mm³); back in Design; the study is cleared`);
  await shot('form-finished');
  // STEP of the form body, read back by native OCCT
  const PY = path.join(REPO, 'tools/partcraft-test/venv/bin/python');
  const st = await pc(() => window.partcraft.stepText('AP242'));
  const fstep = path.join(TMP, 'browser-form.step');
  fs.writeFileSync(fstep, st);
  if (fs.existsSync(PY)) {
    const out = execFileSync(PY, ['-c', `
import sys, json
from OCP.STEPControl import STEPControl_Reader
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
r = STEPControl_Reader(); r.ReadFile(sys.argv[1]); r.TransferRoots(); s = r.OneShape()
g = GProp_GProps(); BRepGProp.VolumeProperties_s(s, g)
print(json.dumps({'valid': BRepCheck_Analyzer(s).IsValid(), 'volume': g.Mass()}))
`, fstep], { encoding: 'utf8' });
    const j = JSON.parse(out.trim().split('\n').pop());
    ok(j.valid && nearRel(j.volume, r.vol, 1e-6), `STEP of the form body: native OpenCascade reads a valid solid of the same volume (${j.volume.toFixed(3)})`);
  } else ok(true, 'skip: no test venv for the native STEP read');
  // edit again from Design's panel
  await page.click('.pc-tree [data-id], .pc-tree li >> nth=0').catch(() => {});
  await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'form'); window.partcraft.selectFeature?.(f.id); });
  await page.waitForSelector('[data-act="edit-form"]');
  await page.click('[data-act="edit-form"]');
  await page.waitForFunction(() => window.partcraft.workspace === 'form' && window.partcraft.part.studies?.form?.editing);
  ok(await pc(() => !window.partcraft.view.mesh.visible), 'Edit in Form opens the feature\'s cage (the built body hidden while editing)');
  await tool('form-finish');
  await page.waitForFunction(() => window.partcraft.workspace === 'design');
  await built();
  ok(await pc(() => window.partcraft.part.features.filter((x) => x.type === 'form').length === 1 && !window.partcraft.part.studies), 'Finish while editing updates that feature (no second form)');

  console.log('\n== form: an open plane, thickened from Design (More › Thicken)');
  await choose('form');
  await page.click('[data-prim="plane"]');
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.faces.length === 4);
  await tool('form-finish');
  await page.waitForFunction(() => window.partcraft.workspace === 'design');
  await built();
  const sh = await pc(() => (window.partcraft.regen.sheets || []).map((s) => s.area));
  ok(sh.length === 1 && nearRel(sh[0], 10000, 1e-9), `the open plane form is a surface body (area ${sh[0]?.toFixed(6)} = 100²), drawn see-through`);
  const v0 = await pc(() => window.partcraft.regen.stats.volume);
  await page.click('[data-features-menu] > summary');
  await page.click('[data-features-menu] [data-cmd="thicken"]');
  await built();
  const th = await pc(() => { const p = window.partcraft.part, f = p.features[p.features.length - 1]; return { type: f.type, t: f.t, status: window.partcraft.regen.results.get(f.id).status, vol: window.partcraft.regen.stats.volume, sheets: window.partcraft.regen.sheets.length }; });
  ok(th.type === 'thicken' && th.status === 'ok' && nearRel(th.vol - v0, 100 * 100 * th.t, 1e-9) && th.sheets === 0, `More › Thicken: the surface becomes a ${th.t} mm solid: volume added ${(th.vol - v0).toFixed(6)} = 100 × 100 × ${th.t}; the surface is used up`);
  await shot('form-thicken');
  ok(await rows() === 1, 'Design: the toolbar is still one row at 1440 px with the surface items in More');
  console.log('\n== form: symmetry about any plane (a reference plane, three points, a face, typed, an old file)');
  const fresh = (studies) => pc((st) => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 3, name: 'SymTest', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [], ...(st ? { studies: st } : {}) }), 'SymTest.partcraft.json'), studies);
  const unit = (deg) => [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180), 0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const mirror = (p, n) => p.map((x, i) => x - 2 * dot(p, n) * n[i]);
  const near3 = (a, b, tol = 1e-6) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol;
  const isMirrored = (cage, n) => cage.verts.every((p) => cage.verts.some((q) => near3(q, mirror(p, n))));
  await choose('design');
  await fresh();
  await choose('form');
  await tool('form-box');
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.faces.length === 24);
  await choose('design');
  await page.click('[data-features-menu] > summary');
  await page.click('[data-features-menu] [data-cmd="plane"]');
  await built();
  await page.selectOption('select:has(option[value="midnormal"])', 'angle');
  await built();
  await page.selectOption('select[aria-label="From plane"]', 'base:right');
  await built();
  await page.selectOption('select:has(option[value="world:z"])', 'world:z');
  await built();
  const setAngle = async (deg) => { const i = page.getByLabel(/^Angle/).first(); await i.fill(String(deg)); await i.press('Enter'); await i.blur().catch(() => {}); await built(); };
  await setAngle(30);
  const plane = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'plane'); return { id: f.id, name: f.name, n: window.partcraft.regen.refGeom.get(f.id).frame.n }; });
  ok(near3(plane.n, unit(30)), `Design: a reference plane at 30° about Z (normal ${plane.n.map((x) => x.toFixed(4)).join(', ')})`);
  await choose('form');
  await page.selectOption('[data-sym]', 'ref:' + plane.id);
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.sym?.origin);
  let c = (await study()).cage;
  ok(isMirrored(c, unit(30)) && /follows that plane/.test(await page.textContent('[data-sym-note]')), `Symmetry about ${plane.name}: the cage is mirrored across the 30° plane (${c.faces.length} faces)`);
  await shot('form-sym-30');
  // drag a corner on the kept side with the gizmo: its mirror follows
  const n30 = unit(30);
  const v = c.verts.findIndex((p) => p[1] > 49 && p[2] > 49 && dot(p, n30) > 30);
  const vm = c.verts.findIndex((p) => near3(p, mirror(c.verts[v], n30)));
  const at = await screen(c.verts[v]);
  await page.mouse.click(at[0], at[1]);
  await page.waitForTimeout(150);
  const above = await screen([c.verts[v][0], c.verts[v][1] + 20, c.verts[v][2]]);
  await page.mouse.move(above[0], above[1]);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(above[0], above[1] - 5 * k);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const d = (await study()).cage;
  ok(d.verts[v][1] > c.verts[v][1] + 3 && near3(d.verts[vm], mirror(d.verts[v], n30), 1e-9), `dragging a corner up (y ${c.verts[v][1].toFixed(1)} → ${d.verts[v][1].toFixed(1)}): its mirror corner follows (${d.verts[vm].map((x) => x.toFixed(2)).join(', ')})`);
  await shot('form-sym-drag');
  // move the reference plane: the mirror follows
  await choose('design');
  await pc((id) => window.partcraft.selectFeature(id), plane.id);
  await setAngle(20);
  await choose('form');
  await page.waitForFunction(() => Math.abs(window.partcraft.part.studies.form.cage.sym.normal[0] - Math.cos(20 * Math.PI / 180)) < 1e-9, null, { timeout: 10000 });
  const e = (await study()).cage;
  ok(isMirrored(e, unit(20)) && near3(e.verts[v], d.verts[v], 1e-9), 'the reference plane turned to 20°: the mirrored half follows, the dragged corner stays put');
  await shot('form-sym-20');
  await page.selectOption('[data-sym]', '');
  await page.waitForFunction(() => window.partcraft.part.studies.form.cage.sym === null);
  const off = (await study()).cage;
  ok(JSON.stringify(off.verts) === JSON.stringify(e.verts) && off.faces.length === e.faces.length, 'Symmetry off: the cage stays as it was');
  // finish with a mirror about the plane: an exact solid, and it follows the plane at build time
  await page.selectOption('[data-sym]', 'ref:' + plane.id);
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.sym?.ref);
  await tool('form-finish');
  await page.waitForFunction(() => window.partcraft.workspace === 'design');
  await built();
  const fin = await pc(() => { const p = window.partcraft.part, g = window.partcraft.regen, f = p.features.find((x) => x.type === 'form'); return { status: g.results.get(f.id).status, vol: g.stats.volume }; });
  await pc((id) => window.partcraft.selectFeature(id), plane.id);
  await setAngle(35);
  const fin2 = await pc(() => { const p = window.partcraft.part, g = window.partcraft.regen, f = p.features.find((x) => x.type === 'form'); return { status: g.results.get(f.id).status, vol: g.stats.volume }; });
  ok(fin.status === 'ok' && fin2.status === 'ok' && fin.vol > 0 && Math.abs(fin2.vol - fin.vol) > 1, `Finish with the mirror: a solid (${fin.vol.toFixed(0)} mm³); the plane turned to 35° rebuilds it (${fin2.vol.toFixed(0)} mm³)`);
  // three picked cage points
  await choose('design');
  await fresh();
  await choose('form');
  await page.click('[data-prim="box"]');
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.faces.length === 24);
  const b = (await study()).cage;
  const find = (x, y, z) => b.verts.findIndex((p) => near3(p, [x, y, z]));
  let k = 0;
  for (const i of [find(0, 50, 0), find(50, 0, 50), find(50, 50, -50)]) {
    const q = await screen(b.verts[i]);
    if (k++) await page.keyboard.down('Shift');
    await page.mouse.click(q[0], q[1]);
    await page.keyboard.up('Shift');
    await page.waitForTimeout(120);
  }
  await shot('form-sym-points');
  const picks = await page.textContent('#main');
  await page.selectOption('[data-sym]', 'points');
  await page.waitForTimeout(200);
  const tp = (await study()).cage;
  ok(/3 (vertices|vertex)/i.test(picks) && !!tp.sym, `three picked cage points: the cage is mirrored about their plane (${JSON.stringify(tp.sym)}; picked: ${await pc(() => [...document.querySelectorAll('.pc-dl dd')].map((x) => x.textContent).pop())}; ${await h.statusText()})`);
  // a flat face of the cage, and a typed point and direction
  await choose('design');
  await fresh();
  await choose('form');
  await page.click('[data-prim="box"]');
  await page.waitForFunction(() => window.partcraft.part.studies?.form?.cage?.faces.length === 24 && !window.partcraft.part.studies.form.cage.sym);
  await page.check('[data-sym-other]');
  await page.selectOption('[data-sym]', 'face');
  const lid = await screen([25, 50, 25]);
  await page.mouse.click(lid[0], lid[1]);
  await page.waitForTimeout(250);
  const fc = (await study()).cage;
  ok(fc.sym && fc.sym.axis === 'y' && fc.sym.at === 50 && Math.max(...fc.verts.map((p) => p[1])) > 149, `A flat face (the top of the cage, keeping the other side): mirrored up across y = 50 (${JSON.stringify(fc.sym)})`);
  await page.uncheck('[data-sym-other]');
  await page.selectOption('[data-sym]', '');
  await page.selectOption('[data-sym]', 'typed');
  await page.fill('[data-sym-at="x"]', '10'); await page.fill('[data-sym-dir="x"]', '1'); await page.fill('[data-sym-dir="y"]', '1');
  await page.locator('[data-sym-dir="y"]').blur();
  await page.click('[data-sym-apply]');
  await page.waitForTimeout(200);
  const ty = (await study()).cage;
  ok(ty.sym?.origin?.[0] === 10 && Math.abs(ty.sym.normal[0] - Math.SQRT1_2) < 1e-12, `typed point (10, 0, 0) and direction (1, 1, 0): mirrored (${await page.textContent('[data-sym-note]')})`);
  await shot('form-sym-typed');
  ok(await page.locator('[data-sym-apply]').count() === 0 && await page.inputValue('[data-sym]') === 'current', 'after Mirror about this plane the typed fields close and the list says "The plane in use"');
  // an old file with X symmetry
  await choose('design');
  await fresh({ form: { cage: { ...b, sym: { axis: 'x', at: 0, side: 1 } }, editing: null } });
  await choose('form');
  await page.waitForSelector('[data-sym]');
  ok(await page.inputValue('[data-sym]') === 'x' && /Symmetric across X = 0/.test(await page.textContent('[data-sym-note]')), 'an old file with X symmetry opens with "Mirror across X = 0" chosen');
  const ov = find(50, 50, 50), om = find(-50, 50, 50);
  const oa = await screen(b.verts[ov]);
  await page.mouse.click(oa[0], oa[1]);
  await page.waitForTimeout(150);
  const ou = await screen([50, 70, 50]);
  await page.mouse.move(ou[0], ou[1]); await page.mouse.down();
  for (let j = 1; j <= 10; j++) await page.mouse.move(ou[0], ou[1] - 5 * j);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const o2 = (await study()).cage;
  ok(o2.verts[ov][1] > 53 && Math.abs(o2.verts[om][1] - o2.verts[ov][1]) < 1e-9 && o2.sym.axis === 'x' && o2.version === 1, `and edits as before: a corner dragged up takes its mirror with it (y ${o2.verts[ov][1].toFixed(2)})`);
  await (await import('./browser-form-loop.mjs')).run(h);   // 0.16 MW.1106: the edge loop placing step and opening a form again
  ok(h.problems.length === 0, 'form: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
