#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-patterns-fill-join.mjs — 0.15 on https://getcadcraft.com/lab/partcraft, with the mouse and keyboard: (1) Fill a length with
 * a second direction: both counts and steps before Make, the outer copies on the lengths, the source followed, one Undo, save and
 * reopen, over the limit refused; (2) Surfaces Join curves of two sketch curves and a part edge, then a Path pattern along the joined
 * curve (equal, distance, length spacing; both orientations), reopen, the curve deleted and brought back. Places are checked against
 * the path's own formula, not against the app's curve.
 *   tools/gpu-remote/run.sh --session mw795 --lab -- tools/partcraft-test/browser-patterns-fill-join.mjs            (Exact Solids add-on)
 *   PC_EXACT=1 as an argument (--occt) runs part 2 on the developer's OpenCascade override instead.
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OCCT = process.argv.includes('--occt');
const { state } = cliArgs();
const h = await startHarness({ state, out: path.join(REPO, 'tmp/shots/patterns-fill-join'), exact: OCCT });
const { page, ok, pc, built, shot } = h;
const wait = (ms) => page.waitForTimeout(ms);
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
let limited = 0;   // 429 lines from the lab's rate limit on the shared sign-in are set aside and counted

/** Page coordinates of a sketch position. */
const at = (u, v) => pc(([a, b]) => { const E = window.partcraft.editor, r = E.canvas.getBoundingClientRect(), p = E.toScreen([a, b]); return [r.left + p[0], r.top + p[1]]; }, [u, v]);
const click = async (u, v) => { const [x, y] = await at(u, v); await page.mouse.move(x, y, { steps: 4 }); await page.mouse.down(); await page.mouse.up(); await wait(150); };
const key = async (k) => { await pc(() => window.partcraft.editor.canvas.focus?.()); await page.keyboard.press(k); await wait(80); };
const sk = () => pc(() => { const s = window.partcraft.part.features[0].sketch; return { entities: s.entities, patterns: s.patterns || [] }; });
const circlesOf = (s) => s.entities.filter((q) => q.type === 'circle').map((q) => { const c = s.entities.find((e) => e.id === q.c); return { x: c.x, y: c.y, r: q.r }; });
const span = (cs) => ({ x0: Math.min(...cs.map((c) => c.x - c.r)), x1: Math.max(...cs.map((c) => c.x + c.r)), y0: Math.min(...cs.map((c) => c.y - c.r)), y1: Math.max(...cs.map((c) => c.y + c.r)) });
const info = () => page.textContent('[data-fill-info]');

