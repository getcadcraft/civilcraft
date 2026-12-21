#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-extrude-dir.mjs — 0.14 MW.549 on the lab page: Extrude and Cut, Direction: Along a line, driven through the panel.
 * A plate; a front sketch with a line at 30 degrees; a circle on the plate; Extrude, Direction Along a line, pick the line, depth 40
 * (a leaning boss 40 long along the line); the line to 45 degrees (the boss follows); Depth square to the sketch (the top is 40 above
 * the plate); a Cut, Through all, along the line (an angled hole right through); a line in the sketch plane (refused in words);
 * then Exact Solids on (0.16: the add-on builds it too: a round leaning boss on its second engine).
 *   PC_EXACT=0 node tools/partcraft-test/browser-extrude-dir.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0: this is a check of the page as it ships.');
const h = await startHarness({ ...cliArgs(), exact: false, width: 1280, height: 800 });
const { page, ctx, ok, pc, built, shot, nearRel } = h;
const D = Math.PI / 180;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const bbox = () => pc(() => window.partcraft.regen.stats?.bbox ?? null);
const last = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { id: f.id, dir: f.dir ?? null, depthSq: f.depthSq ?? null, status: r?.status, message: r?.message || '', warning: r?.warning || '', krn: window.partcraft.regen.krn ? { fallback: !!window.partcraft.regen.krn.fallback } : null }; });
const vertex = (q, tol = 1e-3) => pc(([p, e]) => { const v = window.partcraft.regen.mesh.positions; for (let i = 0; i < v.length; i += 3) if (Math.hypot(v[i] - p[0], v[i + 1] - p[1], v[i + 2] - p[2]) < e) return true; return false; }, [q, tol]);
const panel = () => page.evaluate(() => document.querySelector('[data-props]')?.textContent || document.body.textContent);

