#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-picture-frame.mjs — Picture frame (0.14 MW.463), headless Chromium at /lab/modelcraft:
 *   1  picture 100 × 150, rectangle, Ogee 20 × 12, edge Round, glass 2, backing 3: one group, closed, 130 × 180 × 12; the step at the
 *      back holds 101 × 151 and is 6 deep; Print check ready
 *   2  Oval, then Arch: closed solids, sizes as typed
 *   3  Scoop (an undercut) at an overhang limit of 45: the window says the profile was flattened
 *   4  Split: four closed pieces laid apart; hanging slot on: a keyhole cut into the back at the top
 *   5  Export STL of the frame: closed, Print check says ready, no problems
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-picture-frame.mjs [--out <dir>] [--base <url>] [--state <file>] [--pw <package.json of playwright-core>] [--local]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg0 = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg0('--base', 'https://getcadcraft.com');
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/picture-frame')));
const KEEP_ADMIN = process.argv.includes('--keep-admin');
const STATE = arg('--state', path.join(REPO, 'tmp/skp-browser-state.json'));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(arg('--pw', path.join(REPO, 'tools/modelcraft-test/package.json')))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', ...(process.argv.includes('--local') ? ['--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] : []), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const py = path.join(REPO, 'tools/modelcraft-test/venv/bin/python');


async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (good) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}


const DLG = 'dialog[data-dialog="pframe"]';
const problems = [];
let page;
const setAll = async (o) => {
  for (const [k, v] of Object.entries(o)) {
    const sel = `[data-f-field="${k}"]`;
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
  await setAll({ paper: 'custom', picW: 100, picH: 150, outline: 'rect', profile: 'ogee', mouldW: 20, mouldH: 12, edge: 'round', glassT: 2, matT: 0, backT: 3, lip: 5, clear: 0.5, maxOverhang: 45, tabs: 0, hangers: 'none', split: false, ...set });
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
const clearAll = () => page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });
const inked = () => page.evaluate(() => { const c = document.querySelector('[data-f-preview]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });

try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|Failed to load resource/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; localStorage.removeItem('mc.pframe.v1'); });

  console.log('== 1: 100 × 150, rectangle, Ogee 20 × 12, edge Round, glass 2, backing 3');
  await open();
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  console.log('     ' + await page.textContent('[data-f-line]'));
  ok((await inked()) > 3000, 'the preview shows the frame');
  ok(/6 deep|6mm deep|6 mm deep/.test(await page.textContent('[data-f-line]')) && /101/.test(await page.textContent('[data-f-line]')), 'the line says the step is 6 deep and 101 wide');
  await make();
  let m = await measure(), v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && v.vol > 0, `one group placed (${v.kind}, ${v.tris} triangles), closed, volume ${(v.vol / 1000).toFixed(1)} cm³`);
  ok(Math.abs(v.w - 130) < 0.01 && Math.abs(v.dp - 180) < 0.01 && v.h > 11.5 && v.h <= 12.0001, `outside size ${v.w.toFixed(2)} × ${v.dp.toFixed(2)} × ${v.h.toFixed(2)} (the round edge takes a little off the top of the ogee)`);
  ok(Math.abs(v.backMaxX - 50.5) < 0.01, `the opening at the back is 101 wide (x to ${v.backMaxX})`);
  ok(Math.abs(v.lipMinZ - 6) < 0.01, `the step is 6 deep (lip underside at z ${v.lipMinZ})`);
  await printCheck('rectangle', null);
  await clearAll();

  console.log('== 2: Oval, then Arch');
  for (const [outline, dp] of [['oval', 180], ['arch', 180]]) {
    await open({ outline });
    console.log('     ' + await page.textContent('[data-f-line]'));
    await page.screenshot({ path: path.join(OUT, `02-${outline}.png`) });
    await make(); m = await measure(); v = m.solids[0];
    ok(m.n === 1 && v.bad === 0 && v.vol > 0, `${outline}: closed, ${v.tris} triangles, ${(v.vol / 1000).toFixed(1)} cm³`);
    ok(Math.abs(v.w - 130) < 0.5 && Math.abs(v.dp - dp) < 0.5, `${outline}: outside ${v.w.toFixed(2)} × ${v.dp.toFixed(2)} (the moulding follows the outline all round)`);
    await clearAll();
  }

  console.log('== 3: a profile with an undercut, overhang limit 45');
  await open({ profile: 'scoop', maxOverhang: 45 });
  const warn = await page.textContent('[data-f-warn]'); console.log('     ' + warn);
  ok(/flattened/i.test(warn), 'the window says the profile was flattened');
  await setAll({ maxOverhang: 85 });
  ok(!/flattened/i.test(await page.textContent('[data-f-warn]')), 'at an 85° limit it is left alone');
  await setAll({ profile: 'ogee', maxOverhang: 45 });
  ok(!/flattened/i.test(await page.textContent('[data-f-warn]')), 'the ogee has nothing to flatten');
  await cancel();

  console.log('== 4: split, then a hanger');
  await open({ split: true });
  await page.screenshot({ path: path.join(OUT, '04-split.png') });
  await make(); m = await measure();
  ok(m.n === 4 && m.solids.every((s) => s.bad === 0 && s.vol > 0), `split: four pieces, each closed (${m.solids.map((s) => s.tris).join(', ')} triangles)`);
  ok(m.solids.every((s) => Math.hypot(s.cx, s.cy) > 20), 'the pieces are laid apart');
  await clearAll();
  await open({ hangers: 'middle' });
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && v.topMid > 0, `hanging slot: closed, a keyhole 3 mm deep in the back at the top middle (${v.topMid} points on its floor line)`);
  await clearAll();

  console.log('== 5: STL of the frame');
  await open({ tabs: 2 });
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0, 'frame with 2 turn tab slots per side placed and closed');
  const stl = await printCheck('frame', 'stl');
  ok(stl && stl.bad === 0 && stl.n > 100 && stl.vol > 0, `STL read back: ${stl && stl.n} triangles, closed, positive volume`);
  await page.waitForTimeout(300);
  ok(m.undo >= 1, 'one undo step');
  await clearAll();
  ok((await measure()).n === 0, 'undo removes the frame');
  ok(!problems.length, 'no console errors', problems.join(' | '));
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
