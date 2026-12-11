#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw232.mjs: MW.232 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): a component pattern
 * along a path, a mirrored component, and Fasten on all matching holes, then save and open. One assembly: a flange with eight
 * holes (grounded), a rail with an S-shaped sketch, a bracket for the rail, a bracket with no mirror plane and a washer.
 *   PC_EXACT=0 flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-mw232.mjs [--state <file>] [--out <dir>]
 * PC_EXACT=1 runs the mirror part of it with the exact kernel.
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const EXACT = process.env.PC_EXACT === '1';
const h = await startHarness({ state, out, exact: EXACT });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/') + '/';
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), V = await import(DEV + 'vec.js');

const top = { kind: 'base', name: 'top' };
const extrude = (part, draw, depth) => { const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); };
const flange = () => {
  const part = P.newPart('Flange');
  const e = extrude(part, (sk) => S.addCircle(sk, [0, 0], 60), 10);
  const hs = S.newSketch(); S.addPoint(hs, 45, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: hs });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 9, depth: 10, through: true });
  P.addFeature(part, 'cpattern', { seeds: [hole.id], axis: { kind: 'world', axis: 'y' }, count: 8, angle: 360 });
  return part;
};
const rail = () => {
  const part = P.newPart('Rail');
  extrude(part, (sk) => S.addRect(sk, [0, -40], [300, 40]), 4);
  const sk = S.newSketch(); S.addSpline(sk, [[0, 0], [90, 30], [210, -30], [300, 0]]);
  P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  return part;
};
const boxPart = (name, w, d, hgt) => { const part = P.newPart(name); extrude(part, (sk) => S.addRect(sk, [-w / 2, -d / 2], [w / 2, d / 2]), hgt); return part; };
const skew = () => {
  const part = boxPart('Hook', 30, 14, 6);
  extrude(part, (sk) => S.addCircle(sk, [9, 3], 3), 16);
  return part;
};
const washer = () => { const part = P.newPart('Spacer ring'); extrude(part, (sk) => { S.addCircle(sk, [0, 0], 12); S.addCircle(sk, [0, 0], 7); }, 3); return part; };