async function fillPart() {
  console.log('\n== 1. fill a rectangle in a sketch');
  await pc(async () => {
    const C = window.partcraft, part = C.P.newPart('Fill');
    C.P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: C.S.newSketch() });
    await C.openText(C.P.toJSON(part), 'Fill.partcraft.json');
  });
  await built();
  await pc(() => { const C = window.partcraft; C.editSketch(C.part.features[0].id); });
  await wait(500);
  await pc(() => window.partcraft.editor.setView({ cx: 45, cy: 25, s: 6 }));
  await wait(200);
  await pc(() => window.partcraft.run('tool-circle'));
  await click(5, 5); const [mx, my] = await at(12, 5); await page.mouse.move(mx, my, { steps: 4 }); await page.keyboard.type('10'); await wait(150);
  await page.keyboard.press('Enter'); await wait(400);
  await key('Escape'); await key('s');
  let s = await sk();
  const src = s.entities.find((q) => q.type === 'circle');
  ok(src && near(src.r, 5, 1e-12), 'a 10 mm circle, drawn and typed');
  const c0 = circlesOf(s)[0];
  await click(c0.x, c0.y + 5);
  await pc(() => window.partcraft.run('tool-lpattern'));
  await page.waitForSelector('[data-fill-block]');
  await page.fill('[data-fill="length"]', '100'); await page.fill('[data-fill="gap"]', '5');
  ok(await page.isHidden('[data-fill="length2"]'), 'without the tick the second direction\'s boxes are hidden');
  let line = await info();
  ok(/^7 copies/.test(line) && /step 15/.test(line), 'one direction, as before: ' + line);
  await page.check('[data-fill-two]');
  ok(await page.isVisible('[data-fill="length2"]') && await page.inputValue('[data-fill="angle2"]') === '90', 'ticked: the second boxes show, at 90 degrees');
  await page.fill('[data-fill="length2"]', '60'); await page.fill('[data-fill="gap2"]', '5');
  line = await info();
  ok(/28 places/.test(line) && /First direction: 7 copies, step 15/.test(line) && /Second direction: 4 copies, step 16\.66/.test(line), 'both counts and steps before Make: ' + line);
  await shot('1-fill-two');
  // over the limit, parallel
  await page.fill('[data-fill="length"]', '1000'); await page.fill('[data-fill="length2"]', '200');
  line = await info();
  ok(/871 copies \(67 × 13\)/.test(line) && /200/.test(line) && await page.isDisabled('[data-fill-make]'), 'more than the limit is refused with the number: ' + line);
  await page.fill('[data-fill="length"]', '100'); await page.fill('[data-fill="length2"]', '60');
  await page.fill('[data-fill="angle2"]', '180');
  ok(/parallel/.test(await info()) && await page.isDisabled('[data-fill-make]'), 'parallel directions refused: ' + await info());
  await page.fill('[data-fill="angle2"]', '90');
  const depth = await pc(() => window.partcraft.undoDepth);
  await page.click('[data-fill-make]'); await built(); await wait(400);
  s = await sk();
  let cs = circlesOf(s), e = span(cs);
  ok(s.patterns.length === 1 && s.patterns[0].count === 7 && s.patterns[0].count2 === 4 && cs.length === 28, 'one linked pattern, 7 × 4 = 28 circles');
  ok(near(e.x1 - e.x0, 100, 1e-9) && near(e.y1 - e.y0, 60, 1e-9) && near(e.x0, c0.x - 5, 1e-9) && near(e.y0, c0.y - 5, 1e-9), `the outer copies end on the lengths: ${(e.x1 - e.x0).toFixed(12)} × ${(e.y1 - e.y0).toFixed(12)}`);
  ok(await pc(() => window.partcraft.undoDepth) === depth + 1, 'one undo step');
  await shot('1-made');
  // the pattern's own panel
  await pc(() => window.partcraft.run('tool-select')); await wait(200);
  await key('Escape');
  await click(c0.x, c0.y + 5); await wait(300);
  ok(await page.isVisible('[data-pattern] [data-pattern-second="count"]'), 'the linked pattern panel shows the second direction');
  await shot('1-panel');
  // the source changes: every copy follows
  const dim = await pc((id) => {   // the typed size is a dimension: change it, as a person would
    const C = window.partcraft, d = C.part.features[0].sketch.constraints.find((k) => k.refs.includes(id) && (k.type === 'diameter' || k.type === 'radius'));
    if (!d) return null;
    C.editor.runTool('size', (k) => { const q = k.constraints.find((x) => x.id === d.id); q.value = q.type === 'diameter' ? 6 : 3; return null; });
    return d.type;
  }, src.id);
  await built(); await wait(300);
  cs = circlesOf(await sk());
  ok(dim && cs.length === 28 && cs.every((c) => near(c.r, 3, 1e-9)), `the source circle's ${dim} made 6 mm: all 28 are 6 mm (${[...new Set(cs.map((c) => +c.r.toFixed(6)))]})`);
  await pc(() => window.partcraft.undoRedo(true)); await built(); await wait(300);
  await pc(() => window.partcraft.undoRedo(true)); await built(); await wait(300);
  s = await sk();
  ok(s.patterns.length === 0 && s.entities.filter((q) => q.type === 'circle').length === 1, 'Undo takes the whole pattern out in one step');
  await pc(() => window.partcraft.undoRedo(false)); await built(); await wait(300);
  // save and open again
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc(async (t) => { const C = window.partcraft; C.exitSketch(); await C.openText(t, 'Fill.partcraft.json'); }, text);
  await built(); await wait(400);
  s = await sk();
  ok(JSON.parse(text).version >= 107 && s.patterns.length === 1 && s.patterns[0].count2 === 4 && circlesOf(s).length === 28, 'saved (file version ' + JSON.parse(text).version + ') and reopened: the grid is kept');
}

// ---- the path's own formula: a quarter arc of radius 10 from (80,10) to (70,0), a line to (40,0), the block's edge up to z = 10
const A = 5 * Math.PI, LINE = 30, L = A + LINE + 10;
const P = (s) => (s <= A ? [70 + 10 * Math.cos(-s / 10), 10 + 10 * Math.sin(-s / 10), 0] : s <= A + LINE ? [70 - (s - A), 0, 0] : [40, 0, s - A - LINE]);
/** Where the centre of the 2 mm cube (1 mm above the path's start) goes: on the upright edge, a turned copy leans along +x. */
const want = (s, follow) => { const p = P(s); return follow && s > A + LINE + 1e-9 ? [p[0] + 1, p[1], p[2]] : [p[0], p[1], p[2] + 1]; };

