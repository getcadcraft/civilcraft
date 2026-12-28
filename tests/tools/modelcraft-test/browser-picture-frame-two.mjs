#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-picture-frame-two.mjs — Picture frame: Edit frame, Swap width and height, two pictures side by side and hinged,
 * headless Chromium at /lab/modelcraft.
 *   node tools/modelcraft-test/browser-picture-frame-two.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/picture-frame-two')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const browser = await launch({ webgl: true });

async function signedInContext(opts) {
  const c = await browser.newContext(opts);
  await c.addCookies(labCookie());
  return c;
}

const DLG = 'dialog[data-dialog="pframe"]';
const problems = [];
let page;
const setAll = async (o) => {
  for (const [k, v] of Object.entries(o)) {
    const sel = `[data-f-field="${k}"]`;
    if (await page.isDisabled(sel)) continue;   // a hinged pair greys the Hangers list
    const kind = await page.evaluate((s) => { const e = document.querySelector(s); return e.tagName === 'SELECT' ? 'select' : e.type; }, sel);
    if (kind === 'checkbox') { await page.setChecked(sel, !!v); await page.waitForTimeout(250); }
    else if (kind === 'select') { await page.selectOption(sel, v); await page.waitForTimeout(300); }
    else { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
  }
  await page.waitForTimeout(500);
  await page.waitForFunction(() => document.querySelector('[data-f-line]')?.textContent || document.querySelector('[data-f-err]')?.textContent, null, { timeout: 30000 });
};
const open = async (set = {}) => {
  await page.evaluate(() => window.ccInput.run('draw.picture-frame'));
  await page.waitForSelector(DLG + '[open]');
  await setAll({ layout: set.layout || 'one', paper: 'custom', picW: 100, picH: 150, outline: 'rect', profile: 'ogee', mouldW: 20, mouldH: 12, edge: 'round', glassT: 2, matT: 0, backT: 3, lip: 5, clear: 0.5, maxOverhang: 45, tabs: 0, buttons: false, hangers: 'none', split: false, ...set });
};
// the dialog closes at once; the solids are made and placed after that (slots, keys and cuts load the solid library): wait for the undo step
const make = async () => {
  const before = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await page.click('[data-f-apply]');
  await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="pframe"]'), null, { timeout: 180000 });
  await page.waitForFunction((n) => window.modelcraft.model.undoStack.length > n, before, { timeout: 180000 });
  await page.waitForTimeout(400);
};
const cancel = async () => { await page.click(DLG + ' button[data-key="cancel"]'); await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="pframe"]')); };
// every placed solid: triangles in mm, closedness, volume, size, and the probes the steps need
const measure = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const mc = window.modelcraft, m = mc.model, ids = [...m.root.insts.keys()], out = [];
  for (const iid of ids) {
    const inst = m.root.insts.get(iid), d = m.def(inst.def);
    let tris;
    if (d.mesh) { tris = []; const vs = []; for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
    else tris = PS.placementTris(m, m.root, iid);
    tris = tris.map((t) => t.map((p) => p.map((v) => v * 1000)));
    const e = new Map(); let vol = 0;
    const key = (p) => p.map((v) => Math.round(v * 1e3)).join(',');
    for (const [a, b, c] of tris) { if (key(a) === key(b) || key(b) === key(c) || key(a) === key(c)) continue; vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); } }
    let bad = 0; for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    const P = tris.flat(), lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k])));
    const at0 = P.filter((p) => Math.abs(p[2] - lo[2]) < 1e-3 && Math.abs(p[0]) < 52 && Math.abs(p[1]) < 77).map((p) => p[0]);
    const lipZ = P.filter((p) => Math.abs(p[0]) < 46 && Math.abs(p[1]) < 71).map((p) => p[2]);
    // keyhole probe: vertices at the top middle of the back that are higher than the back plane and not on the outer wall
    const topMid = P.filter((p) => Math.abs(p[0]) < 0.01 && p[1] > 70 && p[2] > 2.5 && p[2] < 3.5).length;
    out.push({ name: d.name, kind: d.mesh ? 'mesh' : 'group', tris: tris.length, bad, vol, w: hi[0] - lo[0], dp: hi[1] - lo[1], h: hi[2] - lo[2], z0: lo[2], backMaxX: at0.length ? Math.max(...at0) : null, lipMinZ: lipZ.length ? Math.min(...lipZ) : null, topMid, cx: (lo[0] + hi[0]) / 2, cy: (lo[1] + hi[1]) / 2 });
  }
  return { n: ids.length, solids: out, undo: m.undoStack.length };
});
const printCheck = async (tag, kind) => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 });
  const d = await page.evaluate(() => { const x = document.querySelector('dialog.mc-dialog'); return { ok: x.querySelector('[data-print-ok]').dataset.printOk, text: x.textContent.slice(0, 400), problems: [...x.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent) }; });
  ok(d.ok === '1' && !d.problems.length, tag + ': Print check says ready, no problems', d.problems.join(' | ') + ' ' + d.text.slice(0, 160));
  let stl = null;
  if (kind) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`dialog.mc-dialog button[data-key="${kind}"]`)]);
    const f = path.join(OUT, 'frame.' + kind); await dl.saveAs(f);
    const b = fs.readFileSync(f), n = b.readUInt32LE(80), e = new Map(), key = (o) => [0, 4, 8].map((q) => Math.round(b.readFloatLE(o + q) * 1e3)).join(',');
    let vol = 0;
    for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; const P = [0, 1, 2].map((k) => [0, 4, 8].map((q) => b.readFloatLE(o + k * 12 + q))); const ks = [0, 1, 2].map((k) => key(o + k * 12)); if (ks[0] === ks[1] || ks[1] === ks[2] || ks[0] === ks[2]) continue; const [a, bb, c] = P; vol += (a[0] * (bb[1] * c[2] - bb[2] * c[1]) + a[1] * (bb[2] * c[0] - bb[0] * c[2]) + a[2] * (bb[0] * c[1] - bb[1] * c[0])) / 6; for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const k = ks[p] + '>' + ks[q]; e.set(k, (e.get(k) || 0) + 1); } }
    let bad = 0; for (const [k, c] of e) { const [p, q] = k.split('>'); if (c !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    stl = { n, bad, vol };
  }
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('dialog.mc-dialog'));
  return stl;
};
const clearAll = () => page.evaluate(() => { const m = window.modelcraft.model; window.modelcraft.host.setSel([]); m.change('clear', (x) => { x.root.insts.clear(); x.purge(); }); });
const inked = () => page.evaluate(() => { const c = document.querySelector('[data-f-preview]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });

const sel = () => page.evaluate(() => { const mc = window.modelcraft, ids = [...mc.model.root.insts.keys()]; mc.host.setSel([{ t: 'i', id: ids[0] }]); mc.view.invalidate(); });
// Edit frame from the card in Entity info
const editCard = async () => {
  await sel();
  await page.evaluate(() => window.modelcraft.afterHistory());
  await sel();
  await page.waitForFunction(() => { const b = document.querySelector('[data-frame-edit]'); if (!b) return false; b.click(); return true; }, null, { timeout: 30000 });
  await page.waitForSelector(DLG + '[open]');
  await page.waitForTimeout(500);
};
const val = (k) => page.inputValue(`[data-f-field="${k}"]`);
const errText = () => page.textContent('[data-f-err]');
const swap = async () => { await page.click('[data-f-swap]'); await page.waitForTimeout(600); };
const ready = () => page.waitForFunction(() => !document.querySelector('[data-f-apply]').disabled, null, { timeout: 90000 });
// the first placement: its triangles in mm in world axes, rounded, and its matrix
const snap = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const m = window.modelcraft.model, [iid] = [...m.root.insts.keys()], inst = m.root.insts.get(iid), d = m.def(inst.def);
  let tris = [];
  if (d.mesh) { const vs = []; for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
  else tris = PS.placementTris(m, m.root, iid);
  const all = tris.map((t) => t.map((p) => p.map((v) => Math.round(v * 1e6) / 1e3).join(',')).join(';')).sort();
  // keyholes: the floor of a 3 mm deep slot, away from the faces of the frame
  const floor = tris.flat().filter((p) => Math.abs(p[2] * 1000 - 3) < 0.01).map((p) => [p[0] * 1000 - inst.m[12] * 1000, p[1] * 1000 - inst.m[13] * 1000]);
  return { n: m.root.insts.size, key: all.join('|'), m: inst.m.slice(), name: d.name, floor, made: d.made?.frame || null };
});

try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|Failed to load resource/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; localStorage.removeItem('mc.pframe.v1'); });

  console.log('== 1: Swap and Edit frame (two keyholes)');
  await open({ hangers: 'two' });
  await make();
  // move and turn it, so that "where it stood" means something
  await page.evaluate(() => { const m = window.modelcraft.model, [iid] = [...m.root.insts.keys()]; m.change('move', (x) => { const i = x.root.insts.get(iid); i.m[12] = 0.4; i.m[13] = 0.25; i.name = 'Hall'; }); });
  const before = await snap(), v0 = (await measure()).solids[0];
  ok(before.made && before.made.settings.picW === 100 && before.made.settings.hangers === 'two', 'the made frame keeps its settings');
  await editCard();
  ok(await val('picW') === '100 mm' && await val('picH') === '150 mm' && await val('hangers') === 'two' && (await page.textContent('[data-f-apply]')) === 'Update', 'Edit frame opens the window filled from the frame, with Update');
  await page.screenshot({ path: path.join(OUT, '01-edit.png') });
  await swap();
  ok(await val('picW') === '150 mm' && await val('picH') === '100 mm', 'Swap trades the two numbers');
  await ready(); await make();
  let m = await measure(); let v = m.solids[0]; let now = await snap();
  ok(m.n === 1 && v.bad === 0 && Math.abs(v.w - 180) < 0.01 && Math.abs(v.dp - 130) < 0.01, `Update: the frame is lying, ${v.w.toFixed(2)} × ${v.dp.toFixed(2)}`);
  ok(JSON.stringify(now.m) === JSON.stringify(before.m) && Math.abs(v.cx - v0.cx) < 0.01 && Math.abs(v.cy - v0.cy) < 0.01 && now.name === before.name, 'it stands where it stood, under the same name');
  ok(now.floor.length > 0 && now.floor.every(([, y]) => y > 50) && now.floor.some(([x]) => x < -20) && now.floor.some(([x]) => x > 20), 'the keyholes are on the bar that is now the top, two of them');
  await page.evaluate(() => window.modelcraft.model.undo());
  ok((await snap()).key === before.key, 'one Undo returns the upright frame');
  await editCard(); await swap(); await swap();
  ok(await val('picW') === '100 mm', 'Swap twice: the numbers are back');
  await ready(); await make();
  ok((await snap()).key === before.key, 'Swap twice gives the first mesh exactly');

  console.log('== 2: save, reopen, Edit frame; the right-click menu');
  await page.evaluate(() => { const j = JSON.stringify(window.modelcraft.file()); const m = window.modelcraft.model; m.load(JSON.parse(j)); window.modelcraft.afterHistory(); });
  await editCard();
  ok(await val('picW') === '100 mm' && await val('hangers') === 'two' && await val('layout') === 'one', 'after save and reopen the window shows the saved settings');
  await cancel();
  await sel();
  await page.evaluate(() => (document.querySelector('[data-act="extents"]') || {}).click?.()); await page.waitForTimeout(800);
  await page.focus('canvas').catch(() => {});
  await page.keyboard.press('Shift+F10'); await page.waitForTimeout(400);
  if (!(await page.isVisible('[data-ctx="edit-frame"]'))) { await page.locator('canvas').first().press('Shift+F10').catch(() => {}); await page.waitForTimeout(400); }
  ok(await page.isVisible('[data-ctx="edit-frame"]'), 'the right-click menu has Edit frame');
  await page.screenshot({ path: path.join(OUT, '02-menu.png') });
  await page.click('[data-ctx="edit-frame"]'); await page.waitForSelector(DLG + '[open]');
  await cancel(); await clearAll();

  console.log('== 3: arch that cannot be swapped; paper');
  await open({ outline: 'arch', picW: 60, picH: 200 });
  await swap();
  ok(/Not swapped: an arch/.test(await errText()) && await val('picW') === '60' && await val('picH') === '200', 'arch: said in words, nothing changed: ' + await errText());
  await setAll({ outline: 'rect' });
  await page.selectOption('[data-f-field="paper"]', 'A4'); await page.waitForTimeout(400);
  await swap();
  const paperNow = await page.evaluate(() => { const s = document.querySelector('[data-f-field="paper"]'); return [s.value, s.selectedOptions[0].textContent]; });
  ok(paperNow[0] === 'A4:lying' && /^A4.*, lying$/.test(paperNow[1]) && await val('picW') === '297 mm' && await val('picH') === '210 mm', 'A4 swapped: the paper box says ' + paperNow[1]);
  await page.selectOption('[data-f-field="paper"]', 'A4'); await page.waitForTimeout(400);
  ok(await val('picW') === '210 mm' && await val('picH') === '297 mm', 'choosing A4 again gives it upright');
  await cancel();

  console.log('== 4: two, side by side');
  await open({ layout: 'side' }); await ready();
  ok(await val('middleW') === '16 mm', 'the middle bar starts at 16');
  await page.screenshot({ path: path.join(OUT, '04-side.png') });
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && Math.abs(v.w - 236) < 0.01 && Math.abs(v.dp - 180) < 0.01, `one closed solid, ${v.w.toFixed(2)} × ${v.dp.toFixed(2)}`);
  const stlS = await printCheck('side by side', 'stl');
  ok(stlS && stlS.bad === 0 && stlS.vol > 0, `STL closed (${stlS && stlS.n} triangles)`);
  await editCard();
  ok(await val('layout') === 'side', 'Edit frame: the layout is kept');
  await swap(); await ready(); await make(); v = (await measure()).solids[0];
  ok(v.bad === 0 && Math.abs(v.w - 336) < 0.01 && Math.abs(v.dp - 130) < 0.01, `Swap and Update work side by side: ${v.w.toFixed(2)} × ${v.dp.toFixed(2)}`);
  await clearAll();
  await open({ layout: 'side', tabs: 2, buttons: true, hangers: 'two', profile: 'flat', edge: 'square' }); await ready();
  ok((await page.textContent('[data-f-line]')).includes('16 turn buttons'), 'turn buttons: 16, twice one frame');
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0, `with buttons and keyholes: closed (${v.kind}, ${v.tris} triangles)`);
  await editCard();
  ok(await val('tabs') === '2' && await val('layout') === 'side', 'a frame kept as a mesh can be edited too');
  await cancel(); await clearAll();
  for (const [set, re, what] of [[{ layout: 'side', outline: 'arch' }, /arch or an oval/, 'arch, side by side'], [{ layout: 'hinge', outline: 'arch' }, /arch or an oval/, 'arch, hinged'], [{ layout: 'side', split: true }, /untick Split/, 'split, side by side'], [{ layout: 'hinge', split: true }, /untick Split/, 'split, hinged']]) {
    await open(set); await page.waitForFunction(() => document.querySelector('[data-f-err]').textContent, null, { timeout: 60000 });
    ok(re.test(await errText()) && await page.isDisabled('[data-f-apply]'), what + ' refused in words: ' + await errText());
    await cancel();
  }

  console.log('== 5: two, hinged');
  await open({ layout: 'hinge' }); await ready();
  ok(await page.isDisabled('[data-f-field="hangers"]') && await page.isVisible('[data-f-hang-note]'), 'hangers greyed, with the reason');
  ok(await val('knuckles') === '5' && await val('hingePlay') === '0.3 mm' && await val('hingeL') === '108 mm', 'knuckles 5, play 0.3, hinge length 108');
  const stand = await page.textContent('[data-f-stand]');
  ok(/stands opened from \d+° to \d+°/.test(stand), stand);
  await page.screenshot({ path: path.join(OUT, '05-hinge-flat.png') });
  const flatShot = await page.evaluate(() => document.querySelector('[data-f-preview]').toDataURL());
  await page.fill('[data-f-opened]', '90'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.querySelector('[data-f-preview]').toDataURL()) !== flatShot && (await page.textContent('[data-f-opened-value]')) === '90°', 'the Opened slider turns one frame in the preview');
  await page.screenshot({ path: path.join(OUT, '05-hinge-90.png') });
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && Math.abs(v.w - 267.6) < 0.01 && Math.abs(v.z0) < 1e-3 && v.h > 15, `made flat: ${v.w.toFixed(2)} × ${v.dp.toFixed(2)} × ${v.h.toFixed(2)}, closed, on the ground`);
  await page.evaluate(() => (document.querySelector('[data-act="extents"]') || {}).click?.()); await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, '05-hinge-made.png') });
  const stlH = await printCheck('hinged pair', 'stl');
  ok(stlH && stlH.bad === 0 && stlH.vol > 0, `STL closed (${stlH && stlH.n} triangles)`);
  // 3MF: read the model part back
  await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="3mf"]')]);
  const f3 = path.join(OUT, 'pair.3mf'); await dl.saveAs(f3);
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  const xml = (await import('node:child_process')).execFileSync('unzip', ['-p', f3, '3D/3dmodel.model'], { maxBuffer: 1 << 26 }).toString();
  const xs = [...xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((q) => [+q[1], +q[2], +q[3]]);
  const span = (k) => Math.max(...xs.map((p) => p[k])) - Math.min(...xs.map((p) => p[k]));
  ok(xs.length > 100 && Math.abs(span(0) - 267.6) < 0.01 && Math.abs(span(2) - v.h) < 0.01, `3MF holds the pair as it is made (${span(0).toFixed(1)} × ${span(1).toFixed(1)} × ${span(2).toFixed(2)})`);
  await editCard();
  ok(await val('layout') === 'hinge' && await val('knuckles') === '5', 'Edit frame on the pair: the settings');
  await swap(); await ready(); await make(); v = (await measure()).solids[0];
  ok(v.bad === 0 && Math.abs(v.w - 367.6) < 0.01 && Math.abs(v.dp - 130) < 0.01, `Swap and Update on the pair: ${v.w.toFixed(1)} × ${v.dp.toFixed(1)}`);
  await clearAll();
  await open({ layout: 'hinge', outline: 'rounded', tabs: 2, buttons: true }); await ready();
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0, `rounded pair with turn buttons: closed (${v.tris} triangles)`);
  await clearAll();

  console.log('== 6: a split frame is edited as one; a frame changed by hand asks first');
  await open({ split: true }); await ready(); await make();
  ok((await measure()).n === 4, 'four pieces');
  await editCard();
  ok(await page.isChecked('[data-f-field="split"]'), 'Edit frame from one piece: Split is ticked');
  await setAll({ picW: '120 mm' }); await ready(); await make(); m = await measure();
  ok(m.n === 4 && m.solids.every((s) => s.bad === 0), 'Update keeps four pieces, rebuilt');
  await editCard(); await page.setChecked('[data-f-field="split"]', false); await page.waitForTimeout(600); await ready(); await make(); m = await measure();
  ok(m.n === 1 && Math.abs(m.solids[0].w - 150) < 0.01, 'unticking Split makes one frame again');
  await page.evaluate(() => { const mc = window.modelcraft.model, [iid] = [...mc.root.insts.keys()]; mc.change('edit', (x) => { const d = x.def(x.root.insts.get(iid).def); const p = [...d.verts.values()][0]; p[2] += 0.001; }); });
  await sel(); await page.evaluate(() => window.modelcraft.afterHistory()); await sel();
  await page.waitForSelector('[data-frame-edit]', { state: 'attached' });
  await page.evaluate(() => document.querySelector('[data-frame-edit]').click());
  await page.waitForTimeout(500);
  ok(await page.isVisible('[data-frame-rebuild]'), 'a frame changed by hand asks before it is rebuilt');
  await page.click('[data-frame-rebuild]'); await page.waitForSelector(DLG + '[open]'); await cancel();
  await clearAll();
  ok(!problems.length, 'no console errors', problems.join(' | '));
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e));
  await page?.screenshot({ path: path.join(OUT, 'fail.png') }).catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
