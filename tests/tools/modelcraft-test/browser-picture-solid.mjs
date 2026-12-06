#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-picture-solid.mjs — Picture to print (0.13 MW.95), headless Chromium at /lab/modelcraft:
 *   1  a black-to-white ramp picture, width 100, thinnest 0.8, thickest 3, dark is thick, flat: 3 mm at the left edge, 0.8 at the right
 *   2  Print check: ready to print; STL and 3MF saved and read back as closed solids
 *   3  light is thick: the reverse; one undo removes the plate
 *   4  frame 5 × 3: plate stays 100 wide, border thick
 *   5  curved 180 and 360: closed, Print check passes
 *   6  thinnest 0.2 refused in words; a 4000 × 3000 picture is reduced, the window says to how many cells
 *   7  foot on a flat plate: one solid, Print check passes
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-picture-solid.mjs [--out <dir>] [--keep-admin]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/picture-solid')));
const KEEP_ADMIN = process.argv.includes('--keep-admin');
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const py = path.join(REPO, 'tools/modelcraft-test/venv/bin/python');
const readBack = (f) => { try { return JSON.parse(execFileSync(py, [path.join(REPO, 'tools/modelcraft-test/print_check.py'), f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (err) { return { error: String(err.stderr || err.message).slice(-300) }; } };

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

const DLG = 'dialog[data-dialog="picture-solid"]';
const problems = [];
let page;
const png = (w, h) => page.evaluate(async ([w, h]) => {   // the ramp, made in the page, as PNG bytes (base64)
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.round(255 * x / (w - 1)), k = (y * w + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; }
  g.putImageData(im, 0, 0);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const b = new Uint8Array(await blob.arrayBuffer()); let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}, [w, h]);
const open = async (name, w, h, set = {}) => {
  await page.evaluate(() => window.ccInput.run('draw.picture-solid'));
  await page.waitForSelector(DLG + '[open]');
  await page.setInputFiles('[data-p-field="file"]', { name, mimeType: 'image/png', buffer: Buffer.from(await png(w, h), 'base64') });
  await page.waitForFunction(() => /cells/.test(document.querySelector('[data-p-line]')?.textContent || '') || document.querySelector('[data-p-err]')?.textContent, null, { timeout: 30000 });
  await setAll({ width: '100', tmin: '0.8', tmax: '3', deep: 'dark', shape: 'flat', fw: '0', ...set });
};
const setAll = async (o) => {
  for (const [k, v] of Object.entries(o)) {
    const sel = `[data-p-field="${k}"]`;
    if (k === 'foot') { await page.setChecked(sel, !!v); continue; }
    if (await page.evaluate((s) => document.querySelector(s).tagName === 'SELECT', sel)) await page.selectOption(sel, v);
    else { await page.fill(sel, v); await page.dispatchEvent(sel, 'input'); }
  }
  await page.waitForTimeout(150);
};
const make = async () => { await page.click('[data-p-apply]'); await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="picture-solid"]'), null, { timeout: 120000 }); await page.waitForTimeout(300); };
const cancel = async () => { await page.click(DLG + ' button[data-key="cancel"]'); await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="picture-solid"]')); };
// thickness at the edges, from the placed solid's own triangles (metres → mm)
const measure = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const mc = window.modelcraft, m = mc.model, ids = [...m.root.insts.keys()];
  const iid = ids.at(-1), inst = m.root.insts.get(iid), d = m.def(inst.def);
  let tris;
  if (d.mesh) {   // a mesh def: every live face, corner positions, metres
    tris = []; const vs = [];
    for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); }
    tris = tris.map((t) => t.map((p) => p.map((v) => v * 1000)));
  } else tris = PS.placementTris(m, m.root, iid).map((t) => t.map((p) => p.map((v) => v * 1000)));
  const xs = tris.flat().map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
  const top = (x) => Math.max(...tris.flat().filter((p) => Math.abs(p[0] - x) < 1e-3).map((p) => p[2]));
  const e = new Map(); let vol = 0;
  const key = (p) => p.map((v) => Math.round(v * 1e3)).join(',');
  for (const [a, b, c] of tris) { vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); } }
  let bad = 0; for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
  return { n: ids.length, name: d.name, left: top(x0), right: top(x1), width: x1 - x0, tris: tris.length, bad, vol, kind: d.mesh ? 'mesh' : 'group', zmax: Math.max(...tris.flat().map((p) => p[2])), undo: m.undoStack.length };
});
const printCheck = async (tag, download) => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 });
  const d = await page.evaluate(() => { const x = document.querySelector('dialog.mc-dialog'); return { ok: x.querySelector('[data-print-ok]').dataset.printOk, text: x.textContent.slice(0, 400), problems: [...x.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent) }; });
  ok(d.ok === '1' && !d.problems.length, tag + ': Print check says ready, no problems', d.problems.join(' | ') + ' ' + d.text.slice(0, 120));
  const files = {};
  if (download) for (const k of ['3mf', 'stl']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`dialog.mc-dialog button[data-key="${k}"]`)]);
    const f = path.join(OUT, `ramp.${k}`); await dl.saveAs(f); files[k] = readBack(f);
    if (k === '3mf') { await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]'); await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 }); }
  }
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('dialog.mc-dialog'));
  return files;
};
const clearAll = () => page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });

