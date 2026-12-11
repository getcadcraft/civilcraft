#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-flexi-links.mjs — Flexi links (0.14 MW.150), headless Chromium at /lab/modelcraft:
 *   1  a box 120 x 14 x 8 mm as a group: Flexi links says 6 links, 5 joints; Make links: five gaps, a head in every pocket
 *   2  Print check: 6 loose pieces, closed                      3  Head 11: every cut too narrow, Make links off
 *   4  a fish outline pushed up 8: the tail cut is listed and not made      5  a bar along Y gives the same picture
 *   6  one Undo brings the whole solid back; not a solid is refused; saved, page reloaded, read back: still 6 pieces
 * No console errors.   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-flexi-links.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/flexi-links.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/flexi-links')));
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

const problems = [];
const imp = (page, re) => page.evaluate(async (re) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; window.__M = window.__M || {}; window.__M[re] = await import(Object.entries(map).find(([k]) => new RegExp(re).test(k))[1]); }, re);
const info = (page) => page.evaluate(() => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m), si = M.solidInfo(d), pr = M.solidProblems(d); return { id, name: d.name, size: [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(4)), min: b.min.map((v) => +v.toFixed(4)), closed: si.closed, vol: +Math.abs(si.volume).toFixed(9), faces: d.faces.size, bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0) }; });
});