const centres = () => pc(() => window.partcraft.regen.bodies.map((b) => ({ size: b.bbox.max.map((v, i) => v - b.bbox.min[i]), c: b.bbox.max.map((v, i) => (v + b.bbox.min[i]) / 2) })));
/** Every expected place has a 2 mm cube there. */
async function placed(ss, follow, what) {
  const cubes = (await centres()).filter((b) => Math.max(...b.size) < 3);
  const misses = ss.filter((s) => !cubes.some((b) => want(s, follow).every((v, i) => near(b.c[i], v, 2e-3))));
  ok(cubes.length === ss.length && !misses.length, `${what}: ${cubes.length} cubes at s = ${ss.map((s) => s.toFixed(2)).join(', ')}` + (misses.length ? ' — missing ' + misses.map((s) => s.toFixed(3)).join(', ') + ' got ' + JSON.stringify(cubes.map((b) => b.c.map((v) => +v.toFixed(3)))) : ''));
}
const msg = () => pc(() => { const w = window.partcraft, f = w.part.features.find((x) => x.type === 'pathpattern'); const r = w.regen.results.get(f.id) || {}; return { status: r.status, message: r.message || '' }; });
const curves = () => pc(() => window.partcraft.part.studies?.nurbs?.items || []);
const settle = async () => { await wait(200); await built(); await wait(250); };
const choose = async (label, v) => { await page.getByLabel(label, { exact: true }).selectOption(v); await settle(); };
const type = async (label, v) => { const c = page.getByLabel(label, { exact: true }); await c.fill(String(v)); await c.press('Tab'); await settle(); };
const workspace = async (id) => { await page.selectOption('[data-workspace]', id); await wait(900); };
const clickModel = async (p) => {
  const q = await pc((m) => {
    const v = window.partcraft.view, T = window.partcraft.host.THREE, r = v.canvas.getBoundingClientRect();
    const s = new T.Vector3(...m).project(v.camera);
    return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height];
  }, p);
  await page.mouse.click(q[0], q[1]); await wait(400);
};