try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; document.querySelector('[data-hint]') && (document.querySelector('[data-hint]').hidden = true); });

  console.log('== 1, 2: flat ramp, dark is thick');
  await open('ramp.png', 256, 192);
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  ok(await page.evaluate(() => document.querySelector('[data-p-preview]').width) > 50, 'the preview is drawn from the grid');
  console.log('     line: ' + await page.textContent('[data-p-line]') + ' | ' + await page.textContent('[data-p-size]'));
  await make();
  let m1 = await measure();
  ok(m1.n === 1 && m1.name === 'ramp', 'one solid named after the file: ' + m1.name + ' (' + m1.kind + ')');
  ok(Math.abs(m1.width - 100) < 0.01, 'the plate is 100 mm wide: ' + m1.width.toFixed(3));
  ok(Math.abs(m1.left - 3) < 0.05 && Math.abs(m1.right - 0.8) < 0.05, `3 mm at the left edge, 0.8 at the right: ${m1.left.toFixed(3)} / ${m1.right.toFixed(3)}`);
  ok(m1.bad === 0 && m1.vol > 0, 'closed (no open edges), volume ' + m1.vol.toFixed(0) + ' mm³');
  const files = await printCheck('flat', true);
  ok(files['3mf'] && !files['3mf'].error && files['3mf'].watertight, '3MF saved and reads back closed', JSON.stringify(files['3mf']).slice(0, 200));
  ok(files.stl && !files.stl.error && files.stl.watertight && files.stl.triangles > 1000, 'STL saved and reads back as one closed solid, ' + files.stl?.triangles + ' triangles', JSON.stringify(files.stl).slice(0, 200));
  await page.screenshot({ path: path.join(OUT, '02-flat.png') });

  console.log('== 3: light is thick, one undo');
  await clearAll();
  await open('ramp.png', 256, 192, { deep: 'light' });
  await make();
  const m3 = await measure();
  ok(Math.abs(m3.left - 0.8) < 0.05 && Math.abs(m3.right - 3) < 0.05, `the reverse: ${m3.left.toFixed(3)} / ${m3.right.toFixed(3)}`);
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === 0, 'one undo: the plate is gone');

  console.log('== 4: frame 5 x 3');
  await open('ramp.png', 256, 192, { fw: '5', ft: '3' });
  await make();
  const m4 = await measure();
  ok(Math.abs(m4.width - 100) < 0.01 && Math.abs(m4.right - 3) < 0.05 && m4.bad === 0, `plate stays 100 wide, border 3 thick at the right (${m4.right.toFixed(2)}), closed`);
  await clearAll();

  console.log('== 5: curved 180 and 360');
  for (const a of ['180', '360']) {
    await open('ramp.png', 256, 192, { shape: 'curved', angle: a });
    console.log('     ' + await page.textContent('[data-p-size]'));
    await make();
    const mc = await measure();
    ok(mc.bad === 0 && mc.vol > 0, `curved ${a}: closed, volume ${mc.vol.toFixed(0)} (${mc.kind}, ${mc.tris} triangles)`);
    await printCheck('curved ' + a, false);
    await page.screenshot({ path: path.join(OUT, `05-curved-${a}.png`) });
    await clearAll();
  }

  console.log('== 6: refusal and a big picture');
  await open('ramp.png', 256, 192, { tmin: '0.2' });
  const err = await page.textContent('[data-p-err]');
  ok(/at least 0\.4 mm/.test(err) && await page.isDisabled('[data-p-apply]'), 'thinnest 0.2 refused in words, Make is off: ' + err);
  await cancel();
  await open('big.png', 4000, 3000);
  const ln = await page.textContent('[data-p-line]');
  ok(/100 × 75 cells from a picture of 4000 × 3000 pixels/.test(ln), 'a 4000 × 3000 picture is reduced and the window says to how many cells: ' + ln);
  console.log('     ' + await page.textContent('[data-p-size]'));
  await cancel();

  console.log('== 7: foot');
  await open('ramp.png', 256, 192, { foot: true });
  await make();
  const m7 = await measure();
  ok(m7.n === 1 && m7.bad === 0 && m7.vol > 0 && Math.abs(m7.zmax - 8) < 1e-3, `one solid with the foot joined (8 mm deep), closed, ${m7.tris} triangles`);
  await printCheck('foot', false);
  await clearAll();
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} if (fs.existsSync(STATE)) fs.unlinkSync(STATE); }
}
console.log(`\n${pass} ok, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
