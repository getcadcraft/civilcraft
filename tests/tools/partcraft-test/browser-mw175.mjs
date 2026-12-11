#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw175.mjs — MW.175 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, Exact Solids add-on):
 * three bodies, one inside another. See-through, not pickable (a real click reaches the inner face), triangles (more with finer
 * curves), stepping with N / Shift+N / H / Escape, save and open, STL unchanged, undo one switch at a time; a one-body part with the
 * default kernel shows the three for the whole part; H while stepping in the Feature-based key style.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw175.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, statusText } = h;
const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
const wait = (ms = 200) => page.waitForTimeout(ms);
const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const pickedBody = () => pc(() => { const w = window.partcraft, k = w.host?.pick ?? null; return k; });
const look = () => pc(() => { const v = window.partcraft.view, r = window.partcraft.regen; return { clear: (v.clearParts || []).map((m) => ({ o: m.userData.seeThrough, tris: m.geometry.index.count / 3, depthWrite: m.material.depthWrite, side: m.material.side })), wire: v.wireLines?.userData.wire || 0, pickTris: v.pickTri ? v.pickTri.length : null, drawn: v.visTri ? v.visTri.length : r.mesh.indices.length / 3, all: r.mesh.indices.length / 3, edgeVerts: v.edges.geometry.attributes.position.count, info: window.partcraft.part.bodyInfo || null, focus: window.partcraft.bodyFocus }; });
/** The body a click at world point p lands on (a real mouse click, then the face the app picked). */
const clickBody = async (p) => {
  await page.keyboard.press('Escape'); await wait(80);
  const [x, y] = await screenOf(p);
  await page.mouse.click(x, y); await wait(250);
  return pc(([x, y]) => { const w = window.partcraft, hit = w.view.pickAt(x, y); return hit && hit.kind === 'face' ? { body: w.regen.faceBody?.[hit.face] ?? 'whole', z: +hit.point[2].toFixed(3) } : hit ? { body: hit.kind } : null; }, [x, y]);
};
const faceRows = () => page.evaluate(() => [...document.querySelectorAll('[data-props] dl dd, [data-props] .pc-dl dd')].map((e) => e.textContent).join(' | '));
const partPanel = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await wait(80); } };
const stl = () => pc(() => { const b = new Uint8Array(window.partcraft.exportBytes('stl')); let x = 2166136261; for (let i = 80; i < b.length; i++) x = Math.imul(x ^ b[i], 16777619) >>> 0; return b.length + ':' + x; });
const undoDepth = () => pc(() => window.partcraft.hist.undoStack.length);
const see = async (id, v) => { const c = page.locator(`[data-props] [data-body-see-num="${id}"]`); await c.fill(String(v)); await c.press('Enter'); await wait(); };
const box = async (data, id, on = true) => { const c = page.locator(`[data-props] [data-body-${data}="${id}"]`); await (on ? c.check() : c.uncheck()); await wait(); };
const press = async (k) => { await pc(() => document.activeElement?.blur?.()); await page.keyboard.press(k); await wait(); };
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'MW175.partcraft.json'), text); await built(); await wait(300); };

