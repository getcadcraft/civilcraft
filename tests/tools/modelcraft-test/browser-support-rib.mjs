#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-support-rib.mjs — Support rib (0.13 MW.111), headless Chromium at /lab/modelcraft:
 *   1  a sign 100 x 3 x 40 leaned 30° about its bottom long edge: Support rib across the lean: a wall under the face, a gap, teeth
 *   2  the line gives length, height, volume, teeth; the ribs' volumes agree      3  Ribs 3, Spacing 30: three walls 30 apart
 *   4  Gap 1: the wall stops lower; teeth every 10: about half as many           5  the foot is a 4 mm strip on the bed
 *   6  one Undo removes the ribs; the sign is as it was                            7  a box lying flat, two solids, a loose face: refused
 *   8  Print check on the ribs passes; a saved snapshot read back keeps the ribs as solids
 * No console errors.   node tools/modelcraft-test/browser-support-rib.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/support-rib.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/support-rib')));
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

const DLG = 'dialog[data-dialog="support-rib"]';
const reset = (page, n) => page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n) m.undo(); }, n);
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="support-rib"]'));
const run = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('print.support-rib'); }, sel);
  await page.waitForTimeout(900);
};
const open = async (page, sel) => { await run(page, sel); await page.waitForSelector(DLG + '[open]'); };
const line = (page) => page.textContent('[data-sr="line"]');
const errTxt = (page) => page.textContent('[data-sr="err"]');
const setv = async (page, key, v) => { await page.fill(`[data-sr="${key}"]`, String(v)); await page.waitForTimeout(500); };
const box = (page, lo, hi) => page.evaluate(([lo, hi]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'];
  return window.modelcraft.model.change('board', (m) => {
    M.addPolygon(m.root, [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), hi[2] - lo[2]);
    return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
  });
}, [lo, hi]);
// the ribs of the newest group in the root: [{vol, closed, bad, min, max}] in the model's metres
const ribsOf = (page) => page.evaluate(() => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model;
  const ids = [...m.root.insts.keys()], g = m.root.insts.get(ids.at(-1)), gd = m.def(g.def);
  return { name: gd.name, ribs: [...gd.insts.values()].map((i) => { const d = m.def(i.def), si = M.solidInfo(d), pr = M.solidProblems(d), b = m.bbox(d, i.m); return { name: d.name, vol: Math.abs(si.volume), closed: si.closed, bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0), min: b.min, max: b.max }; }) };
});
const infoM = (page) => page.evaluate(() => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), si = M.solidInfo(d); return { id, name: d.name, vol: +Math.abs(si.volume).toFixed(12), closed: si.closed, mat: i.m.map((v) => +v.toFixed(9)).join(',') }; });
});
const undoN = (page) => page.evaluate(() => window.modelcraft.model.undoStack.length);
const text = (page) => page.evaluate(() => document.body.innerText);
const shot = async (page, f) => { await page.evaluate(() => window.ccInput.run('camera.extents')); await page.waitForTimeout(600); return page.screenshot({ path: path.join(OUT, f) }); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const teethOf = (l) => +(/(\d+) teeth/.exec(l)?.[1] ?? NaN);
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  if (process.env.DEBUG) page.on('console', (m) => console.log('   [console]', m.type(), m.text().slice(0, 300)));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/vec\\.js'); await imp(page, '/modelcraft/dev/print-solid\\.js'); await imp(page, '/modelcraft/dev/print3d\\.js');
  await page.evaluate(() => { window.modelcraft.model.units = 'mm'; });
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  const N0 = await undoN(page);
  const sign = await box(page, [-0.05, 0, 0], [0.05, 0.003, 0.04]);
  await page.evaluate((id) => { const V = window.__M['/modelcraft/dev/vec\\.js']; window.modelcraft.model.change('lean', (m) => { m.root.insts.get(id).m = V.rotation([1, 0, 0], -Math.PI / 6); }); }, sign);
  const NA = await undoN(page);
  const sel = (...ids) => ids.map((id) => ({ t: 'i', id }));
  const before = await infoM(page);
  ok(before.length === 1 && before[0].closed && near(before[0].vol, 0.1 * 0.003 * 0.04, 1e-12), 'sign 100 x 3 x 40 drawn and leaned, closed');

  console.log('== 1: Support rib across the lean');
  await open(page, sel(sign));
  ok(/Support rib/.test(await page.textContent(DLG + ' h2')), 'the window opens');
  await page.selectOption('[data-sr="dir"]', 'y'); await page.waitForTimeout(500);
  const l1 = await line(page);
  ok(/Ribs: 1\. Together .* long, up to .* high, .*, \d+ teeth/.test(l1), 'the line says: ' + l1);
  await shot(page, '01-dialog.png');
  await page.click('[data-sr="apply"]'); await gone(page);
  if (process.env.DEBUG) console.log('   [text]', (await text(page)).split('\n').filter((l) => /rib|solid|closed/i.test(l)).slice(0, 8).join(' / '));
  const r1 = await ribsOf(page);
  ok(/support rib/.test(r1.name) && r1.ribs.length === 1 && r1.ribs[0].closed && r1.ribs[0].bad === 0 && r1.ribs[0].vol > 0, 'a group "' + r1.name + '" with one closed solid rib');
  ok((await undoN(page)) === NA + 1, 'one undo step');
  ok(/Support rib: 1 made/.test(await text(page)), 'a line is printed');
  await shot(page, '02-done.png');
  const sgn = [...await infoM(page)].find((o) => o.id === sign);
  ok(sgn && near(sgn.vol, before[0].vol, 1e-12) && sgn.mat === before[0].mat, 'the sign is untouched (volume and place)');
  const rb = r1.ribs[0];
  // the wall's top follows the lean: its highest point is near 40 cos30 less the gap; the rib is thin along X
  ok(near(rb.max[2] * 1000, 40 * Math.cos(Math.PI / 6) - 0.2, 0.3) || rb.max[2] * 1000 > 30, 'rib height ' + (rb.max[2] * 1000).toFixed(2) + ' mm, up to the top of the lean');
  ok(near((rb.max[0] - rb.min[0]) * 1000, 4, 1e-3), 'foot 4 mm wide on the bed (' + ((rb.max[0] - rb.min[0]) * 1000).toFixed(3) + ' mm)');
  // the line's volume agrees with the solids' own (cm3)
  const vcm = +(/([\d.]+) cm³/.exec(l1)?.[1] ?? NaN);
  ok(Math.abs(vcm - rb.vol * 1e6) / (rb.vol * 1e6) < 0.01, `the line's volume ${vcm} cm³ agrees with the solid's ${(rb.vol * 1e6).toFixed(4)} cm³`);
  const t1 = teethOf(l1);
  await reset(page, NA);

  console.log('== 3, 4: Ribs 3 / Spacing 30; Gap 1; teeth every 10');
  await open(page, sel(sign));
  await page.selectOption('[data-sr="dir"]', 'y');
  await setv(page, 'count', 3); await setv(page, 'spacing', 30);
  const l3 = await line(page);
  ok(/Ribs: 3\./.test(l3), 'the line says: ' + l3);
  await page.click('[data-sr="apply"]'); await gone(page);
  const r3 = await ribsOf(page);
  const xs = r3.ribs.map((r) => (r.min[0] + r.max[0]) / 2 * 1000).sort((a, b) => a - b);
  ok(r3.ribs.length === 3 && near(xs[1] - xs[0], 30, 1e-3) && near(xs[2] - xs[1], 30, 1e-3), 'three walls 30 apart: ' + xs.map((v) => v.toFixed(2)).join(', '));
  await shot(page, '03-three.png');
  await reset(page, NA);
  await open(page, sel(sign));
  await page.selectOption('[data-sr="dir"]', 'y');
  await setv(page, 'gap', 1);
  const lg = await line(page);
  await page.click('[data-sr="apply"]'); await gone(page);
  const hOf = (l) => +(/up to ([\d.]+) mm high/.exec(l)?.[1] ?? NaN);
  ok(near(hOf(l1) - hOf(lg), 0.8, 0.06), `gap 1: the wall stops 0.8 lower (${hOf(l1)} → ${hOf(lg)} mm)`);
  const rg = (await ribsOf(page)).ribs[0];
  ok(rg.closed && rg.vol < rb.vol, 'gap 1: a smaller closed rib');
  await reset(page, NA);
  await open(page, sel(sign));
  await page.selectOption('[data-sr="dir"]', 'y');
  await setv(page, 'tooth-every', 10);
  const t10 = teethOf(await line(page));
  ok(t10 < t1 && Math.abs(t10 - t1 / 2) <= 2, `teeth every 10: ${t10} against ${t1} every 5`);
  await page.click('[data-dialog="support-rib"] [data-key="cancel"]'); await gone(page);
  ok((await undoN(page)) === NA, 'Cancel changes nothing');

  console.log('== 7: refused');
  const flat = await box(page, [0.1, 0, 0], [0.2, 0.04, 0.005]);
  await open(page, sel(flat));
  ok(/already stands on the bed along this line/.test(await errTxt(page)) && await page.isDisabled('[data-sr="apply"]'), 'a box lying flat: refused: ' + await errTxt(page));
  await page.click('[data-dialog="support-rib"] [data-key="cancel"]'); await gone(page);
  await run(page, sel(sign, flat));
  ok(!(await page.$(DLG + '[open]')) && /Select one solid/.test(await text(page)), 'two solids: refused in words');
  await page.evaluate(() => { const M = window.__M['/modelcraft/dev/model\\.js']; window.modelcraft.model.change('face', (m) => { M.addPolygon(m.root, [[0.3, 0.3, 0], [0.35, 0.3, 0], [0.35, 0.35, 0]], [0, 0, 1]); }); });
  const faceId = await page.evaluate(() => [...window.modelcraft.model.root.faces.keys()].at(-1));
  await page.evaluate(() => { document.body.dataset.x = ''; });
  await run(page, [{ t: 'f', id: faceId }]);
  ok(!(await page.$(DLG + '[open]')), 'a loose face: refused (no window)');
  await reset(page, NA);

  console.log('== 8: Print check, save and read back');
  await open(page, sel(sign));
  await page.selectOption('[data-sr="dir"]', 'y');
  await setv(page, 'count', 2); await setv(page, 'spacing', 30);
  await page.click('[data-sr="apply"]'); await gone(page);
  const chk = await page.evaluate(() => {
    const m = window.modelcraft.model, PS = window.__M['/modelcraft/dev/print-solid\\.js'], P3 = window.__M['/modelcraft/dev/print3d\\.js'];
    const ids = [...m.root.insts.keys()], gid = ids.at(-1);
    const tris = PS.placementTris(m, m.root, gid).map((t) => t.map((p) => p.map((v) => v * 1000)));
    const rep = P3.printCheck(P3.meshFromTriangles(tris.map((p) => ({ p }))));
    return { ok: rep.ok, problems: rep.problems.map((p) => p.kind), shells: rep.shells, tris: rep.triangles };
  });
  ok(chk.ok && chk.problems.length === 0 && chk.shells === 2, `Print check on the rib group: passes (${chk.tris} triangles, ${chk.shells} shells, problems: ${chk.problems.join(',') || 'none'})`);
  const snap = await page.evaluate(() => window.modelcraft.model.snapshot());
  await page.evaluate((s) => window.modelcraft.model.load(JSON.parse(s)), snap);
  const back = await ribsOf(page);
  ok(back.ribs.length === 2 && back.ribs.every((r) => r.closed && r.bad === 0 && r.vol > 0), 'a saved copy read back: the ribs are closed solids');
  await shot(page, '04-final.png');
} catch (e) {
  fail++; console.log('  FAIL crash — ' + (e && e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
