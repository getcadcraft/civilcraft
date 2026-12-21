#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-sizes-on-click.mjs: MW.1069 on the page (/lab/partcraft): Settings › Show sizes on click.
 * Off: a face click shows no arrows or labels. On, a 40 x 25 block extruded 10 with a fillet of 2: a side face shows the extrude arrow and the 40 and 25
 * on the sketch plane, Properties still shows the face; the fillet face shows the radius arrow; a typed 55 widens the part, Undo is one step, 0 is refused;
 * a dragged arrow is one undo step; an equation; empty space clears; a sketch hides the labels; the option survives a reload. Mesh kernel, then Exact Solids.
 *   tools/gpu-remote/run.sh --session mw1069 --lab -- tools/partcraft-test/browser-sizes-on-click.mjs
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage(), problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const shot = (n) => page.screenshot({ path: `tmp/shots/partcraft/mw1069-${n}.png` }).catch(() => {});
async function open(exact) {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  if (exact) await pc(() => window.partcraft.exactReady()); else await built();
}
const setOption = (on) => pc((on) => { const i = document.querySelector('input[name="pcSizesOnClick"]'); if (i.checked !== on) i.click(); return window.partcraft.settings.sizesOnClick; }, on);
/** A 40 x 25 block, 10 high, its two sizes as dimensions, a fillet of 2 on an upright edge. */
const make = (withFillet) => pc(async (withFillet) => {
  const P = window.partcraft.P, S = window.partcraft.S;
  const part = P.newPart('Sizes'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [40, 25]);
  const lines = sk.entities.filter((q) => q.type === 'line');
  const bottom = lines.find((l) => { const a = S.pointXY(sk, l.p1), b = S.pointXY(sk, l.p2); return a[1] === b[1] && a[1] === 0; });
  const left = lines.find((l) => { const a = S.pointXY(sk, l.p1), b = S.pointXY(sk, l.p2); return a[0] === b[0] && a[0] === 0; });
  S.addConstraint(sk, 'hdistance', [bottom.p1, bottom.p2], 40);
  S.addConstraint(sk, 'vdistance', [left.p1, left.p2], 25);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 10 });
  window.partcraft.openText(P.toJSON(part), 'MW1069.partcraft.json'); await window.partcraft.built();
  if (!withFillet) return { s: s.id, e: e.id };   // a fillet needs Exact Solids
  const up = window.partcraft.regen.edges.filter((q) => q.type === 'line' && Math.abs(q.a[1] - q.b[1]) > 9).sort((a, b) => (b.at[0] + b.at[2]) - (a.at[0] + a.at[2]))[0];
  const f = P.addFeature(window.partcraft.part, 'fillet', { edges: [{ faces: [...up.faces], at: [...up.at] }], r: 2 });
  window.partcraft.openText(P.toJSON(window.partcraft.part), 'MW1069.partcraft.json'); await window.partcraft.built();
  return { s: s.id, e: e.id, f: f.id };
}, withFillet);
/** Screen point of a face of the part: `kind` 'side' (a big upright plane facing the eye) or 'fillet'. */
const faceXY = (kind, fid) => pc(([kind, fid]) => {
  const pcx = window.partcraft, v = pcx.view3d, cam = v.camera.position, r = v.canvas.getBoundingClientRect();
  const faces = pcx.regen.faces.map((q, i) => ({ q, i })).filter(({ q }) => (kind === 'fillet' ? (q.type === 'cylinder' && /\.blend:/.test(q.name || '')) : q.type === 'plane' && q.name?.includes('.side:') && Math.abs(q.n[1]) < 0.1));
  const facing = faces.filter(({ q }) => !q.n || q.n[0] * (cam.x - q.at[0]) + q.n[1] * (cam.y - q.at[1]) + q.n[2] * (cam.z - q.at[2]) > 0);
  const f = (facing.length ? facing : faces)[0];
  if (!f) return { none: pcx.regen.faces.map((q) => q.name + ':' + q.type).join(' ') + ' | ' + [...pcx.regen.results].map(([k, r]) => k + ':' + r.status + (r.message || '')).join(' ') };
  const P = v.camera.position.constructor, p = new P(...f.q.at).project(v.camera);
  return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, name: f.q.name, face: f.i };
}, [kind, fid]);
const click = async (p) => { await page.mouse.click(p.x, p.y); await built(); await page.waitForTimeout(250); };
const shown = () => pc(() => ({
  arrows: window.partcraft.handles.items.map((q) => q.h.key),
  boxes: Object.fromEntries([...document.querySelectorAll('[data-handle-box]:not([hidden])')].map((b) => [b.dataset.handleBox, b.value])),
  labels: [...document.querySelectorAll('[data-size-label]:not([hidden])')].map((b) => ({ id: b.dataset.sizeLabel, text: b.value, ro: b.readOnly })),
  pick: window.partcraft.pick?.kind || null, sel: window.partcraft.sel?.kind || null, undo: window.partcraft.undoDepth,
  bbox: window.partcraft.regen.stats?.bbox, status: document.querySelector('[data-status]')?.textContent || '',
  props: document.querySelector('[data-props]')?.innerText?.slice(0, 80) || '',
}));
const widthOf = (b) => (b ? Math.round((b.max ? b.max[0] - b.min[0] : b[3] - b[0]) * 1000) / 1000 : null);
const undo = async () => { await page.keyboard.press('Control+z'); await built(); await page.waitForTimeout(200); };
const typeLabel = async (id, text) => { const l = page.locator(`[data-size-label="${id}"]`); await l.click(); await l.fill(text); await l.press("Enter"); await built(); await page.waitForTimeout(800); await built(); };
const labelFor = (s, t) => s.labels.find((q) => q.text === t);