try {
  await setAddon(true);
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids, null, { timeout: 30000 }).catch(() => {});   // add-ons load after the page
  ok(await pc(() => !!window.ccExactSolids), 'Exact Solids is on');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Three bodies');
    const add = (draw, depth, extra = {}) => { const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, depth, ...extra }); };
    const a = add((sk) => S.addRect(sk, [0, 0], [80, 60]), 40);
    const b = add((sk) => S.addCircle(sk, [40, 30], 14), 20, { op: 'new' });
    const c = add((sk) => S.addRect(sk, [100, 0], [130, 30]), 20, { op: 'new' });
    part.bodyInfo = { [a.id]: { name: 'Cover' }, [b.id]: { name: 'Core' }, [c.id]: { name: 'Block' } };
    return JSON.stringify(part);
  });
  await open(json);
  const ids = await pc(() => window.partcraft.regen.bodies.map((b) => b.id));
  const [A, B, C] = ids;
  ok(ids.length === 3, `three bodies built (${ids.join(', ')}), one inside another`);
  await pc(() => window.partcraft.run('view-front')); await wait(500);
  await partPanel();
  const plain = await stl();
  let l = await look();
  ok(!l.clear.length && !l.wire && l.pickTris === null && l.drawn === l.all, 'nothing set: the part is drawn as before');
  ok(await page.locator('[data-props] [data-body-look]').count() === 3, 'each body row has See-through, Not pickable and Triangles');
  let c = await clickBody([40, 30, 40]);
  ok(c && c.body === A && c.z === 40, `before: a click in the middle lands on the cover (${JSON.stringify(c)})`);
  await partPanel();
  await shot('mw175-0-solid');

  console.log('\n== 1. see-through');
  let u0 = await undoDepth();
  await see(A, 30);
  await page.mouse.move(5, 5); await wait(200);
  l = await look();
  ok(l.info[A].opacity === 0.7 && l.clear.length === 1 && l.clear[0].o === 0.7 && l.clear[0].depthWrite === false && l.clear[0].side === 2 && l.clear[0].tris === 12 && l.drawn === l.all - 12, `30 % on the cover: its 12 triangles drawn see-through, both sides, no depth writing (${JSON.stringify(l.clear)})`);
  ok((await undoDepth()) === u0 + 1, 'one undo step');
  await shot('mw175-1-see30');
  const rng = page.locator(`[data-props] [data-body-see="${A}"]`);
  await rng.focus(); await page.keyboard.press('ArrowRight'); await wait(); await page.keyboard.press('ArrowRight'); await wait();
  l = await look();
  ok(l.info[A].opacity === 0.6 && await pc((a) => document.activeElement?.dataset.bodySee === a, A), `the slider works from the keyboard and keeps the focus (opacity ${l.info[A].opacity})`);
  await see(A, 70);
  await shot('mw175-1-see70');
  c = await clickBody([40, 30, 40]);
  ok(c && c.body === A, 'a see-through body is still picked');
  await partPanel();

  console.log('\n== 2. not pickable');
  await box('nopick', A);
  c = await clickBody([40, 30, 40]);
  ok(c && c.body === B && c.z === 20, `Not pickable on the cover: the click selects the inner body's face behind it (${JSON.stringify(c)})`);
  const picked = await page.evaluate(() => document.querySelector('[data-props]').textContent);
  await shot('mw175-2-picked-inner');
  ok(/Core|Face|face/.test(picked), 'the right panel shows the picked face');
  await partPanel();

  console.log('\n== 3. triangles');
  await box('wire', B);
  l = await look();
  const coarse = l.wire;
  ok(coarse > 20 && l.info[B].wire === true, `Triangles on the round body: ${coarse} triangle edges drawn`);
  await shot('mw175-3-triangles');
  const res = await pc(() => window.partcraft.part.resolution);
  await page.locator('[data-props] select').filter({ has: page.locator('option[value="256"]') }).selectOption('256'); await built(); await wait(500);
  l = await look();
  ok(l.wire === coarse && l.clear.length === 1, `after a rebuild the triangles and see-through are still shown (${l.wire} edges; Exact Solids sets its own fineness, Curves is for the default kernel)`);
  const oneLine = await page.evaluate(() => [...document.querySelectorAll('[data-props] [data-body-row]')].every((li) => { const y = [...li.querySelectorAll('[data-body-hide], [data-body-export]')].map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }); return Math.max(...y) - Math.min(...y) < 8; }));
  ok(oneLine, 'each row: the name, then volume, Hide and Export on one line, then the switches');
  await page.mouse.move(5, 5); await wait(200); await shot('mw175-3-rows');

  console.log('\n== 4. step with N, hide with H, Escape');
  await partPanel();
  const said = [];
  for (let i = 0; i < 3; i++) {
    await press('n');
    l = await look();
    said.push(await statusText());
    ok(l.focus === ids[i] && l.clear.length === 1 && l.clear[0].o === 0.12 && l.pickTris < l.all, `N ${i + 1}: ${said[i]} — the others faded and not pickable`);
    await shot('mw175-4-step' + (i + 1));
  }
  ok(said[0] === 'Body 1 of 3: Cover' && said[1] === 'Body 2 of 3: Core' && said[2] === 'Body 3 of 3: Block', 'the status line names each: ' + said.join(' / '));
  await press('Shift+N');
  ok((await statusText()) === 'Body 2 of 3: Core', 'Shift+N goes back: ' + await statusText());
  const beforeStep = await pc(() => JSON.stringify(window.partcraft.part));
  u0 = await undoDepth();
  await press('n');
  ok(beforeStep === await pc(() => JSON.stringify(window.partcraft.part)) && u0 === await undoDepth(), 'stepping changes nothing in the part and adds no undo step');
  await press('h');
  l = await look();
  const after = await statusText();
  ok(l.info[C].hidden === true && l.focus === A && /Block is hidden\. Body 1 of 2: Cover/.test(after), `H hides the one in focus and stepping goes on over two ("${after}")`);
  await press('n'); ok((await statusText()) === 'Body 2 of 2: Core', 'N: ' + await statusText());
  await press('n'); ok((await statusText()) === 'Body 1 of 2: Cover', 'N skips the hidden one: ' + await statusText());
  await shot('mw175-4-after-hide');
  await press('Escape');
  l = await look();
  ok(l.focus === null && l.info[C].hidden === true && l.clear.length === 1 && l.clear[0].o === 0.3 && l.wire > 0, `Escape puts the view back, the body stays hidden (${JSON.stringify(l.clear)})`);
  await press('n'); await page.locator('.pc-tools [data-cmd="sketch"]').click(); await wait(300);
  l = await look();
  ok(l.focus === null && l.clear.length === 1 && l.clear[0].o === 0.3, 'starting a tool (Sketch) ends stepping');
  await press('Escape'); await partPanel();
  await page.locator('[data-props] [data-step-hidden]').check(); await wait();
  await press('Shift+N');
  ok((await statusText()) === 'Body 3 of 3: Block (hidden)', '"Also step through hidden bodies": ' + await statusText());
  await press('h');
  ok(/Block is shown\. Body 3 of 3: Block/.test(await statusText()), 'H shows it again: ' + await statusText());
  await press('h'); await press('Escape'); await partPanel();
  await page.locator('[data-props] [data-step-hidden]').uncheck(); await wait();

  console.log('\n== 5. save, open, STL');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.ccExactSolids, null, { timeout: 30000 });
  await built(); await open(saved);
  l = await look();
  ok(l.info[A].opacity === 0.3 && l.info[A].nopick === true && l.info[B].wire === true && l.clear[0]?.o === 0.3 && l.wire > 0, 'after a reload and opening the saved file: see-through, not pickable and triangles kept');
  await partPanel();
  await page.locator('[data-props] select').filter({ has: page.locator('option[value="256"]') }).selectOption(String(res)); await built(); await wait(400);
  ok((await stl()) === plain, `STL is the same file as before the switches (${plain})`);

  console.log('\n== 6. undo, reset, one body');
  await partPanel();
  await see(A, 0); await box('nopick', A, false); await box('wire', B, false);
  l = await look();
  ok(!l.clear.length && !l.wire && l.pickTris === null, 'all three off again');
  await box('wire', A); await box('nopick', A); await see(A, 50);
  const step = async () => { await pc(() => window.partcraft.undoRedo(true)); await built(); await wait(300); return (await look()).info?.[A] || {}; };
  let e = await step(); ok(e.opacity === undefined && e.nopick && e.wire, 'Undo 1: see-through back, the others stay');
  e = await step(); ok(!e.nopick && e.wire, 'Undo 2: not pickable back');
  e = await step(); ok(!e.wire, 'Undo 3: triangles back');
  await partPanel(); await box('wire', A); await box('nopick', B);
  await page.locator('[data-props] [data-body-reset-look]').click(); await wait();
  l = await look();
  ok(!l.clear.length && !l.wire && l.pickTris === null && await page.locator('[data-props] [data-body-reset-look]').count() === 0 && l.info[C].hidden === true, 'Reset display takes them all off and leaves names and Hide');

  await setAddon(false);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await built();
  const one = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('One body'), sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    return JSON.stringify(part);
  });
  await open(one); await pc(() => window.partcraft.run('view-front')); await wait(500); await partPanel();
  ok(await page.locator('[data-props] [data-part-look] [data-body-look="f0"]').count() === 1, 'a one-body part on the default kernel shows the three for the whole part');
  const plain1 = await stl();
  await see('f0', 60); await box('wire', 'f0');
  l = await look();
  ok(l.clear.length === 1 && l.clear[0].o === 0.4 && l.clear[0].tris === l.all && l.drawn === 0 && l.wire > 0, `whole part see-through with triangles (${l.wire} edges)`);
  await shot('mw175-6-one-body');
  c = await clickBody([20, 15, 10]); ok(c && c.body === 'whole', `still picked (${JSON.stringify(c)})`);
  await partPanel(); await box('nopick', 'f0');
  c = await clickBody([20, 15, 10]); ok(!c || (c.body !== 'whole' && c.body !== 'edge'), `not pickable: the click goes through the part (${JSON.stringify(c)})`);
  ok((await stl()) === plain1, 'STL unchanged');
  const round = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Round'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 20);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    return JSON.stringify(part);
  });
  await open(round); await partPanel(); await box('wire', 'f0');
  const n64 = (await look()).wire;
  await page.locator('[data-props] select').filter({ has: page.locator('option[value="256"]') }).selectOption('256'); await built(); await wait(500);
  const n256 = (await look()).wire;
  ok(n64 > 0 && n256 > n64, `default kernel, a round part: ${n64} triangle edges at Normal curves, ${n256} at Very fine`);
  await page.mouse.move(5, 5); await pc(() => window.partcraft.run('view-iso')); await wait(500); await shot('mw175-6-round-fine');
  await press('n'); ok(/two or more bodies/.test(await statusText()), 'N on one body says why: ' + await statusText());

  console.log('\n== H while stepping in the Feature-based key style');
  await setAddon(true);
  await pc(() => localStorage.setItem('partcraft.input', JSON.stringify({ style: 'feature', custom: [], tab: 0 })));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.ccExactSolids, null, { timeout: 30000 });
  await built(); await open(json); await partPanel(); await wait(500);
  const n0 = await pc(() => window.partcraft.part.features.length);
  await press('n'); await press('h');
  l = await look();
  ok(l.info[A].hidden === true && (await pc(() => window.partcraft.part.features.length)) === n0, `H hid the body in focus and added no Hole (${await statusText()})`);
  await pc(() => localStorage.removeItem('partcraft.input'));
  await setAddon(false);

  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
