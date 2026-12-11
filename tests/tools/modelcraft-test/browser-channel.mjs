#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-channel.mjs — Channel (0.14 MW.151), headless Chromium at /lab/modelcraft:
 *   1  a box 100 x 40 x 40 and a line between two off-centre points on its small faces: Work out (diameter 6, wall 2, bend 10)
 *      shows the figures, OK cuts: round holes at both points, the tunnel in the middle (section picture), the line gone
 *   2  an L-shaped solid, line between the two far faces: a round bend, tightest bend at or above the typed one
 *   3  Wall 30: no way, the wall that would work is named, OK off      4  an end 10 off the solid: the end is named
 *   5  Keep the centre line: a chain of edges lies in the tunnel
 *   6  one Undo brings solid and line back; only a solid, or two solids: refused in words; save and load: still a solid
 * No console errors.   node tools/modelcraft-test/browser-channel.mjs [--out <dir>]
 * Run as root under flock /var/lock/cadcraft-browser.lock. Shots in tmp/shots/channel.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/channel')));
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
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="channel"]'));
const run = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('edit.channel'); }, sel);
  await page.waitForTimeout(700);
};
const open = async (page, sel) => { await run(page, sel); await page.waitForSelector('dialog[data-dialog="channel"][open]'); };
const txt = (page, k) => page.textContent(`[data-chn="${k}"]`);
const off = (page) => page.evaluate(() => document.querySelector('[data-chn="apply"]').disabled);
const fill = async (page, d, w, b) => { await page.fill('[data-chn="diameter"]', d); await page.fill('[data-chn="wall"]', w); await page.fill('[data-chn="bend"]', b); };
const work = async (page) => {
  await page.click('[data-chn="work"]');
  await page.waitForFunction(() => { const l = document.querySelector('[data-chn="line"]').textContent, e = document.querySelector('[data-chn="err"]').textContent; return e || /long/.test(l); }, null, { timeout: 60000 });
  return { line: await txt(page, 'line'), err: await txt(page, 'err') };
};
const cancel = async (page) => { await page.click('[data-key="cancel"]'); await gone(page); };
const solid = (page, name, outline, z0, z1) => page.evaluate(([name, o, z0, z1]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'], V = window.__M['/modelcraft/dev/vec\\.js'];
  const n = o.length, at = (i, z) => [o[i % n][0], o[i % n][1], z], polys = [];
  for (let i = 0; i < n; i++) polys.push([at(i, z0), at(i + 1, z0), at(i + 1, z1), at(i, z1)]);
  polys.push(o.map((p, i) => at(i, z1)), o.map((p, i) => at(i, z0)).reverse());
  return window.modelcraft.model.change('solid', (m) => { const d = M.meshDef(m, polys, name, 'group'); return m.place(m.root, d.id, V.translation([0, 0, 0])); });
}, [name, outline, z0, z1]);
const draw = (page, p, q) => page.evaluate(([p, q]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'];
  return window.modelcraft.model.change('line', (m) => M.addEdge(m.root, p, q));
}, [p, q]);
const info = (page, id) => page.evaluate((id) => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model, i = m.root.insts.get(id), d = m.def(i.def), si = M.solidInfo(d), pr = M.solidProblems(d);
  return { name: d.name, kind: d.kind, closed: si.closed, vol: Math.abs(si.volume), bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0), verts: [...d.verts.values()], edges: m.root.edges.size, faces: m.root.faces.size };
}, id);
const rootEdges = (page) => page.evaluate(() => { const d = window.modelcraft.model.root; return [...d.edges.values()].map((e) => [d.verts.get(e.a), d.verts.get(e.b)]); });
const sel = (iid, eids) => [{ t: 'i', id: iid }, ...eids.map((id) => ({ t: 'e', id }))];
const undoN = (page) => page.evaluate(() => window.modelcraft.model.undoStack.length);
const reset = (page, n) => page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n) m.undo(); }, n);
const text = (page) => page.evaluate(() => document.body.innerText);
const shot = (page, f) => page.screenshot({ path: path.join(OUT, f) });
const view = async (page, cmd) => { await page.evaluate((c) => { window.modelcraft.host.setSel([]); window.ccInput.run(c); window.ccInput.run('camera.extents'); }, cmd); await page.waitForTimeout(900); };
const cutAway = (page, z) => page.evaluate((z) => { const m = window.modelcraft.model; m.change('section', (mm) => { mm.activeSection = mm.addSection([0, 0, z], [0, 0, 1]); }); }, z);
const bend = (line) => +(line.match(/tightest bend ([\d.]+) mm/) || [])[1];
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/vec\\.js');
  await page.evaluate(() => { window.modelcraft.model.units = 'mm'; document.querySelector('[data-hint]').hidden = true; });

  ok(await page.$('[data-act="channel"]') !== null, 'Channel is in the Solids menu');
  const box = await solid(page, 'Lamp foot', [[-0.05, -0.02], [0.05, -0.02], [0.05, 0.02], [-0.05, 0.02]], 0, 0.04);
  const IN = [-0.05, 0.006, 0.024], EXIT = [0.05, -0.007, 0.015];
  const line = await draw(page, IN, EXIT);
  const V0 = 0.1 * 0.04 * 0.04;
  const NA = await undoN(page);

  console.log('== 1: the box');
  await open(page, sel(box, line));
  ok(await off(page), 'OK is off before Work out');
  await shot(page, '01-dialog.png');
  await fill(page, '6', '2', '10');
  const w1 = await work(page);
  ok(!w1.err && /Channel [\d.]+ mm long, thinnest wall [\d.]+ mm, tightest bend [\d.]+ mm, grid [\d.]+ mm/.test(w1.line), 'the figures: ' + (w1.line || w1.err));
  ok(!(await off(page)), 'OK is on');
  await shot(page, '02-figures.png');
  await page.fill('[data-chn="wall"]', '2.5');
  ok(await off(page) && !(await txt(page, 'line')), 'a changed number: OK off again until worked out');
  await page.fill('[data-chn="wall"]', '2');
  await work(page);
  await page.click('[data-chn="apply"]'); await gone(page);
  let b = await info(page, box);
  const len = +w1.line.match(/Channel ([\d.]+) mm/)[1] / 1000, removed = V0 - b.vol;
  ok(b.closed && b.bad === 0, 'the box is still a closed solid');
  ok(Math.abs(removed / (Math.PI * 0.003 ** 2 * len) - 1) < 0.05, `volume fell by ${(removed * 1e9).toFixed(0)} mm3, pi r2 L = ${(Math.PI * 9 * len * 1000).toFixed(0)}`);
  const rim = (at) => b.verts.filter((v) => Math.abs(v[0] - at[0]) < 2e-6 && Math.abs(Math.hypot(v[1] - at[1], v[2] - at[2]) - 0.003) < 0.0002).length;
  ok(rim(IN) >= 8 && rim(EXIT) >= 8, `a round hole 6 across at each of the two points (${rim(IN)} and ${rim(EXIT)} rim corners)`);
  const inner = b.verts.filter((v) => Math.abs(v[0]) < 0.02);
  const worst = Math.max(...inner.map((v) => Math.hypot(v[1], v[2] - 0.02)));
  ok(inner.length > 20 && worst < 0.006, `in the middle part the tunnel runs along the axis (its wall is at most ${(worst * 1000).toFixed(2)} mm from it)`);
  ok(b.name === 'Lamp foot' && b.kind === 'group', 'name and kind kept: ' + b.name);
  ok(b.edges === 0, 'the drawn line is gone');
  ok((await undoN(page)) === NA + 1, 'one undo step');
  ok(/Channel: cut a channel 6 mm across/.test(await text(page)), 'a line is printed');
  await page.addStyleTag({ content: '.mc-first, [data-first-model], [data-tour-offer] { display: none !important; }' });
  await view(page, 'camera.right'); await shot(page, '03-end-face.png');
  await cutAway(page, 0.0195); await view(page, 'camera.top'); await shot(page, '04-section.png');
  const file = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  await page.evaluate((t) => { window.modelcraft.model.load(JSON.parse(t)); }, file);
  const again = await page.evaluate(() => { const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model; const i = [...m.root.insts.values()][0]; const si = M.solidInfo(m.def(i.def)); return { closed: si.closed, vol: Math.abs(si.volume) }; });
  ok(again.closed && Math.abs(again.vol - b.vol) < 1e-12, 'saved and loaded again: still a solid with its tunnel');

  console.log('== 6: Undo and the refusals of the selection');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/vec\\.js');
  await page.evaluate(() => { const m = window.modelcraft.model; m.load({ ...JSON.parse(JSON.stringify(window.modelcraft.file())) }); const M = window.__M['/modelcraft/dev/model\\.js']; m.change('clear', (mm) => { mm.root.insts.clear(); M.eraseEdges(mm.root, [...mm.root.edges.keys()]); mm.sections.clear(); mm.activeSection = null; }); m.units = 'mm'; document.querySelector('[data-hint]').hidden = true; });
  const box2 = await solid(page, 'Foot', [[-0.05, -0.02], [0.05, -0.02], [0.05, 0.02], [-0.05, 0.02]], 0, 0.04);
  const line2 = await draw(page, IN, EXIT);
  const NB = await undoN(page);
  await open(page, sel(box2, line2)); await work(page); await page.click('[data-chn="apply"]'); await gone(page);
  await page.evaluate(() => window.modelcraft.model.undo());
  let u = await info(page, box2);
  ok(Math.abs(u.vol - V0) < 1e-12 && u.edges === 1 && (await undoN(page)) === NB, 'one Undo brings the whole box and the drawn line back');
  await run(page, [{ t: 'i', id: box2 }]);
  ok(!(await page.$('dialog[data-dialog="channel"][open]')) && /Select one solid and the line/.test(await text(page)), 'only a solid: refused, says what to select');
  const other = await solid(page, 'Other', [[0.1, 0], [0.12, 0], [0.12, 0.02], [0.1, 0.02]], 0, 0.02);
  await page.evaluate(() => { document.querySelectorAll('[data-log], .mc-log').forEach((e) => { e.textContent = ''; }); });
  await run(page, [{ t: 'i', id: box2 }, { t: 'i', id: other }]);
  ok(!(await page.$('dialog[data-dialog="channel"][open]')) && /Select one solid and the line/.test(await text(page)), 'two solids: refused in the same words');

  console.log('== 3: Wall 30');
  await open(page, sel(box2, line2));
  await fill(page, '6', '30', '10');
  const w3 = await work(page);
  ok(/There is no way with this wall\. There is a way with a wall of [\d.]+ mm/.test(w3.err), 'says: ' + w3.err);
  ok(await off(page), 'OK stays off');
  await shot(page, '05-no-way.png');
  await cancel(page);

  console.log('== 4: an end 10 off the solid');
  const floating = await draw(page, [-0.05, -0.008, 0.012], [0.06, 0.008, 0.03]);
  await open(page, sel(box2, floating)); const w4 = await work(page);
  ok(/The last end of the line is not on the solid: it is 10 mm away/.test(w4.err) && await off(page), 'refused: ' + w4.err);
  await cancel(page);
  const floating2 = await draw(page, [-0.06, -0.012, 0.03], [0.05, 0.012, 0.008]);
  await open(page, sel(box2, floating2)); const w4b = await work(page);
  ok(/The first end of the line/.test(w4b.err), 'the other end first: ' + w4b.err);
  await cancel(page);

  console.log('== 2 and 5: an L-shaped solid, Keep the centre line');
  await reset(page, NB - 2);
  const ell = await solid(page, 'Corner', [[0, 0], [0.1, 0], [0.1, 0.04], [0.04, 0.04], [0.04, 0.1], [0, 0.1]], 0, 0.04);
  const chain = [...await draw(page, [0.1, 0.02, 0.02], [0.13, 0.13, 0.02]), ...await draw(page, [0.13, 0.13, 0.02], [0.02, 0.1, 0.02])];
  const VL = (0.1 * 0.04 + 0.04 * 0.06) * 0.04;
  await open(page, sel(ell, chain));
  await page.check('[data-chn="keep"]');
  await fill(page, '6', '2', '10');
  const w2 = await work(page);
  ok(!w2.err && bend(w2.line) >= 10, 'a chain of two edges; tightest bend ' + bend(w2.line) + ' mm: ' + (w2.line || w2.err));
  await page.click('[data-chn="apply"]'); await gone(page);
  const l = await info(page, ell);
  ok(l.closed && l.bad === 0 && l.vol < VL, 'the L is cut and still a solid');
  const es = await rootEdges(page);
  const pts = es.flat();
  const within = pts.every((p) => p[0] >= -1e-9 && p[1] >= -1e-9 && p[0] <= 0.1 + 1e-9 && p[1] <= 0.1 + 1e-9 && !(p[0] > 0.04 && p[1] > 0.04) && Math.abs(p[2] - 0.02) < 0.006);
  ok(es.length > 30 && within && (await info(page, ell)).faces === 0, `Keep the centre line: ${es.length} edges inside the L, the drawn chain gone, no face made`);
  const ends = new Map(); for (const [p, q] of es) for (const v of [p, q]) ends.set(v.join(), (ends.get(v.join()) || 0) + 1);
  ok([...ends.values()].filter((n) => n === 1).length === 2 && [...ends.values()].every((n) => n <= 2), 'the edges make one chain');
  await cutAway(page, 0.0199); await view(page, 'camera.top'); await shot(page, '06-L-section.png');
} catch (e) {
  fail++; console.log('  FAIL crash — ' + (e && e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