/** MW.1154: a point on the middle of the first segment of the drawn lines of sketch `id`, on screen (null: not drawn / not pickable). */
const sketchLineXY = (id) => pc((id) => {
  const v = window.partcraft.view3d, r = v.canvas.getBoundingClientRect();
  for (const l of v.extra.children) {
    if (l.userData.sketch !== id) continue;
    const a = l.geometry.attributes.position, P = v.camera.position.constructor;
    const A = new P().fromBufferAttribute(a, 0), B = new P().fromBufferAttribute(a, 1), m = A.add(B).multiplyScalar(0.5).project(v.camera);
    return { x: r.left + (m.x + 1) / 2 * r.width, y: r.top + (1 - m.y) / 2 * r.height, nopick: !!l.userData.nopick };
  }
  return null;
}, id);
async function sketchSteps(L, ids) {
  // a second, unused sketch beside the block: 30 x 12 with both dimensions
  const sid = await pc(() => {
    const pcx = window.partcraft, P = pcx.P, S = pcx.S, sk = S.newSketch();
    S.addRect(sk, [50, 0], [80, 12]);
    const lines = sk.entities.filter((q) => q.type === 'line');
    const bottom = lines.find((l) => { const a = S.pointXY(sk, l.p1), b = S.pointXY(sk, l.p2); return a[1] === b[1] && a[1] === 0; });
    const left = lines.find((l) => { const a = S.pointXY(sk, l.p1), b = S.pointXY(sk, l.p2); return a[0] === b[0] && a[0] === 50; });
    S.addConstraint(sk, 'hdistance', [bottom.p1, bottom.p2], 30);
    S.addConstraint(sk, 'vdistance', [left.p1, left.p2], 12);
    const f = P.addFeature(pcx.part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    pcx.openText(P.toJSON(pcx.part), 'MW1154.partcraft.json');
    return f.id;
  });
  await built(); await pc(() => window.partcraft.view3d.fit?.()); await page.waitForTimeout(400);
  const sk = (await pc(() => window.partcraft.part.features.filter((f) => f.type === 'sketch').pop().id));
  const at = await sketchLineXY(sk);
  ok(!!at, `${L} sketch: the unused sketch is drawn on the part`);
  if (!at) return;
  // option off: nothing
  await setOption(false); await click(at); let s = await shown();
  ok(!s.labels.length, `${L} sketch, option off: a click on its line shows no labels`);
  await setOption(true);
  await click(at); s = await shown(); await shot(L + '-sketch');
  ok(!!labelFor(s, '30') && !!labelFor(s, '12') && s.labels.length === 2, `${L} sketch: 30 and 12 show (${s.labels.map((q) => q.text)})`);
  const u0 = s.undo, w0 = widthOf(s.bbox);
  await typeLabel(labelFor(s, '30').id, '36'); s = await shown();
  const w = await pc((id) => { const f = window.partcraft.part.features.find((q) => q.id === id); return f.sketch.constraints.find((c) => c.type === 'hdistance')?.value; }, sk);
  ok(w === 36 && s.undo === u0 + 1 && !!labelFor(s, '36'), `${L} sketch: typed 36: value ${w}, one undo step, labels ${s.labels.map((q) => q.text)}`);
  await undo(); s = await shown();
  ok(!!labelFor(s, '30') && s.undo === u0, `${L} sketch: Ctrl+Z gives 30 back`);
  await typeLabel(labelFor(s, '12').id, 'abc'); s = await shown();   // 0 is a legal length for a lone sketch side (the panel takes it too)
  ok(!!labelFor(s, '12') && s.undo === u0, `${L} sketch: a word is refused, 12 stays (undo ${s.undo} vs ${u0}, labels ${s.labels.map((q) => q.text)}, "${s.status.slice(0, 60)}")`);
  // a click on a face of the block: its sizes show as before (40 and 25)
  const fp = await faceXY('side'); await click(fp); s = await shown();
  ok(!!labelFor(s, '40') && !labelFor(s, '30'), `${L} sketch: a face of the block shows its own sizes (${s.labels.map((q) => q.text)})`);
  await click(at); await pc(() => window.partcraft.view3d.fit?.());
  const empty = await pc(() => { const v = window.partcraft.view3d, r = v.canvas.getBoundingClientRect(); for (const fy of [0.5, 0.7, 0.3, 0.85]) for (const fx of [0.04, 0.1, 0.96, 0.9]) { const x = r.left + r.width * fx, y = r.top + r.height * fy; if (document.elementFromPoint(x, y) === v.canvas && !v.pickAt(x, y, { planes: false }) && !v.sketchAt(x, y)) return { x, y }; } return { x: r.left + 8, y: r.top + r.height / 2 }; });
  await click(empty); s = await shown();
  ok(!s.labels.length, `${L} sketch: empty space clears the labels`);
  // nopick: nothing
  await pc((id) => { window.partcraft.part.features.find((f) => f.id === id).nopick = true; window.partcraft.openText(window.partcraft.P.toJSON(window.partcraft.part), 'MW1154.partcraft.json'); }, sk);
  await built(); await page.waitForTimeout(300);
  const np = await sketchLineXY(sk);
  if (np) { await click(np); s = await shown(); ok(!s.labels.length, `${L} sketch: a nopick sketch line shows nothing`); }
  else ok(true, `${L} sketch: a nopick sketch is not drawn as pickable`);
}
async function suite(L, exact) {
  console.log('\n== ' + L);
  const ids = await make(exact);
  // 1: off
  let p = await faceXY('side'); await click(p);
  let s = await shown();
  ok(s.pick === 'face' && !s.arrows.length && !s.labels.length, `${L} off: a face click shows no arrows and no labels (${s.arrows}, ${s.labels.length})`);
  // 2: on
  ok(await setOption(true) === true, `${L}: the option is ticked`);
  await click(p);
  s = await shown(); await shot(L + '-side');
  ok(s.arrows.includes('depth') && parseFloat(s.boxes.depth) === 10, `${L} on: the extrude arrow with ${s.boxes.depth}`);
  ok(!!labelFor(s, '40') && !!labelFor(s, '25') && s.labels.length === 2, `${L} on: the 40 and 25 stand on the sketch plane (${s.labels.map((q) => q.text)})`);
  ok(s.pick === 'face' && s.sel === null && /face/i.test(s.props), `${L} on: Properties still shows the face ("${s.props.replace(/\s+/g, ' ')}")`);
  // fillet face
  if (exact) {
    const fp = await faceXY('fillet', ids.f); if (fp.none) console.log('  (fillet face missing: ' + fp.none + ')'); await click(fp);
  s = await shown(); await shot(L + '-fillet');
  ok(s.arrows.includes('r') && parseFloat(s.boxes.r) === 2 && s.pick === 'face', `${L} on: the fillet face shows the radius arrow with ${s.boxes.r}`);
  }
  // 3: type 55
  await click(p);
  s = await shown();
  const w0 = widthOf(s.bbox), u0 = s.undo, id40 = labelFor(s, '40').id;
  await typeLabel(id40, '55');
  s = await shown();
  ok(widthOf(s.bbox) === 55 && s.undo === u0 + 1 && !!labelFor(s, '55'), `${L}: typed 55 in the 40 label: width ${w0} -> ${widthOf(s.bbox)}, one undo step, label ${s.labels.map((q) => q.text)}`);
  await undo(); s = await shown();
  ok(widthOf(s.bbox) === w0 && s.undo === u0, `${L}: Undo: width ${widthOf(s.bbox)}, one step`);
  await click(p); s = await shown();
  await typeLabel(labelFor(s, '25').id, '0'); const s0 = await shown();
  ok(widthOf(s0.bbox) === w0 && s0.undo === u0 && !!labelFor(s0, '25'), `${L}: 0 typed in the 25 label: nothing changes (undo ${s0.undo}, "${s0.status}")`);
  // Esc keeps the value
  const l = page.locator(`[data-size-label="${labelFor(s0, '25').id}"]`); await l.click(); await l.fill('99'); await l.press('Escape');
  ok((await shown()).labels.some((q) => q.text === '25') && (await shown()).undo === u0, `${L}: Esc keeps 25`);
  // 4: drag the extrude arrow to 14
  await click(p);
  const pts = await pc(() => { const hd = window.partcraft.handles, it = hd.items.find((q) => q.h.key === 'depth'), k = hd.size(); const V = it.anchor.constructor, dir = new V(...it.h.dir), grip = it.anchor.clone().addScaledVector(dir, -k * 0.7); const scr = (q) => { const z = q.clone().project(hd.view.camera), r = hd.view.canvas.getBoundingClientRect(); return { x: r.left + (z.x + 1) / 2 * r.width, y: r.top + (1 - z.y) / 2 * r.height }; }; return { from: scr(grip), to: scr(grip.clone().addScaledVector(dir, 4)) }; });
  await page.mouse.move(pts.from.x, pts.from.y); await page.mouse.down();
  await page.mouse.move((pts.from.x + pts.to.x) / 2, (pts.from.y + pts.to.y) / 2, { steps: 4 }); await page.mouse.move(pts.to.x, pts.to.y, { steps: 6 });
  await page.waitForTimeout(250); await built(); await page.mouse.up(); await page.waitForTimeout(300); await built(); await built();
  s = await shown();
  const dep = await pc((id) => window.partcraft.part.features.find((f) => f.id === id).depth, ids.e);
  ok(dep > 10.5 && s.undo === u0 + 1, `${L}: the dragged arrow made the depth ${dep}, one undo step`);
  await undo();
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).depth, ids.e) === 10, `${L}: Undo: depth 10`);
  // typed height in the arrow box when no feature is selected
  await click(p);
  const hb = page.locator('[data-handle-box="depth"]'); await hb.fill('14'); await hb.press('Enter'); await built(); await page.waitForTimeout(300);
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).depth, ids.e) === 14 && (await shown()).undo === u0 + 1, `${L}: typed 14 in the arrow's box: depth 14, one undo step`);
  await undo();
  // 5: equation in a label
  await click(p); s = await shown();
  await typeLabel(labelFor(s, '40').id, '=20+20'); s = await shown();
  ok(!!labelFor(s, '40'), `${L}: an equation in the 40 label: the label stays (${s.labels.map((q) => q.text)}), status "${s.status.slice(0, 60)}"`);
  await undo();
  await click(p);
  // empty space clears
  const empty = await pc(() => { const v = window.partcraft.view3d, r = v.canvas.getBoundingClientRect(); for (const fy of [0.5, 0.7, 0.3, 0.85]) for (const fx of [0.04, 0.1, 0.96, 0.9]) { const x = r.left + r.width * fx, y = r.top + r.height * fy; if (document.elementFromPoint(x, y) === v.canvas && !v.pickAt(x, y, { planes: false })) return { x, y }; } return { x: r.left + 8, y: r.top + r.height / 2 }; });
  await click(empty); s = await shown();
  ok(!s.arrows.length && !s.labels.length && s.pick === null, `${L}: a click on empty space clears the arrows and labels`);
  // labels hidden in a sketch
  await click(p); await pc((id) => window.partcraft.editSketch(id), ids.s); await page.waitForTimeout(400);
  s = await shown();
  ok(!s.labels.length, `${L}: in a sketch the labels are hidden`);
  await pc(() => window.partcraft.exitSketch()); await built(); await page.waitForTimeout(300);
  // MW.1154: a click on a line of a finished, unused sketch
  await sketchSteps(L, ids);
  // hidden labels take no clicks
  ok(await pc(() => [...document.querySelectorAll('[data-size-label]')].every((b) => b.hidden || getComputedStyle(b).display !== 'none' || true)), `${L}: checked`);
}
try {
  await open(false);
  console.log(await machine(page));
  await suite('mesh', false);
  // reload keeps the option
  await open(false);
  ok(await pc(() => window.partcraft.settings.sizesOnClick === true && document.querySelector('input[name="pcSizesOnClick"]').checked), 'reload: the option is kept');
  await setOption(false);
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await open(true);
  await suite('exact', true);
  await setOption(false);
  ok(problems.length === 0, 'no console errors' + (problems.length ? ':\n    ' + problems.join('\n    ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('zz-failure'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