// the plate 60 x 60 x 10 (top plane, rising along +Y); the line sketch on the front plane (x, up); the feature's own sketch on the plate's top
const partJson = (cut, deg) => pc(([cut, deg]) => {
  const { P, S } = window.partcraft, part = P.newPart(cut ? 'Cut' : 'Boss'), D = Math.PI / 180;
  const a = S.newSketch(); S.addRect(a, [-30, -30], [30, 30]);
  const s0 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const plate = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 10 });
  const b = S.newSketch(); S.addLine(b, [0, 0], [50 * Math.sin(deg * D), 50 * Math.cos(deg * D)], { construction: true });
  P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
  const c = S.newSketch(); S.addCircle(c, [0, 0], 6);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: plate.id, face: 'end' }, sketch: c });
  P.addFeature(part, 'extrude', cut ? { sketch: s2.id, op: 'cut', end: 'through', depth: 10 } : { sketch: s2.id, depth: 10 });
  return P.toJSON(part);
}, [cut, deg]);
const open = async (json, name) => {
  await pc(() => window.partcraft.selectFeature(null));
  await pc(([t, n]) => window.partcraft.openText(t, n), [json, name + '.partcraft.json']);
  await settle();
  await pc(() => { const p = window.partcraft; p.paramsUI.showTab('props'); p.selectFeature(p.part.features.at(-1).id); p.view.view('iso'); p.view.fit(); });
  await page.waitForTimeout(300);
};
const lineIds = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch' && x.sketch.entities.some((e) => e.type === 'line' && e.construction)); const l = f.sketch.entities.find((e) => e.type === 'line' && e.construction); return { sketch: f.id, line: l.id, p2: l.p2 }; });
const setLine = (deg, flat) => pc(([d, flat2]) => {
  const p = window.partcraft, f = p.part.features.find((x) => x.type === 'sketch' && x.sketch.entities.some((e) => e.type === 'line' && e.construction));
  const l = f.sketch.entities.find((e) => e.type === 'line' && e.construction), pt = f.sketch.entities.find((e) => e.id === l.p2);
  pt.x = flat2 ? 50 : 50 * Math.sin(d * Math.PI / 180); pt.y = flat2 ? 0 : 50 * Math.cos(d * Math.PI / 180);
  p.rebuild();
}, [deg, !!flat]);
const direction = async (value) => { await page.locator('[data-props] select').filter({ has: page.locator('option', { hasText: 'Along a line' }) }).first().selectOption({ label: value }); await settle(); };
const pickLine = async () => {
  const ids = await lineIds();
  await page.locator('[data-props] select').filter({ has: page.locator(`option[value="line:${ids.sketch}:${ids.line}"]`) }).first().selectOption(`line:${ids.sketch}:${ids.line}`);
  await settle();
};
const typeDepth = async (v) => {
  const id = (await last()).id, sel = `input[data-param-key="${id}.depth"]`;
  await page.locator(sel).first().fill(String(v)); await page.locator(sel).first().press('Enter'); await settle();
};
const plateVol = 3600 * 10;
const r6 = Math.PI * 36;   // the circle's true area; the mesh uses a 64-sided polygon, 0.16 % under

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();

  console.log('\n== 1. plate, a 30 degree line, a circle on top: Extrude, Direction Along a line, the line, depth 40');
  await open(await partJson(false, 30), 'Boss');
  ok(nearRel(await vol(), plateVol + r6 * 10, 3e-3), `square boss first: ${await vol()}`);
  ok(/Direction/.test(await panel()) && /Square to the sketch/.test(await panel()), 'the Extrude panel has Direction, Square to the sketch');
  await direction('Along a line');
  let r = await last();
  ok(r.dir && r.dir.kind === 'line' && r.status === 'ok', `Along a line chosen (starts on a line of an earlier sketch, a construction line first): ${JSON.stringify(r.dir)} ${r.status} ${r.message}`);
  await pickLine();
  await typeDepth(40);
  r = await last();
  const ids = await lineIds();
  ok(r.dir?.kind === 'line' && r.dir.sketch === ids.sketch && r.status === 'ok', `the line is picked and the feature builds (${r.status} ${r.message})`);
  const c30 = Math.cos(30 * D), s30 = Math.sin(30 * D);
  const boss = (await vol()) - plateVol;
  ok(nearRel(boss, r6 * 40 * c30, 3e-3), `the boss is ${boss.toFixed(2)} mm3 (pi r2 x 40 x cos 30 = ${(r6 * 40 * c30).toFixed(2)})`);
  const bb = await bbox();
  ok(Math.abs(bb.max[1] - (10 + 40 * c30)) < 1e-3 && await vertex([6 + 40 * s30, 10 + 40 * c30, 0], 0.1), `top at ${bb.max[1].toFixed(3)} (10 + 34.641), the rim of the top stands at x 26`);
  const t = await panel();
  ok(/Depth square to the sketch/.test(t) && /follow/.test(t) && !/Exact Solids hands/.test(t), 'the panel offers Depth square to the sketch and says what the line does');
  await shot('mw549-1-boss30');

  console.log('\n== 2. the line to 45 degrees: the boss follows after the rebuild');
  await setLine(45); await settle();
  ok(nearRel((await vol()) - plateVol, r6 * 40 * Math.cos(45 * D), 3e-3), `volume ${await vol()}`);
  ok(await vertex([6 + 40 * Math.sin(45 * D), 10 + 40 * Math.cos(45 * D), 0], 0.2), 'the top of the boss stands 28.28 across and 28.28 up');
  await shot('mw549-2-boss45');

  console.log('\n== 3. Depth square to the sketch: the top is 40 above the plate');
  await setLine(30); await settle();
  await page.getByLabel('Depth square to the sketch').check(); await settle();
  r = await last();
  const bb3 = await bbox();
  ok(r.depthSq === true && Math.abs(bb3.max[1] - 50) < 1e-3, `ticked: top at ${bb3.max[1].toFixed(3)} (10 + 40)`);
  ok(nearRel((await vol()) - plateVol, r6 * 40, 3e-3), `volume ${((await vol()) - plateVol).toFixed(2)} (pi r2 x 40)`);
  await shot('mw549-3-depth-square');

  console.log('\n== 4. a Cut, Through all, along the same line: an angled hole right through');
  await open(await partJson(true, 30), 'Cut');
  await direction('Along a line'); await pickLine();
  r = await last();
  ok(r.status === 'ok' && r.dir?.kind === 'line', `cut along the line builds (${r.status} ${r.message})`);
  ok(nearRel(await vol(), plateVol - r6 * 10, 3e-3), `volume ${await vol()} = plate - pi r2 x 10 (the hole through a 10 mm plate)`);
  // the hole is cut at every level: the bottom opening is the top one moved back 10 tan 30 along the line
  ok(await vertex([6 - 10 * Math.tan(30 * D), 0, 0], 0.2) || await vertex([-6 - 10 * Math.tan(30 * D), 0, 0], 0.2), 'the hole comes out at the bottom, moved 5.77 along x');
  await shot('mw549-4-angled-hole');

  console.log('\n== 5. a line in the sketch plane is refused in words');
  await setLine(0, true); await settle();
  r = await last();
  ok(r.status === 'error' && /sketch plane/.test(r.message), `refused: ${r.message}`);
  await setLine(30); await settle();
  r = await last();
  ok(r.status === 'ok', 'a line that leans again builds again');

  console.log('\n== 6. save and reopen: the direction stays, the file says a newer version');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version >= 46 && /"dir"/.test(saved), `saved as version ${JSON.parse(saved).version}`);
  const v0 = await vol();
  await open(saved, 'Again');
  ok((await last()).dir?.kind === 'line' && nearRel(await vol(), v0, 1e-9), 'reopened: same direction, same volume');

  // ---- 0.16 MW.1073: the End list along a line (mesh kernel, before Exact Solids goes on in section 7)
  console.log('\n== 6b. Up to a vertex, a face, an offset and the next face along a line (End list in the panel)');
  const t30 = Math.tan(30 * D);
  const upJson = () => pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('UpTo'), D2 = Math.PI / 180;
    const b = S.newSketch(); S.addLine(b, [0, 0], [50 * Math.sin(30 * D2), 50 * Math.cos(30 * D2)], { construction: true });
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    const c = S.newSketch(); S.addRect(c, [-10, -10], [10, 10]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: c });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 40 });
    return P.toJSON(part);
  });
  const setEnd = async (label) => {
    const sel = page.locator('[data-props] select').filter({ has: page.locator('option', { hasText: 'Up to vertex' }) }).first();
    ok(await sel.isEnabled(), 'the End list is enabled with Direction Along a line');
    await sel.selectOption({ label }); await settle();
  };
  const edit = (fn, arg) => pc(([src, a]) => { const p = window.partcraft, f = p.part.features.at(-1); new Function('f', 'a', src)(f, a); p.rebuild(); }, [fn, arg]);
  await open(await upJson(), 'UpTo');
  await direction('Along a line'); await pickLine();
  await setEnd('Up to vertex');
  r = await last();
  ok(r.status === 'error' && /vertex/i.test(r.message), `no vertex picked yet: ${r.message}`);
  await edit("f.vertex = { kind: 'fixed', p: [3, 40, 7] };");
  r = await last();
  ok(r.status === 'ok' && !r.message && nearRel(await vol(), 16000, 1e-6), `Up to a vertex 40 up: volume ${await vol()} (16000), "${r.message}"`);
  ok(await vertex([-10 + 40 * t30, 40, 10], 1e-3) && await vertex([-10, 0, 10], 1e-3), 'the top cap is the square moved 40 tan 30 = 23.094 along x');
  await shot('mw1073-1-vertex');
  await edit("f.vertex = { kind: 'fixed', p: [3, 55, 7] };");
  ok(nearRel(await vol(), 22000, 1e-6), `the vertex at 55: volume ${await vol()} (22000)`);
  await edit("f.end = 'upto'; delete f.vertex; f.upto = { kind: 'fixed', n: [0, 1, 0], o: [0, 25, 0] };");
  ok(nearRel(await vol(), 10000, 1e-6), `Up to a plane parallel to the sketch at 25: ${await vol()} (10000)`);
  await edit("f.end = 'offset'; f.offset = 5;");
  ok(nearRel(await vol(), 8000, 1e-6), `Offset 5 short: ${await vol()} (8000)`);
  const a20 = 20 * D, ht = 25 * Math.cos(a20) / (t30 * Math.sin(a20) + Math.cos(a20));
  await edit("f.end = 'upto'; delete f.offset; f.upto = { kind: 'fixed', n: [Math.sin(20 * Math.PI / 180), Math.cos(20 * Math.PI / 180), 0], o: [0, 25, 0] };");
  ok(nearRel(await vol(), 400 * ht, 1e-6), `Up to a plane tilted 20 degrees: ${await vol()} (${(400 * ht).toFixed(4)})`);
  await shot('mw1073-2-tilted');
  await edit("f.upto = { kind: 'fixed', n: [Math.cos(30 * Math.PI / 180), -Math.sin(30 * Math.PI / 180), 0], o: [80, 0, 0] };");
  r = await last();
  ok(r.status === 'error' && /parallel/i.test(r.message), `a line parallel to the target plane: ${r.message}`);
  await edit("f.upto = { kind: 'fixed', n: [0, 1, 0], o: [0, -5, 0] };");
  r = await last();
  ok(r.status === 'error' && /behind/i.test(r.message), `a target behind the sketch: ${r.message}`);
  await edit("f.upto = { kind: 'fixed', n: [0, 1, 0], o: [0, 25, 0] }; f.two = true; f.depth2 = 5;");
  r = await last();
  ok(r.status === 'error' && r.message.length > 5, `two directions: ${r.message}`);
  await edit("delete f.two; delete f.depth2;");
  const saved8 = await pc(() => window.partcraft.P.toJSON(window.partcraft.part)), v8 = await vol();
  await open(saved8, 'UpToAgain');
  ok((await last()).status === 'ok' && nearRel(await vol(), v8, 1e-9), 'save and reopen: same volume');
  // the next face: a block above (a second feature earlier in the history is simplest through the model)
  await pc(() => {
    const p = window.partcraft, { P, S } = p, f = p.part.features.at(-1), sk = S.newSketch(); S.addRect(sk, [-60, -60], [60, 60]);
    const s0 = P.addFeature(p.part, 'sketch', { plane: { kind: 'fixed', n: [0, 1, 0], o: [0, 50, 0] }, sketch: sk });
    const blk = P.addFeature(p.part, 'extrude', { sketch: s0.id, depth: 10 });
    p.part.features.splice(p.part.features.indexOf(f), 0, ...p.part.features.splice(-2, 2));
    f.end = 'next'; delete f.upto; p.rebuild();
  });
  await settle();
  r = await last();
  ok(r.status === 'ok' && nearRel(await vol(), 120 * 120 * 10 + 400 * 50, 1e-6), `Up to the next face, a block above: ${await vol()} (${120 * 120 * 10 + 400 * 50}): ${r.message}`);
  await shot('mw1073-3-next');

  console.log('\n== 7. Exact Solids on: the add-on builds it, the same shape');
  await open(await partJson(false, 30), 'Boss');
  await direction('Along a line'); await pickLine(); await typeDepth(40);
  const mesh = await vol();
  await page.click('[data-kernel]');
  await page.getByRole('menuitem', { name: /Exact Solids/ }).or(page.locator('button, a, li', { hasText: /^\s*Exact Solids\s*$/ })).first().click();
  await page.waitForFunction(() => !!window.ccExactSolids && window.partcraft.regen.krn, null, { timeout: 90000 });
  await settle();
  r = await last();
  ok(r.status === 'ok' && r.krn && !r.krn.fallback, `with Exact Solids on: ${r.status}, no fallback "${r.warning}"`);
  ok(nearRel(await vol(), mesh, 3e-3), `same volume to the facets ${await vol()} (${mesh})`);
  await shot('mw549-7-exact-on');

  if (h.problems.length) console.log('  console problems:\n    ' + h.problems.join('\n    '));
  ok(h.problems.filter((p) => !/favicon|Failed to load resource/.test(p)).length === 0, 'no console errors');
} catch (e) {
  await h.failed(e);
}
await h.finish();
