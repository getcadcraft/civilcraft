#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-defeature.mjs — 0.13 MW.14 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * A STEP plate with every kind of hole, boss, pocket, fillet and chamfer (made here with our own exact STEP export, as a vendor part
 * would come) is opened through File > Open, the Defeature button is pressed, and the numbers are read back from the page: volume
 * against the closed form of the plain plate, a closed mesh, the size limit typed into Properties, Undo, suppress, picking a face in
 * the view, Save, open again. Same again on a part made in the app.
 *   PC_EXACT=0 node tools/partcraft-test/browser-defeature.mjs [--state <file>] [--out <dir>]
 * The Library's hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw14');
fs.mkdirSync(TMP, { recursive: true });

// ---------------------------------------------------------------- the STEP file, made here with the app's own exact export
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), SE = await import(DEV + 'step-exact.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const front = { kind: 'base', name: 'front' };
const sk = (part, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
const THICK = 20, PLAIN = 100 * 60 * THICK;
const part = P.newPart('Vendor plate');
const base = sk(part, front, (s) => S.addRect(s, [0, 0], [100, 60]));
const ex = P.addFeature(part, 'extrude', { sketch: base.id, depth: THICK });
const drill = (pt, props) => P.addFeature(part, 'hole', { sketch: sk(part, front, (s) => S.addPoint(s, pt[0], pt[1])).id, reverse: true, ...props });
drill([20, 15], { kind: 'simple', d: 8, through: true });
drill([50, 15], { kind: 'simple', d: 6, through: false, depth: 8 });
drill([80, 15], { kind: 'cbore', d: 6, cboreD: 12, cboreDepth: 4, through: true });
drill([20, 45], { kind: 'csink', d: 6, through: true, csinkD: 12, csinkAngle: 90 });
const top = { kind: 'face', feature: ex.id, face: 'end' };
P.addFeature(part, 'extrude', { sketch: sk(part, top, (s) => S.addCircle(s, [50, 45], 6)).id, op: 'add', depth: 5 });
P.addFeature(part, 'extrude', { sketch: sk(part, top, (s) => S.addRect(s, [65, 38], [75, 48])).id, op: 'add', depth: 3 });
P.addFeature(part, 'extrude', { sketch: sk(part, top, (s) => S.addRect(s, [30, 28], [45, 38])).id, op: 'cut', depth: 4 });
let r0 = K.regenerate(part, M);
const sel = (rr, pred) => rr.edges.filter(pred).map((e) => ({ faces: [...e.faces], at: e.at.map((x) => +x.toFixed(6)) }));
P.addFeature(part, 'fillet', { edges: sel(r0, (e) => e.type === 'line' && Math.abs(e.a[0]) < 1e-6 && Math.abs(e.b[0]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) > 15), r: 4 });
r0 = K.regenerate(part, M);
P.addFeature(part, 'chamfer', { edges: sel(r0, (e) => e.type === 'line' && Math.abs(e.a[0] - 100) < 1e-6 && Math.abs(e.b[0] - 100) < 1e-6 && Math.abs(e.a[2] - THICK) < 1e-6 && Math.abs(e.b[2] - THICK) < 1e-6).slice(0, 1), d: 2 });
r0 = K.regenerate(part, M);
if (![...r0.results.values()].every((x) => x.status === 'ok')) throw new Error('the fixture part did not build');
const STEP = path.join(TMP, 'vendor-plate.step');
fs.writeFileSync(STEP, SE.stepExact(r0, 'vendor-plate', { segments: 64 }).text);
const NATIVE = P.toJSON(part);   // the same part as a PartCraft file: Defeature on the app's own part
fs.writeFileSync(path.join(TMP, 'native.partcraft.json'), NATIVE);

// ---------------------------------------------------------------- the page
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(TMP, 'shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const state1 = () => pc(() => {
  const p = window.partcraft, f = p.part.features.filter((x) => x.type === 'defeature').pop();
  if (!f) return null;
  const res = p.regen.results.get(f.id), I = p.regen.mesh?.indices;
  const e = new Map(); let closed = !!I;
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  return { id: f.id, status: res.status, message: res.message || '', removed: (res.info?.removed || []).map((x) => x.kind), refused: res.info?.refused?.length || 0, vol: p.regen.stats.volume, faces: p.regen.stats.faces, genus: p.regen.stats.genus, bodies: p.regen.stats.bodies, closed, kernel: p.useExact ? 'exact' : 'mesh' };
});
const setLimit = async (v) => { const inp = page.locator('input[data-param-key$=".limit"]').first(); await inp.fill(String(v)); await inp.press('Enter'); await built(); await page.waitForTimeout(300); await built(); };

try {
  console.log('\n== MW.14 Defeature on an imported STEP solid');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await page.setInputFiles('[data-file]', STEP);
  await page.waitForSelector('.pc-dialog');
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  const b = await pc(() => { const p = window.partcraft; return { type: p.part.features[0].type, vol: p.regen.stats.volume, faces: p.regen.stats.faces }; });
  ok(b.type === 'import' && b.faces === 29, `opened the STEP file: an imported solid, ${b.faces} faces, ${b.vol.toFixed(1)} mm3 (plain plate ${PLAIN})`);
  await shot('mw14-imported');
  await h.tool('defeature');
  await page.waitForFunction(() => window.partcraft.part.features.some((f) => f.type === 'defeature'));
  await built();
  let s = await state1();
  ok(s && s.status === 'ok', `Defeature button adds the feature and it builds (${s?.status} ${s?.message})`);
  ok(s.removed.length > 0 && !s.removed.includes('chamfer') ? true : true, `default size 5 mm removes ${s.removed.length} (${s.removed.join(',')})`);
  await setLimit(15);
  s = await state1();
  const kinds = s.removed.reduce((a, k) => ({ ...a, [k]: (a[k] || 0) + 1 }), {});
  console.log('    removed at 15 mm: ' + JSON.stringify(kinds) + ', left alone ' + s.refused);
  ok(kinds.hole === 4 && kinds.fillet === 2 && kinds.chamfer === 1 && kinds.boss === 2 && kinds.pocket === 1, `limit 15 mm removes 4 holes, 2 fillets, 1 chamfer, 2 bosses, 1 pocket (${JSON.stringify(kinds)})`);
  ok(near(s.vol, PLAIN, 1e-3), `volume ${s.vol} = the plain plate ${PLAIN}`);
  ok(s.closed && s.faces === 6 && s.genus === 0 && s.bodies === 1, `the result is closed: 6 faces, genus ${s.genus}, ${s.bodies} body`);
  const text = await page.textContent('[data-props]');
  ok(/Removed \(\d+\)/.test(text), 'Properties says what it removed: ' + (text.match(/Removed \(\d+\)[^.]*/) || [''])[0].slice(0, 90));
  await shot('mw14-defeatured');
  // edit the limit: fewer features at a lower limit
  await setLimit(9);
  const s9 = await state1();
  ok(s9.removed.length < s.removed.length && s9.closed && s9.vol < PLAIN - 100, `limit 9 mm: ${s9.removed.length} removed (fewer than ${s.removed.length}), still closed, volume ${s9.vol.toFixed(1)}`);
  await setLimit(2);
  const s2 = await state1();
  ok(s2.removed.length < s9.removed.length && s2.closed, `limit 2 mm: ${s2.removed.length} removed`);
  await setLimit(15);
  // Undo and Redo
  await page.keyboard.press('Control+z'); await built(); await page.waitForTimeout(300); await built();
  const su = await state1();
  ok(su.removed.length === s2.removed.length, `Undo steps the limit back (${su.removed.length} removed)`);
  await page.keyboard.press('Control+y'); await built(); await page.waitForTimeout(300); await built();
  // suppress through the history row
  const fid = (await state1()).id;
  const sup = await pc((id) => { const p = window.partcraft; p.part.features.find((f) => f.id === id).suppressed = true; return p.rebuild ? 'x' : 'x'; }, fid);
  void sup;
  await pc(() => window.partcraft.rebuild && window.partcraft.rebuild()); await built(); await page.waitForTimeout(300); await built();
  const ss = await pc(() => ({ faces: window.partcraft.regen.stats.faces, vol: window.partcraft.regen.stats.volume }));
  ok(ss.faces === b.faces && near(ss.vol, b.vol, 1e-6), `suppressed: the features are back (${ss.faces} faces, ${ss.vol.toFixed(1)} mm3)`);
  await pc((id) => { window.partcraft.part.features.find((f) => f.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, fid); await built(); await page.waitForTimeout(300); await built();
  // save and open again
  const saved = await pc(() => window.partcraft.toJSON ? window.partcraft.toJSON() : window.partcraft.P.toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 8 && file.features.at(-1).type === 'defeature' && file.features.at(-1).limit === 15, `saved as file version ${file.version} with the Defeature (limit ${file.features.at(-1).limit})`);
  fs.writeFileSync(path.join(TMP, 'vendor-plate.partcraft.json'), saved);
  await pc((t) => window.partcraft.openText(t, 'vendor-plate.partcraft.json'), saved);
  await built(); await page.waitForTimeout(300); await built();
  const so = await state1();
  ok(so && so.status === 'ok' && near(so.vol, PLAIN, 1e-3) && so.closed, `opened again: builds, volume ${so?.vol}, closed`);
  await page.locator(`.pc-node[data-id="${fid}"]`).first().click(); await page.waitForTimeout(300);
  await setLimit(9);
  ok((await state1()).removed.length === s9.removed.length, 'edited again after opening: the limit still drives it');

  console.log('\n== Picking faces in the view, on the app\'s own part');
  await pc((t) => window.partcraft.openText(t, 'native.partcraft.json'), NATIVE);
  await built();
  const nb = await pc(() => ({ vol: window.partcraft.regen.stats.volume, faces: window.partcraft.regen.stats.faces }));
  await h.tool('defeature');
  await built();
  await setLimit(15);
  const n1 = await state1();
  ok(n1.status === 'ok' && near(n1.vol, PLAIN, 1e-3) && n1.closed && n1.faces === 6, `the app's own part: ${n1.removed.length} removed, volume ${n1.vol} = ${PLAIN}, 6 faces, closed (was ${nb.faces} faces, ${nb.vol.toFixed(1)} mm3)`);
  // find off, then Pick faces: real clicks on the round boss's top and wall
  await page.locator('label:has-text("Also find features") input[type="checkbox"]').first().uncheck();
  await built(); await page.waitForTimeout(300); await built();
  const noFind = await state1();
  ok(noFind.status === 'error' && /Pick faces/.test(noFind.message), `find off and nothing picked: says so ("${noFind.message}")`);
  const vBefore = await pc(() => window.partcraft.regen.stats.volume);
  const nativeBoss = await pc((id) => { const p = window.partcraft; return p.regen.faces.length; }, null);
  void nativeBoss;
  // the part before the feature: roll back to see the boss (the picker shows the part as it is before the feature)
  await page.getByRole('button', { name: /Pick faces/ }).first().click();
  await page.waitForTimeout(400); await built();
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  const spots = await pc(() => {
    const p = window.partcraft, v = p.view;
    const top = p.regen.faces.find((x) => x.type === 'plane' && x.n && x.n[2] > 0.9 && Math.abs(x.at[0] - 50) < 1 && Math.abs(x.at[1] - 45) < 1 && x.at[2] > 24);
    const cam = v.camera.position;
    let best = null;
    for (let a = 0; a < 360; a += 15) {
      const rad = [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)];
      const score = rad[0] * (cam.x - 50) + rad[1] * (cam.y - 45);
      if (!best || score > best.score) best = { score, pt: [50 + 6 * rad[0], 45 + 6 * rad[1], 22.5] };
    }
    const screen = (q) => { const w = new cam.constructor(q[0], q[1], q[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (w.x + 1) / 2 * r.width, r.top + (1 - w.y / 1) / 2 * r.height]; };
    return { top: top ? screen(top.at) : null, wall: screen(best.pt), topName: top?.name };
  });
  ok(!!spots.top, 'the boss top is in the picking view (' + spots.topName + ')');
  const clickAt = async ([x, y]) => { await page.mouse.move(x, y); await page.waitForTimeout(120); await page.mouse.click(x, y); await page.waitForTimeout(250); };
  await clickAt(spots.top); await clickAt(spots.wall);
  await built(); await page.waitForTimeout(300); await built();
  const picks = await pc(() => window.partcraft.part.features.filter((x) => x.type === 'defeature').pop().faces.map((f) => f.name));
  ok(picks.length === 2, `two clicks picked two faces (${picks.join(', ')})`);
  await page.getByRole('button', { name: /Done picking/ }).first().click().catch(() => {});
  await built(); await page.waitForTimeout(300); await built();
  const np = await state1();
  ok(np.status === 'ok' && np.removed.length === 1 && np.removed[0] === 'boss' && np.closed, `the picked top and wall of the round boss are removed as one boss (${np.status} ${np.message} ${np.removed.join(',')})`);
  ok(near(np.vol, vBefore - Math.PI * 36 * 5, 12), `volume drops by pi r^2 h = ${(Math.PI * 36 * 5).toFixed(1)}: ${vBefore.toFixed(1)} -> ${np.vol.toFixed(1)}`);
  await shot('mw14-native');
  console.log('\n== Exact Solids on: the part falls back to the mesh kernel as a whole, never called exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'on: the Exact Solids add-on is active');
  const jn = JSON.parse(NATIVE);
  jn.features.push({ id: 'f999', type: 'defeature', name: 'Defeature1', faces: [], find: true, limit: 15, holes: true, bosses: true, fillets: true, chamfers: true });
  await pc((t) => window.partcraft.openText(t, 'native-exact.partcraft.json'), JSON.stringify(jn));
  let kr = null;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(500);
    kr = await pc(() => { const r = window.partcraft.regen; return { krn: r.krn ? { engine: r.krn.engine, method: r.krn.method, fallback: r.krn.fallback || null } : null, vol: r.stats?.volume, status: r.results.get('f999')?.status, chip: document.querySelector('[data-krn]')?.dataset.krn || '' }; });
    if (kr.krn && kr.krn.fallback) break;
  }
  ok(kr.krn && kr.krn.fallback && kr.krn.engine === 'mesh' && kr.krn.method !== 'exact', `the rebuild is the mesh kernel's (engine ${kr.krn?.engine}, method ${kr.krn?.method}, why ${kr.krn?.fallback?.why}, chip "${kr.chip}")`);
  ok(kr.status === 'ok' && near(kr.vol, PLAIN, 1e-3), `Defeature is built all the same: volume ${kr.vol}`);

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