async function pathPart() {
  console.log('\n== 2. join curves, then a Path pattern along the joined curve' + (OCCT ? ' (OpenCascade override)' : ' (Exact Solids add-on)'));
  if (!OCCT) {
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
    await h.open();
    await page.waitForFunction(() => window.ccExactSolids && window.ccExactSolids.on, null, { timeout: 60000 }).catch(() => {});
    ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is on');
  }
  const ids = await pc(async () => {
    const C = window.partcraft, part = C.P.newPart('Run'), front = { kind: 'base', name: 'front' };
    const a = C.S.newSketch(); C.S.addRect(a, [0, 0], [40, 30]);
    const s1 = C.P.addFeature(part, 'sketch', { plane: front, sketch: a });
    C.P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = C.S.newSketch(); C.S.addLine(b, [70, 0], [40, 0]);
    const s2 = C.P.addFeature(part, 'sketch', { plane: front, sketch: b });
    const c = C.S.newSketch(); C.S.addArc(c, [70, 10], [70, 0], [80, 10]);
    const s3 = C.P.addFeature(part, 'sketch', { plane: front, sketch: c });
    const d = C.S.newSketch(); C.S.addRect(d, [79, 9], [81, 11]);
    const s4 = C.P.addFeature(part, 'sketch', { plane: front, sketch: d });
    const seed = C.P.addFeature(part, 'extrude', { sketch: s4.id, op: 'new', end: 'blind', depth: 2 });   // its own body: a copy on the block's edge stays apart
    await C.openText(C.P.toJSON(part), 'Run.partcraft.json');
    return { s2: s2.id, s3: s3.id, seed: seed.id };
  });
  await built(); await wait(800);
  ok(await pc(() => !!window.partcraft.regen.exact || !!window.partcraft.regen.bodies?.length), 'the part is built with separate bodies');
  await workspace('surfaces');
  await page.waitForSelector('[data-nurbs-panel]');
  // zoom until the edge to be clicked is well inside the canvas
  const box = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  const inView = () => pc(() => { const v = window.partcraft.view, T = window.partcraft.host.THREE; return [[40, 0, 0], [40, 0, 10], [80, 10, 0]].every((q) => { const s = new T.Vector3(...q).project(v.camera); return Math.abs(s.x) < 0.85 && Math.abs(s.y) < 0.85; }); });
  for (let i = 0; i < 30 && !(await inView()); i++) { await page.mouse.move(box[0], box[1]); await page.mouse.wheel(0, 240); await wait(250); }
  await page.click('[data-nurbs-start="curve.join"]'); await page.waitForSelector('[data-nurbs-cmd="curve.join"]');
  const opts = await page.$$eval('[data-nurbs-sketch-curve] option', (o) => o.map((x) => x.textContent));
  for (const re of [/^Sketch ?2, line/i, /^Sketch ?3, arc/i]) {
    const now = await page.$$eval('[data-nurbs-sketch-curve] option', (o) => o.map((x) => x.textContent));
    const k = now.findIndex((x) => re.test(x));
    if (k >= 0) await page.selectOption('[data-nurbs-sketch-curve]', { index: k }); else ok(false, 'no sketch curve ' + re + ' in ' + opts.join('; '));
    await wait(300);
  }
  await clickModel([40, 0, 5]);
  const picks = await page.$$eval('[data-nurbs-edge-picks] li', (n) => n.map((x) => x.textContent.trim()));
  ok(picks.length === 3, 'two sketch curves and a part edge picked: ' + picks.join('; '));
  await shot('2-picked');
  await page.click('[data-nurbs-run]'); await wait(800);
  const items = await curves();
  ok(items.length === 1, 'one joined curve: ' + (items[0] || {}).name);
  await workspace('design'); await settle();

  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="pathpattern"]'); await settle();
  const fid = await pc(() => window.partcraft.part.features.find((x) => x.type === 'pathpattern').id);
  await page.click(`.pc-tree [data-id="${fid}"]`); await wait(300);
  ok(await pc((id) => window.partcraft.part.features.find((x) => x.id === id).bodies.length === 1, fid), 'the new Path pattern copies the cube\'s body');
  await choose('Surfaces curve', items[0].id);
  let f = await pc((id) => window.partcraft.part.features.find((x) => x.id === id), fid);
  ok(f.path.length === 1 && f.path[0].curve === items[0].id && f.path[0].key, 'the joined curve is the whole path');
  // which end the curve starts at does not matter: Reverse when the seed sits at its far end
  const startsHere = await pc(async () => { const C = await import('/assets/apps/partcraft/dev/nurbs/curve.js'); const c = window.partcraft.part.studies.nurbs.items[0].curve; const e = C.endsOf(c).start; return Math.hypot(e[0] - 80, e[1] - 10, e[2]) < 1e-6; });
  if (!startsHere) { await page.getByLabel('Reverse direction', { exact: true }).check(); await settle(); }
  console.log('    the curve ' + (startsHere ? 'starts' : 'ends') + ' at the seed');
  const eq = [0, L / 3, 2 * L / 3, L];
  await placed(eq, true, 'equal spacing, following the path');
  await shot('2-equal-follow');
  await choose('Orientation', 'fixed');
  await placed(eq, false, 'equal spacing, fixed');
  await type('Count', 5); await choose('Spacing', 'distance'); await type('Distance (mm)', 13);
  await placed([0, 13, 26, 39, 52], false, 'a set distance of 13');
  await choose('Orientation', 'path');
  await placed([0, 13, 26, 39, 52], true, 'a set distance, following');
  await type('Count', 6); await choose('Spacing', 'length'); await type('Length (mm)', 50);
  await placed([0, 10, 20, 30, 40, 50], true, 'over a length of 50');
  await choose('Orientation', 'fixed');
  await placed([0, 10, 20, 30, 40, 50], false, 'over a length, fixed');
  await choose('Orientation', 'path');
  await shot('2-length');

  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc(async (t) => { const C = window.partcraft; await C.openText(C.P.toJSON(C.P.newPart('Empty')), 'Empty.partcraft.json'); await C.built(); await C.openText(t, 'Run.partcraft.json'); }, saved);
  await settle(); await wait(500);
  f = await pc((id) => window.partcraft.part.features.find((x) => x.id === id), fid);
  ok(JSON.parse(saved).version >= 107 && f.path[0].curve === items[0].id, 'saved (file version ' + JSON.parse(saved).version + ') and reopened: the path is kept');
  await placed([0, 10, 20, 30, 40, 50], true, 'after reopening');

  await workspace('surfaces'); await page.waitForSelector('[data-nurbs-panel]');
  await page.click(`[data-nurbs-delete="${items[0].id}"]`); await settle(); await wait(500);
  let m = await msg();
  ok(m.status === 'error' && /missing/.test(m.message), 'the curve deleted in Surfaces: the step says so: ' + m.message);
  await page.click('[data-nurbs-undo]'); await settle(); await wait(500);
  m = await msg();
  ok(m.status === 'ok', 'Undo in Surfaces brings it back and the copies are built again');
  await page.click(`[data-nurbs-delete="${items[0].id}"]`); await settle();
  await workspace('design'); await settle();
  await page.click(`.pc-tree [data-id="${fid}"]`); await wait(300);
  const shown = await page.locator('[data-path-curve] option:checked').textContent();
  m = await msg();
  ok(m.status === 'error' && /missing/.test(shown + m.message) && (await centres()).length >= 1, `back in the part: the step still says what is missing, the list shows "${shown}", no crash`);
  await shot('2-deleted');
}

try {
  if (!OCCT) await fillPart();
  await pathPart();
  const rate = h.problems.filter((x) => /status of 429/.test(x));
  limited = rate.length;
  const rest = h.problems.filter((x) => !/status of 429/.test(x));
  console.log(`    ${limited} rate-limit (429) console lines set aside`);
  ok(rest.length === 0, 'no console errors' + (rest.length ? ': ' + rest.slice(0, 5).join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