const asm = A.newAssembly('MW232 demo');
const T = (x, y, z) => V.translation([x, y, z]);
const fl = A.insertPart(asm, flange());
const rl = A.insertPart(asm, rail(), { place: T(100, 0, -150) });
const br = A.insertPart(asm, boxPart('Clip', 16, 10, 8), { place: T(100, 4, -150) });
const hk = A.insertPart(asm, skew(), { place: T(120, 0, 80) });
const wr = A.insertPart(asm, washer(), { place: T(200, 0, 80) });
const OLD = A.toJSON(asm);

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(350); };
const world = (id) => pc((i) => Array.from(window.partcraft.asmPlace.world.get(i)), id);
const insts = () => pc(() => window.partcraft.asm.instances.map((i) => ({ id: i.id, name: i.name, part: i.part, pat: i.pat || null, mir: i.mir || null, hs: i.hs || null })));
const bom = () => pc(() => [...document.querySelectorAll('[data-bom] tbody tr')].map((r) => ({ qty: +r.children[1].textContent, text: r.textContent })));
const rootPanel = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); if (!(await page.locator('[data-bom]').count())) { await page.locator('[data-inst]').first().click(); await page.keyboard.press('Escape'); await page.waitForTimeout(200); } };
const select = async (id) => { if (!(await page.locator('[data-inst="' + id + '"]').count())) for (const tw of await page.locator('[data-twist^="fam:"][aria-expanded="false"], [data-twist][aria-expanded="false"]').all()) await tw.click(); await page.click('[data-inst="' + id + '"]'); };
const setNum = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await wait(); };
const scr = (p) => pc((q) => { const v = window.partcraft.view, T3 = window.partcraft.host.THREE; v.camera.updateMatrixWorld(); const r = v.canvas.getBoundingClientRect(); const s = new T3.Vector3(q[0], q[1], q[2]).project(v.camera); return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]; }, p);
const clickAt = async (p) => { const [x, y] = await scr(p); await page.mouse.click(x, y); };
const editPart = async (id, fn, arg) => {
  await select(id);
  await page.getByRole('button', { name: 'Edit this part' }).click(); await h.built();
  await pc(fn, arg);
  await h.built();
  await page.click('.pc-tools [data-cmd="asm-back"]'); await wait();
};
const near = (a, b, e = 1e-4) => a.every((v, i) => Math.abs(v - b[i]) < e);
const at = (m) => [m[12], m[13], m[14]];

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'MW232.partcraft-asm.json'), OLD);
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 5 && await pc(() => window.partcraft.asm.version) === 2, 'an assembly made without any of the three opens as before (version 2, five parts)');

  console.log('\n== 1. pattern along a path');
  await select(br.id);
  ok(await page.locator('[data-pattern-path]').isVisible(), 'the part panel offers Along a path');
  await page.click('[data-pattern-path]'); await wait();
  await setNum('[data-pattern-count]', 6);
  let pat = await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.patterns[0])));
  ok(pat.kind === 'path' && pat.count === 6 && pat.copies.length === 5 && pat.turn === true && pat.path.inst === rl.id, 'a path pattern on the rail sketch, 6 clips, Turn with the path on: ' + await page.locator('[data-pattern-path-sketch] option:checked').textContent());
  const stations = async () => Promise.all([br.id, ...pat.copies].map(world));
  let w = await stations();
  const turned = (m) => Math.atan2(-m[2], m[0]) * 180 / Math.PI;
  ok(w.every((m, k) => k === 0 || at(m)[0] > at(w[k - 1])[0] + 20) && Math.abs(at(w[5])[0] - at(w[0])[0] - 300) < 1e-3 && Math.abs(at(w[5])[2] - at(w[0])[2]) < 1e-3, 'six clips run 300 mm along the curve: x ' + w.map((m) => at(m)[0].toFixed(1)).join(', ') + '; z ' + w.map((m) => at(m)[2].toFixed(1)).join(', '));
  ok(w.slice(1, 5).every((m) => Math.abs(turned(m)) > 10) && Math.abs(turned(w[1]) - turned(w[2])) > 30 && Math.abs(turned(w[5])) < 1e-6, 'and each is turned: ' + w.map((m) => turned(m).toFixed(1)).join(', ') + ' degrees');
  const facts = await page.textContent('[data-pattern-facts]');
  ok(/6 parts on a path 3\d\d\.\d+ mm long/.test(facts), 'the panel gives the path length: ' + facts.slice(0, 50));
  await shot('mw232-1-path');
  await rootPanel();
  let b = await bom();
  if (!b.length) console.log('  (no BOM table; panel: ' + (await page.textContent('[data-props]').catch(() => '?')).slice(0, 160) + ')');
  ok(b.find((r) => /Clip/.test(r.text))?.qty === 6, 'the BOM says 6 clips: ' + b.map((r) => r.qty + ' ' + r.text.slice(0, 24)).join(' | '));
  const before = await stations();
  await editPart(rl.id, () => { const pp = window.partcraft.part; window.partcraft.host.commit('bend', () => { const sk = pp.features.filter((f) => f.type === 'sketch')[1].sketch; for (const e of sk.entities) if (e.type === 'point' && Math.abs(e.y - 30) < 1e-9) e.y = 5; else if (e.type === 'point' && Math.abs(e.y + 30) < 1e-9) e.y = -5; }); });
  w = await stations();
  ok(!near(at(w[1]), at(before[1]), 0.5) && Math.abs(at(w[1])[2] - at(w[0])[2]) < Math.abs(at(before[1])[2] - at(before[0])[2]), 'the sketch is flattened and the clips follow: z of the second ' + (at(before[1])[2] - at(before[0])[2]).toFixed(2) + ' to ' + (at(w[1])[2] - at(w[0])[2]).toFixed(2));
  await page.locator('[data-pattern]').first().click();
  await page.selectOption('[data-pattern-path-mode]', 'spacing'); await wait();
  await setNum('[data-pattern-spacing]', 80);
  const f2 = await page.textContent('[data-pattern-facts]');
  ok((await insts()).filter((i) => i.pat).length === 3 && /4 of 6 parts fit/.test(f2), 'spacing 80 mm: four fit, and the panel says so: ' + f2.slice(0, 40));
  await page.selectOption('[data-pattern-path-mode]', 'equal'); await wait();
  ok((await insts()).filter((i) => i.pat).length === 5, 'even spacing brings six back');

  console.log('\n== 2. mirror a component');
  await select(hk.id);
  await page.click('[data-mirror-open]'); await page.waitForSelector('[data-mirror-dialog]');
  ok(await page.getAttribute('[data-mirror-dialog] [data-mirror-symmetric]', 'data-mirror-symmetric') === '0' && await page.locator('[data-mirror-mode] option').count() === 1, 'a bracket with no symmetry offers the opposite hand only');
  await shot('mw232-2a-dialog');
  await page.click('.pc-dialog button[data-key="ok"]'); await wait();
  let mi = await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.mirrors[0])));
  const hand = () => pc((id) => { const p = window.partcraft; const i = p.asm.instances.find((x) => x.id === id); const bb = p.asmBuilds.get(i.part).stats.bbox; return { part: i.part, name: p.asm.parts[i.part].name, volume: p.asmBuilds.get(i.part).stats.volume, bbox: bb }; }, mi.copy);
  let hd = await hand();
  const src = () => pc((id) => { const p = window.partcraft; const i = p.asm.instances.find((x) => x.id === id); return { part: i.part, volume: p.asmBuilds.get(i.part).stats.volume, bbox: p.asmBuilds.get(i.part).stats.bbox }; }, hk.id);
  let sd = await src();
  ok(mi.mode === 'hand' && hd.part !== sd.part && hd.name === 'Hook (mirrored)' && Math.abs(hd.volume - sd.volume) < 1e-3 * sd.volume && Math.abs(hd.bbox.min[0] + sd.bbox.max[0]) < 1e-4, 'a new part "Hook (mirrored)", the same volume, its box mirrored');
  const ws = await world(hk.id), wc = await world(mi.copy);
  const det = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
  ok(Math.abs(at(wc)[0] + at(ws)[0]) < 1e-6 && det(wc) > 0.999999, 'it sits across the middle plane (x ' + at(ws)[0] + ' and ' + at(wc)[0] + ') with a proper matrix');
  await rootPanel();
  b = await bom();
  ok(b.some((r) => /Hook \(mirrored\)/.test(r.text) && r.qty === 1) && b.some((r) => /Hook(?! \(mirrored\))/.test(r.text) && r.qty === 1), 'listed by itself in the BOM');
  const v0 = hd.volume;
  await editPart(hk.id, () => { const pp = window.partcraft.part; window.partcraft.host.commit('taller', () => { pp.features.filter((f) => f.type === 'extrude')[0].depth = 12; }); });
  hd = await hand(); sd = await src();
  ok(hd.volume > v0 * 1.5 && Math.abs(hd.volume - sd.volume) < 1e-3 * sd.volume, 'the source part changes and the mirrored one follows (volume ' + v0.toFixed(1) + ' to ' + hd.volume.toFixed(1) + ')');
  await select(mi.copy);
  await page.getByRole('button', { name: 'Edit this part' }).click(); await page.waitForTimeout(300);
  ok(/Edit the original part/.test(await h.statusText()), 'editing the mirrored part is refused with the reason');
  await shot('mw232-2b-mirrored');
  await select(wr.id);
  await page.click('[data-mirror-open]'); await page.waitForSelector('[data-mirror-dialog]');
  ok(await page.locator('[data-mirror-mode] option').count() === 2, 'a symmetric washer offers Same part, turned over');
  await page.selectOption('[data-mirror-mode]', 'same');
  await page.selectOption('[data-mirror-plane]', 'face');
  await page.click('.pc-dialog button[data-key="ok"]'); await page.waitForTimeout(300);
  ok(/Click the flat face/.test(await h.statusText()), 'a face as the plane: it asks for the click');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  const wh = await world(hk.id);
  const hb = (await src()).bbox;
  await clickAt(V.applyMat(wh, [(hb.min[0] + hb.max[0]) / 2 - 6, 12, (hb.min[2] + hb.max[2]) / 2]));
  await wait();
  const mirrors = await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.mirrors)));
  ok(mirrors.length === 2 && mirrors[1].mode === 'same' && mirrors[1].plane.kind === 'face' && mirrors[1].plane.inst === hk.id, 'a click on the top of the hook gives the plane (' + (mirrors[1]?.plane.inst || await h.statusText()) + ')');
  await rootPanel();
  b = await bom();
  ok(b.find((r) => /Spacer ring/.test(r.text))?.qty === 2, 'the turned-over washer is counted with its part');

  if (!EXACT) {
    console.log('\n== 3. all matching holes');
    await pc(() => window.partcraft.view.view('iso'));
    await page.waitForTimeout(400);
    await page.click('.pc-tools [data-cmd="asm-fasten"]');
    await clickAt([45, 10, 7]);
    await page.waitForSelector('[data-fasten-dialog]');
    await page.check('[data-fasten-all] input'); await page.waitForTimeout(400);
    const count = await page.getAttribute('[data-fasten-count]', 'data-fasten-count');
    ok(count === '8' && await page.getAttribute('[data-fasten-holes]', 'data-fasten-holes') === 'pattern' && await page.locator('[data-fasten-hole]').count() === 8, 'the window finds the 8 holes of the pattern');
    await shot('mw232-3a-dialog');
    await page.uncheck('[data-fasten-hole="2"] input'); await page.waitForTimeout(300);
    ok(await page.getAttribute('[data-fasten-count]', 'data-fasten-count') === '7', 'one unticked: 7 will be filled');
    await page.check('[data-fasten-hole="2"] input'); await page.waitForTimeout(300);
    await page.click('.pc-dialog button[data-key="ok"]'); await wait(); await wait();
    const kinds = () => pc(() => { const p = window.partcraft, n = { screw: 0, nut: 0, washer: 0 }; for (const i of p.asm.instances) { if (!i.hs) continue; const f = p.asm.parts[i.part].part.stdPart.family; n[f === 'iso4032' ? 'nut' : f === 'iso7089' ? 'washer' : 'screw']++; } return n; });
    let k = await kinds();
    ok(k.screw === 8 && k.nut === 8 && k.washer === 16, '8 screws, 8 nuts and 16 washers (' + JSON.stringify(k) + ')');
    await shot('mw232-3b-placed');
    await rootPanel();
    b = await bom();
    ok(b.filter((r) => /ISO 4017/.test(r.text)).reduce((s, r) => s + r.qty, 0) === 8 && b.filter((r) => /ISO 4032/.test(r.text)).reduce((s, r) => s + r.qty, 0) === 8, 'the BOM counts them');
    await editPart(fl.id, () => { const pp = window.partcraft.part; window.partcraft.host.commit('six', () => { pp.features.find((f) => f.type === 'cpattern').count = 6; }); });
    await wait();
    k = await kinds();
    ok(k.screw === 6 && k.nut === 6 && k.washer === 12, 'the pattern goes to 6: six sets (' + JSON.stringify(k) + ')');
    await select(fl.id);
    ok(await page.getAttribute('[data-hole-set-count]', 'data-hole-set-count') === '6', 'the flange panel shows the set with 6 holes');
    await shot('mw232-3c-six');

    console.log('\n== 4. save and open');
    const text = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
    const j = JSON.parse(text);
    const was = await Promise.all([br.id, ...pat.copies.slice(0, 0)].map(world));
    const places = async () => pc(() => window.partcraft.asm.instances.map((i) => Array.from(window.partcraft.asmPlace.world.get(i.id))));
    const p1 = await places();
    ok(j.version === 12 && j.patterns[0].kind === 'path' && j.mirrors.length === 2 && j.holeSets.length === 1 && was.length === 1, 'the file is version 12 and holds all three');
    await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), text); await wait(); await wait();
    const n = await insts();
    ok(n.filter((i) => i.pat).length === 5 && n.filter((i) => i.mir).length === 2 && n.filter((i) => i.hs).length === 24 && n.length === j.instances.length, 'opened again: 5 path copies, 2 mirrored copies, 24 fasteners, ' + n.length + ' parts in all');
    const p2 = await places();
    ok(p2.length === p1.length && p2.every((m, i) => near(m, p1[i], 1e-6)), 'every part where it was');
  }
  await pc((t) => window.partcraft.openText(t, 'Old.partcraft-asm.json'), OLD); await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 5 && !(await pc(() => window.partcraft.asm.mirrors || window.partcraft.asm.holeSets || window.partcraft.asm.patterns)), 'the older assembly still opens unchanged');
  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.slice(0, 8).join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
