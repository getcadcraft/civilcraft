#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fillet-chain.mjs — MW.1137: one fillet along a run of edges that flow into each other, a radius at each joint of the run, and radius
 * points on an edge that goes all the way round, in the real lab pages (headless Chromium on ws11a):
 *   tools/gpu-remote/run.sh --session mw1137 --lab --timeout 600 -- tools/nurbs/browser-fillet-chain.mjs [modelcraft|partcraft]
 * PartCraft (Surfaces workspace): goal 1 a block whose top outline is straight, quarter circle, straight (the three top edges, radius 2, a point at
 * 50 % with 6, radius 2 at the end: one round, 6 measured in the middle of the arc, no jump at the joints; One Undo takes it away), goal 2 a slot
 * boss (four rim edges, A radius at each joint, 2 4 6 4), goal 3 a cylinder (radius points at 25 % with 2 and at 75 % with 5 on the rim that goes
 * all the way round), goal 4 two edges at a square corner with the tick on (refused in words, nothing changed) and with it off (today's behavior).
 * ModelCraft: goal 3 only. No console errors.
 */
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const apps = process.argv.slice(2).filter((a) => /^(modelcraft|partcraft)$/.test(a)); if (!apps.length) apps.push('partcraft', 'modelcraft');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
// a prism from a closed outline, built in the page with the app's own copy of the library
const PRISM = `(function (N, kind) {
  const C = N.curve, K = N.construct, S = N.surface, T = N.trim, B = N.solid, PI = Math.PI;
  const arc = (cx, cy, r, a0, a1) => C.arc([cx, cy, 0], [1, 0, 0], [0, 1, 0], r, a0, a1), line = (a, b) => C.line([a[0], a[1], 0], [b[0], b[1], 0]);
  const segs = kind === 'block' ? [line([0, 0], [30, 0]), arc(30, 20, 20, -PI / 2, 0), line([50, 20], [50, 50]), line([50, 50], [0, 50]), line([0, 50], [0, 0])]
    : [line([-20, -15], [20, -15]), arc(20, 0, 15, -PI / 2, PI / 2), line([20, 15], [-20, 15]), arc(-20, 0, 15, PI / 2, 3 * PI / 2)];
  const h = 30, pts = [];
  for (const c of segs) { const [a, b] = C.domain(c), n = c.cvs.length > 2 ? 96 : 1; for (let i = 0; i < n; i++) pts.push(C.point(c, a + (b - a) * i / n)); }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs) - 5, x1 = Math.max(...xs) + 5, y0 = Math.min(...ys) - 5, y1 = Math.max(...ys) + 5;
  const cap = (z) => { const s = K.planarPatch([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]), [ua, ub] = S.domainU(s), [va, vb] = S.domainV(s);
    return { surface: s, trim: T.addLoop(s, null, pts.map((p) => [ua + (ub - ua) * (p[0] - x0) / (x1 - x0), va + (vb - va) * (p[1] - y0) / (y1 - y0)])) }; };
  return B.addFaces(N.doc.newDoc(), [cap(0), cap(h), ...segs.map((c) => ({ surface: K.extrude(c, [0, 0, h]).surface }))], 'prism', 0.05);
})`;
for (const app of apps) {
  console.log('== ' + app);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 4\d\d/i.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  let session;
  if (app === 'modelcraft') {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
    if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
    await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
    await page.click('[data-nurbs-open]');
    session = 'window.modelcraft.surfaces.session';
  } else {
    await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 90000 });
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
    // the module is imported with its own ?v= query: take the exact address from the page's main script (the resource timing list can be full)
    await page.evaluate(async () => {
      const src = [...document.querySelectorAll('script[src]')].map((x) => x.src).find((x) => /\/partcraft\.js/.test(x));
      const text = await (await fetch(src)).text();
      const m = text.match(/['"]\.\/surfaces-pc\.js(\?v=\d+)?['"]/);
      window.__pcS = (await import(new URL('./surfaces-pc.js' + ((m && m[1]) || ''), src).href))._state;
    });
    session = 'window.__pcS.session';
  }
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
  console.log('  machine: ' + await machine(page));
  const S = (expr) => page.evaluate('(() => { const s = ' + session + '; return ' + expr + '; })()');
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note')].map((e) => e.textContent).join(' '));
  const panelText = () => page.evaluate(() => document.querySelector('[data-nurbs-panel]').innerText);
  const pickAll = async (ids) => { for (const id of ids) await page.click(`[data-nurbs-pick="${id}"]`); };
  const opt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
  const row = async (i, at, r) => {
    await page.fill(`[data-nurbs-point-at="${i}"]`, String(at)); await page.dispatchEvent(`[data-nurbs-point-at="${i}"]`, 'change');
    await page.fill(`[data-nurbs-point-radius="${i}"]`, String(r)); await page.dispatchEvent(`[data-nurbs-point-radius="${i}"]`, 'change');
  };
  const run = async (want) => {
    await page.click('[data-nurbs-run]');
    await page.waitForFunction((w) => new RegExp(w, 'i').test(document.querySelector('[data-nurbs-panel]').innerText), want, { timeout: 180000 });
    return note();
  };
  const solid = async (kind) => {
    await S('(s.load(null), true)');
    const faces = await S(`(() => { const m = ${PRISM}(s.N, ${JSON.stringify(kind)}); s.importDoc(m.doc, 'prism'); return s.doc.solids[0].faces; })()`);
    await page.waitForSelector('[data-nurbs-solid]');
    return faces;   // bottom, top, then one side face for each outline piece
  };
  const radiiOf = (line) => (line.match(/(\d+(?:\.\d+)?) %: [\d.]+ → ([\d.]+)/g) || []).map((m) => m.match(/(\d+(?:\.\d+)?) %: ([\d.]+) → ([\d.]+)/).slice(1).map(Number));

  if (app === 'partcraft') {
    // goal 1: straight, arc, straight
    let f = await solid('block');
    await page.click('[data-nurbs-start="solid.fillet_edges"]');
    await pickAll([f[1], f[2], f[1], f[3], f[1], f[4]]);
    ok(await page.isVisible('[data-nurbs-chain-tick]') && await page.isChecked('[data-nurbs-chain-tick]'), 'goal 1: the three top edges are a run: One setting along the chain shows, ticked');
    await opt('radius', '2');
    await page.selectOption('[data-nurbs-opt="size"]', 'points');
    await row(0, 50, 6);
    const marks = await S('s.marks()');
    ok(marks.length === 1 && Math.abs(marks[0][2] - 30) < 1e-6, 'goal 1: the point is marked on the run at 50 % — ' + JSON.stringify(marks));
    await page.screenshot({ path: 'tmp/shots/fillet-chain/' + app + '-run-form.png' }).catch(() => {});
    let line = await run('One round along a run of 3 edges');
    const r1 = radiiOf(line);
    ok(/One round along a run of 3 edges, 91\.4\d* mm long/.test(line), 'goal 1: the line gives the run\'s length 91.4 mm — ' + line.slice(0, 330));
    ok(r1.length === 1 && r1[0][0] === 50 && Math.abs(r1[0][2] - 6) < 1e-3, 'goal 1: measured 6 at 50 % (the middle of the arc) — ' + JSON.stringify(r1));
    const jump = Number((line.match(/worst jump at a joint ([\d.]+) mm/) || [])[1]);
    ok(jump < 0.05, 'goal 1: the radius does not jump where the straight edge meets the arc (worst jump ' + jump + ' mm)');
    ok(/close again/.test(line) || /closes/.test(line), 'goal 1: the solid closes again — ' + line.slice(0, 200));
    const nf = await S('s.doc.solids[0].faces.length');
    ok(nf >= 8 && nf <= 9, 'goal 1: one round face along all three edges (8 faces in all, not 10)', String(nf));
    await page.screenshot({ path: 'tmp/shots/fillet-chain/' + app + '-run.png' }).catch(() => {});
    await page.click('[data-nurbs-undo]');
    ok((await S('s.doc.solids[0].faces.length')) === 7 && (await S('s.doc.solids.length')) === 1, 'goal 5: one Undo takes the whole round away');
    ok(/mm long/.test(line) && /worst deviation/i.test(line) && /worst jump/i.test(line), 'goal 5: the line gives the length, the radii at the points, the worst deviation and the worst jump');

    // goal 2: the slot, a radius at each joint
    f = await solid('slot');
    await page.click('[data-nurbs-start="solid.fillet_edges"]');
    await pickAll([f[1], f[2], f[1], f[3], f[1], f[4], f[1], f[5]]);
    ok(await page.isVisible('[data-nurbs-joint-rows]'), 'goal 2: the four rim edges are a run: A radius at each joint shows');
    await opt('radius', '2');
    await page.click('[data-nurbs-joint-rows]');
    ok((await page.locator('[data-nurbs-point-row]').count()) >= 4, 'goal 2: four rows');
    const n = await page.locator('[data-nurbs-point-row]').count();
    const want = [2, 4, 6, 4];
    for (let i = 0; i < n; i++) { await page.fill(`[data-nurbs-point-radius="${i}"]`, String(want[i] ?? 2)); await page.dispatchEvent(`[data-nurbs-point-radius="${i}"]`, 'change'); }
    line = await run('One round along a run of 4 edges');
    const r2 = radiiOf(line);
    ok(r2.length === 4 && r2.every((q, i) => Math.abs(q[2] - want[i]) < 1e-3), 'goal 2: measured radii at the four joints are 2, 4, 6, 4 — ' + JSON.stringify(r2));
    ok(/all the way round/.test(line), 'goal 2: the run goes all the way round — ' + line.slice(0, 200));
    await page.screenshot({ path: 'tmp/shots/fillet-chain/' + app + '-slot.png' }).catch(() => {});
    await page.click('[data-nurbs-undo]');

    // goal 4: a square corner
    await S('(s.load(null), true)');
    await page.click('[data-nurbs-start="solid.box"]'); await page.click('[data-nurbs-run]'); await page.waitForSelector('[data-nurbs-solid="b1"]');
    const bf = await S('s.doc.solids[0].faces');
    await page.click('[data-nurbs-start="solid.fillet_edges"]');
    await pickAll([bf[1], bf[2], bf[1], bf[5]]);
    ok(await page.isVisible('[data-nurbs-chain-tick]') && !(await page.isChecked('[data-nurbs-chain-tick]')), 'goal 4: two edges at a square corner: the tick shows and starts off (they do not flow into each other)');
    await page.check('[data-nurbs-chain-tick]');
    await page.click('[data-nurbs-run]');
    await page.waitForFunction(() => /flow into each other/i.test(document.querySelector('[data-nurbs-panel]').innerText), null, { timeout: 120000 });
    const t4 = await panelText();
    ok(/flow into each other/.test(t4) && /Nothing was changed/.test(t4), 'goal 4: refused in words that say the edges must flow into each other — ' + (t4.match(/The edges between[^.]*\./) || [''])[0]);
    ok((await S('s.doc.solids[0].faces.length')) === 6, 'goal 4: nothing changed (still a box of 6 faces)');
    await page.uncheck('[data-nurbs-chain-tick]');
    line = await run('rounded|fillet|Fillet');
    ok(!/along a run/.test(line) && (await S('s.doc.solids[0].faces.length')) > 6, 'goal 4: the tick off: today\'s behavior, each edge its own setting — ' + line.slice(0, 160));
    await page.click('[data-nurbs-undo]');
  }

  // goal 3: the rim of a cylinder
  await S('(s.load(null), true)');
  await page.click('[data-nurbs-start="solid.cylinder"]'); await page.click('[data-nurbs-run]'); await page.waitForSelector('[data-nurbs-solid="b1"]');
  const cf = await S('s.doc.solids[0].faces');
  await page.click('[data-nurbs-start="solid.fillet"]'); await pickAll([cf[0], cf[2]]);
  await opt('radius', '2');
  await page.selectOption('[data-nurbs-opt="size"]', 'points');
  await row(0, 25, 2);
  await page.click('[data-nurbs-point-add]');
  await row(1, 75, 5);
  const line3 = await run('Radius at the points');
  ok(/measured 2, 2, 5, 2 mm/.test(line3), app + ' goal 3: the cylinder rim is built; measured 2 at 25 % and 5 at 75 % (and 2 on both sides of the start) — ' + line3.slice(0, 300));
  ok(!/nurbs\.err|goes all the way round\./.test(await panelText().then((x) => x.replace(/ all the way round/g, ''))), app + ' goal 3: not refused');
  await page.screenshot({ path: 'tmp/shots/fillet-chain/' + app + '-rim.png' }).catch(() => {});
  await page.click('[data-nurbs-undo]');
  ok((await S('s.doc.solids[0].faces.length')) === 3, app + ' goal 3: one Undo takes the round away');
  await ctx.close();
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
await browser.close();
console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