const DLG = 'dialog[data-dialog="flexi-links"]';
const reset = (page, n) => page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n) m.undo(); }, n);
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="flexi-links"]'));
const run = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('print.flexi-links'); }, sel);
  await page.waitForTimeout(1500);
};
const open = async (page, sel) => { await run(page, sel); await page.waitForSelector(DLG + '[open]'); };
const line = (page) => page.textContent('[data-flx="line"]');
const errTxt = (page) => page.textContent('[data-flx="err"]');
const list = (page) => page.$$eval('[data-flx="notmade"] li', (a) => a.map((e) => e.textContent));
// after a change the window empties the line until it has worked the figures out again
const settled = (page) => page.waitForFunction(() => document.querySelector('[data-flx="line"]').textContent || document.querySelector('[data-flx="err"]').textContent, null, { timeout: 30000 });
const setv = async (page, key, v) => { await page.fill(`[data-flx="${key}"]`, String(v)); await settled(page); };
const apply = async (page) => { await page.click('[data-flx="apply"]'); await gone(page); };
const prism = (page, outline, h) => page.evaluate(([outline, h]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'];
  return window.modelcraft.model.change('board', (m) => {
    M.addPolygon(m.root, outline.map(([x, y]) => [x / 1000, y / 1000, 0]), [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), h / 1000);
    return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
  });
}, [outline, h]);
const box = (page, x, y, w, d, h) => prism(page, [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], h);
// a solid of the root: closed, loose pieces (mm boxes), what the print check says
const state = (page, id) => page.evaluate((id) => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model, PS = window.__M['/modelcraft/dev/print-solid\\.js'], P3 = window.__M['/modelcraft/dev/print3d\\.js'];
  const i = m.root.insts.get(id), d = m.def(i.def), si = M.solidInfo(d), pr = M.solidProblems(d);
  const tris = PS.placementTris(m, m.root, id).map((t) => t.map((p) => p.map((v) => v * 1000)));
  const key = (p) => p.map((v) => Math.round(v * 1000)).join(',');
  const up = new Map();
  const find = (a) => { while (up.get(a) !== a) { up.set(a, up.get(up.get(a))); a = up.get(a); } return a; };
  for (const t of tris) { const k = t.map(key); for (const x of k) if (!up.has(x)) up.set(x, x); up.set(find(k[1]), find(k[0])); up.set(find(k[2]), find(k[0])); }
  const parts = new Map();
  for (const t of tris) for (const p of t) {
    const r = find(key(p));
    if (!parts.has(r)) parts.set(r, { min: [...p], max: [...p] });
    const b = parts.get(r);
    for (let a = 0; a < 3; a++) { b.min[a] = Math.min(b.min[a], p[a]); b.max[a] = Math.max(b.max[a], p[a]); }
  }
  const rep = P3.printCheck(P3.meshFromTriangles(tris.map((p) => ({ p }))));
  return { name: d.name, n: m.root.insts.size, closed: si.closed, bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0), faces: d.faces.size, vol: Math.abs(si.volume) * 1e9, parts: [...parts.values()], xv: [...new Set(tris.flat().map((p) => Math.round(p[0] * 1000) / 1000))], rep: { ok: rep.ok, shells: rep.shells, problems: rep.problems.map((p) => p.kind) } };
}, id);
const undoN = (page) => page.evaluate(() => window.modelcraft.model.undoStack.length);
const text = (page) => page.evaluate(() => document.body.innerText);
const shot = async (page, f, top = false) => {
  await page.evaluate((top) => { if (top) window.ccInput.run('camera.top'); window.ccInput.run('camera.extents'); }, top);
  await page.waitForTimeout(900);
  return page.screenshot({ path: path.join(OUT, f) });
};
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const boot = async (page) => {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/print-solid\\.js'); await imp(page, '/modelcraft/dev/print3d\\.js');
  await page.evaluate(() => { window.modelcraft.model.units = 'mm'; const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
};
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('   [http]', r.status(), r.url()); });
  await boot(page);
  const sel = (...ids) => ids.map((id) => ({ t: 'i', id }));

  console.log('== 1: a box 120 x 14 x 8, 6 links');
  const bar = await box(page, 0, 0, 120, 14, 8);
  const before = await state(page, bar);
  const NA = await undoN(page);
  await open(page, sel(bar));
  ok(/Flexi links/.test(await page.textContent(DLG + ' h2')), 'the window opens from the command');
  ok((await page.inputValue('[data-flx="links"]')) === '6', 'it starts at 6 links');
  const shown = [];
  for (const k of ['gap', 'head', 'neck', 'clear', 'cover']) shown.push(await page.inputValue(`[data-flx="${k}"]`));
  ok(shown.join() === '0.6 mm,5 mm,2.4 mm,0.35 mm,1.2 mm', 'start values: ' + shown.join(', '));
  const l1 = await line(page);
  ok(/Links: 6\. Joints: 5\. Thinnest wall: 1\.2/.test(l1), 'the line says: ' + l1);
  ok((await list(page)).length === 0 && !(await page.isDisabled('[data-flx="apply"]')), 'no cut left out, Make links on');
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  await apply(page);
  const r = await state(page, bar);
  ok((await undoN(page)) === NA + 1, 'one undo step');
  ok(r.n === 1 && r.name === before.name && r.closed && r.bad === 0, `still one object "${r.name}", closed`);
  const xs = r.parts.sort((a, b) => a.min[0] - b.min[0]);
  const face = [1, 2, 3, 4, 5].map((i) => (i * (120 - 5 * 0.6)) / 6 + (i - 1) * 0.6);   // where each gap starts
  ok(xs.length === 6 && face.every((c, i) => near(xs[i + 1].min[0], c + 0.6, 2e-3) && near(xs[i].max[0], c + 0.6 + 5, 2e-3) && r.xv.some((x) => near(x, c, 2e-3))),
    'five gaps of 0.6 across the bar, each with a 5 mm head reaching past it: links start at ' + xs.map((p) => p.min[0].toFixed(2)).join(', '));
  ok(xs.slice(0, 5).every((p, i) => p.max[0] > xs[i + 1].min[0] + 4.9), 'every head reaches into the next link');
  ok(/Flexi links: links: 6, joints: 5\./.test(await text(page)), 'a line is printed');
  await shot(page, '02-done.png');
  await page.evaluate(() => window.ccInput.run('camera.xray'));
  await shot(page, '03-xray-top.png', true);
  await page.evaluate(() => window.ccInput.run('camera.xray'));

  console.log('== 2: print check');
  ok(r.rep.ok && r.rep.shells === 6 && r.rep.problems.length === 0, `print check: ${r.rep.shells} shells, problems: ${r.rep.problems.join(',') || 'none'}`);

  console.log('== 6: Undo; save, reload');
  const snap = await page.evaluate(() => window.modelcraft.model.snapshot());
  await page.evaluate(() => window.modelcraft.model.undo());
  const u = await state(page, bar);
  ok(u.parts.length === 1 && u.faces === 6 && near(u.vol, 120 * 14 * 8, 1e-3) && u.name === before.name, 'one Undo brings the whole bar back (6 faces)');
  await boot(page);
  await page.evaluate((s) => window.modelcraft.model.load(JSON.parse(s)), snap);
  const back = await state(page, bar);
  ok(back.parts.length === 6 && back.closed && back.bad === 0 && near(back.vol, r.vol, 1e-3), 'saved, page reloaded, read back: still 6 pieces, closed');
  await page.evaluate(() => { const m = window.modelcraft.model; m.change('clear', (mm) => { mm.root.insts.clear(); }); });
  const NB = await undoN(page);

  console.log('== 3: head too big');
  const bar2 = await box(page, 0, 0, 120, 14, 8);
  const NC = await undoN(page);
  await open(page, sel(bar2));
  await setv(page, 'head', '11');
  const li = await list(page);
  ok(li.length === 5 && li.every((s) => /too narrow/.test(s)), 'head 11: all five cuts listed: ' + li[0]);
  ok(await page.isDisabled('[data-flx="apply"]') && /No joint can be made/.test(await errTxt(page)), 'Make links off: ' + await errTxt(page));
  await page.screenshot({ path: path.join(OUT, '04-narrow.png') });
  await setv(page, 'head', '9');
  ok(/Joints: 5/.test(await line(page)), 'head 9 fits a 14 wide bar (9 + 0.7 + 2.4 = 12.1)');
  await setv(page, 'head', '5'); await setv(page, 'links', 20);
  ok(/closer than/.test(await errTxt(page)) && await page.isDisabled('[data-flx="apply"]'), '20 links: ' + await errTxt(page));
  await setv(page, 'links', 6); await setv(page, 'swing', 45);
  ok(/would fall apart/.test(await errTxt(page)), 'swing 45: ' + await errTxt(page));
  await setv(page, 'swing', 10);
  await page.selectOption('[data-flx="by"]', 'length'); await settled(page);
  ok(/Links: 5\./.test(await line(page)) && await page.isHidden('[data-flx="links"]'), 'link length 20: ' + await line(page));
  await page.click(DLG + ' [data-key="cancel"]'); await gone(page);
  ok((await undoN(page)) === NC, 'Cancel changes nothing');
  await reset(page, NB);

  console.log('== 4: a fish');
  const fish = await prism(page, [[0, -4], [30, -12], [60, -10], [82, -3], [92, -3], [105, -10], [105, 10], [92, 3], [82, 3], [60, 10], [30, 12], [0, 4]], 8);
  await open(page, sel(fish));
  const fl = await list(page);
  ok(/Links: 4\. Joints: 3\./.test(await line(page)) && fl.length === 1 && /Cut 4, .*too narrow/.test(fl[0]), `${await line(page)} / ${fl.join(' | ')}`);
  await page.screenshot({ path: path.join(OUT, '05-fish-dialog.png') });
  await apply(page);
  const f = await state(page, fish);
  ok(f.rep.ok && f.parts.length === 4 && near(Math.max(...f.parts.map((p) => p.max[0])), 105, 1e-3), '4 closed pieces, the tail stays on its link');
  ok(/Cuts not made: 1\./.test(await text(page)), 'the line says a cut was left out');
  await page.evaluate(() => window.ccInput.run('camera.xray'));
  await shot(page, '06-fish-xray-top.png', true);
  await page.evaluate(() => window.ccInput.run('camera.xray'));
  await reset(page, NB);

  console.log('== 5: a bar along Y');
  const ybar = await box(page, 0, 0, 14, 120, 8);
  await open(page, sel(ybar));
  ok(/Links: 6\. Joints: 5\./.test(await line(page)), 'longest side: ' + await line(page));
  await page.selectOption('[data-flx="dir"]', 'x'); await settled(page);
  ok(await page.isDisabled('[data-flx="apply"]'), 'Along X on this bar is refused: ' + await errTxt(page));
  await page.selectOption('[data-flx="dir"]', 'y'); await settled(page);
  await apply(page);
  const y = await state(page, ybar);
  const ys = y.parts.sort((a, b) => a.min[1] - b.min[1]);
  ok(y.rep.ok && ys.length === 6 && near(y.vol, r.vol, 0.05) && ys.every((p, i) => near(p.min[1], xs[i].min[0], 2e-3) && near(p.max[1], xs[i].max[0], 2e-3)), 'along Y: the same six links, turned');
  await shot(page, '07-y-top.png', true);
  await reset(page, NB);

  console.log('== 6: not a solid');
  // the status line is soon written over: keep every message as it is printed
  const listen = () => page.evaluate(() => { window.__said = []; window.__mo?.disconnect(); window.__mo = new MutationObserver((ms) => { for (const m of ms) { const t = (m.target.textContent || '').trim(); if (t && t.length < 300) window.__said.push(t); } }); window.__mo.observe(document.body, { subtree: true, childList: true, characterData: true }); });
  const said = (re) => page.evaluate((re) => window.__said.some((t) => new RegExp(re).test(t)), re);
  await page.evaluate(() => { const M = window.__M['/modelcraft/dev/model\\.js']; window.modelcraft.model.change('face', (m) => { M.addPolygon(m.root, [[0, 0, 0], [0.05, 0, 0], [0.05, 0.05, 0]], [0, 0, 1]); m.makeGroup(m.root, [...m.root.faces.keys()].map((id) => ({ t: 'f', id })), 'group'); }); });
  const open1 = await page.evaluate(() => [...window.modelcraft.model.root.insts.keys()].at(-1));
  await listen(); await run(page, sel(open1));
  ok(!(await page.$(DLG + '[open]')) && await said('is not a closed solid'), 'an open group: refused in words');
  await listen(); await run(page, []);
  ok(!(await page.$(DLG + '[open]')) && await said('then choose Flexi links'), 'nothing selected: refused in words');
  ok(await page.$('.mc-tools [data-act="flexi-links"]') !== null, 'the Solids menu has the entry');
} catch (e) {
  fail++; console.log('  FAIL crash — ' + (e && e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
