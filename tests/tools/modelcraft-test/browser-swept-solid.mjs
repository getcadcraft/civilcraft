#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-swept-solid.mjs — Swept solid (0.14 MW.122), headless Chromium at /lab/modelcraft:
 *   1  a box 20 x 20 x 20 slid 30 along X (opened from the Solids menu): 50 x 20 x 20, 20000 mm3 shown, the box still there
 *   2  slid by (30, 30, 0): 32000 mm3        3  an L slid along X: not its bounding box
 *   4  turned 90 about the Z line through a vertical edge: steps and gap said, volume within 1 % of 20 x (400 + 200 pi)
 *   5  gap 0.01: more steps, closer          6  an open shell and angle 0: refused in words
 *   7  one Undo removes it; save and reopen: an ordinary solid that Union takes
 *   8  From two points (clicked in the view) fills the move; the axis from two picked points; Esc closes
 *   9  a group of two overlapping solids is swept as their union
 * No console errors.   node tools/modelcraft-test/browser-swept-solid.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/swept.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/swept')));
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

const box = (page, lo, hi) => page.evaluate(([lo, hi]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'];
  return window.modelcraft.model.change('board', (m) => {
    const before = new Set(m.root.faces.keys());
    M.addPolygon(m.root, [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), hi[2] - lo[2]);
    return m.makeGroup(m.root, [...m.root.faces.keys()].filter((f) => !before.has(f)).map((f) => ({ t: 'f', id: f })), 'group');
  });
}, [lo, hi]);
const undoN = (page) => page.evaluate(() => window.modelcraft.model.undoStack.length);
const reset = (page, n) => page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n) m.undo(); }, n);
const text = (page) => page.evaluate(() => document.body.innerText);
const shot = (page, f) => page.screenshot({ path: path.join(OUT, f) });
const near = (a, b, t) => Math.abs(a - b) <= t;
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="swept"]'));
const select = (page, ids) => page.evaluate((ids) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))); }, ids);
const settled = (page) => page.waitForFunction(() => { const l = document.querySelector('[data-sw="line"]'), e = document.querySelector('[data-sw="err"]'); return l && ((l.textContent && !/Working/.test(l.textContent)) || e.textContent); }, null, { timeout: 60000 });
const open = async (page, id) => {
  await select(page, [id]);
  await page.evaluate(() => window.ccInput.run('edit.swept-solid'));
  await page.waitForSelector('dialog[data-dialog="swept"][open]');
  await settled(page);
};
const set = async (page, name, value) => { await page.fill(`[data-sw="${name}"]`, value); await settled(page); };
const pickSel = async (page, name, value) => { await page.selectOption(`[data-sw="${name}"]`, value); await settled(page); };
const txt = (page, name) => page.textContent(`[data-sw="${name}"]`);
const make = async (page) => { const n = (await info(page)).length; await page.click('[data-sw="apply"]'); await gone(page); await page.waitForFunction((n) => window.modelcraft.model.root.insts.size > n, n); };
const swept = async (page) => (await info(page)).filter((o) => /^Swept/.test(o.name)).at(-1);
const fmtSize = (o) => o.size.map((v) => +(v * 1000).toFixed(3)).join(' x ');
// the screen place of a model point, for a real click in the view
const screenOf = (page, p) => page.evaluate((p) => {
  const { view, cam } = window.modelcraft, c = view.over || document.querySelector('.mc-over, [data-over], .mc-view canvas:last-of-type');
  const r = c.getBoundingClientRect(), s = cam.project(p, cam.viewProj());
  return [r.left + s[0], r.top + s[1]];
}, p);

try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/vec\\.js');
  await page.evaluate(() => { window.modelcraft.model.units = 'mm'; const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  const cube = await box(page, [0, 0, 0], [0.02, 0.02, 0.02]);
  const NA = await undoN(page);

  console.log('== 1: slide 30 along X, from the Solids menu');
  await select(page, [cube]);
  await page.evaluate(() => window.ccInput.run('camera.extents'));
  await page.click('[data-solid-menu] > summary');
  await page.click('[data-act="swept-solid"]');
  await page.waitForSelector('dialog[data-dialog="swept"][open]');
  await settled(page);
  ok(/distance is zero/.test(await txt(page, 'err')) && await page.isDisabled('[data-sw="apply"]'), 'nothing typed yet: ' + await txt(page, 'err'));
  await set(page, 'dx', '30');
  const l1 = await txt(page, 'line');
  ok(/20[,. ]?000 mm³/.test(l1), 'the window says: ' + l1);
  await shot(page, '01-slide-window.png');
  await make(page);
  let s = await swept(page);
  const all = await info(page);
  ok(s && s.closed && fmtSize(s) === '50 x 20 x 20' && near(s.vol, 2e-5, 1e-9), `${s?.name}: ${s && fmtSize(s)} mm, volume ${s?.vol}`);
  ok(all.some((o) => o.id === cube && fmtSize(o) === '20 x 20 x 20') && all.length === 2, 'the box is still there');
  ok(s.faces === 6, 'flat sides are single faces: ' + s.faces);
  ok((await undoN(page)) === NA + 1, 'one undo step');
  ok(/Made Swept/.test(await text(page)), 'a line is printed');
  await page.evaluate(() => window.ccInput.run('camera.extents'));
  await shot(page, '02-slid.png');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size === 1);
  ok(true, 'Ctrl+Z removes the swept solid in one step');

  console.log('== 2: slide (30, 30, 0)');
  await open(page, cube);
  await set(page, 'dx', '30'); await set(page, 'dy', '30');
  ok(/32[,. ]?000 mm³/.test(await txt(page, 'line')), await txt(page, 'line'));
  await make(page);
  s = await swept(page);
  ok(s.closed && near(s.vol, 3.2e-5, 1e-9) && s.faces === 8, `six-sided prism: faces ${s.faces}, volume ${s.vol}`);
  await reset(page, NA);

  console.log('== 3: an L slid along X');
  const L = await page.evaluate(() => {
    const M = window.__M['/modelcraft/dev/model\\.js'];
    return window.modelcraft.model.change('L', (m) => {
      const before = new Set(m.root.faces.keys());
      M.addPolygon(m.root, [[0.1, 0, 0], [0.14, 0, 0], [0.14, 0.01, 0], [0.11, 0.01, 0], [0.11, 0.04, 0], [0.1, 0.04, 0]], [0, 0, 1]);
      M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 0.005);
      return m.makeGroup(m.root, [...m.root.faces.keys()].filter((f) => !before.has(f)).map((f) => ({ t: 'f', id: f })), 'group');
    });
  });
  await open(page, L);
  await set(page, 'dx', '10');
  await make(page);
  s = await swept(page);
  ok(s.closed && near(s.vol, 5500e-9, 1e-11) && fmtSize(s) === '50 x 40 x 5', `L: ${fmtSize(s)} mm, ${(s.vol * 1e9).toFixed(1)} mm3 (box would be 10000)`);
  await reset(page, NA);

  console.log('== 4: turned 90 about a vertical edge');
  const want = 20 * (400 + 200 * Math.PI) * 1e-9;
  await open(page, cube);
  await pickSel(page, 'move', 'turn');
  const st4 = await txt(page, 'steps');
  ok(/Made from 10 steps; the result is at most 0\.087 mm inside .* at most 0\.\d+ mm outside/.test(st4), st4);
  await shot(page, '03-turn-window.png');
  await make(page);
  s = await swept(page);
  const e4 = Math.abs(s.vol - want);
  ok(s.closed && e4 < want * 0.01 && s.bad === 0, `quarter turn: ${(s.vol * 1e9).toFixed(1)} mm3, hand value ${(want * 1e9).toFixed(1)}; ${fmtSize(s)} mm`);
  await page.evaluate(() => window.ccInput.run('camera.extents'));
  await shot(page, '04-turned.png');
  await reset(page, NA);

  console.log('== 5: gap 0.01');
  await open(page, cube);
  await pickSel(page, 'move', 'turn');
  await set(page, 'gap', '0.01 mm');
  const st5 = await txt(page, 'steps');
  ok(/Made from 30 steps/.test(st5), st5);
  await make(page);
  s = await swept(page);
  ok(s.closed && Math.abs(s.vol - want) < e4 / 5, `closer: ${(s.vol * 1e9).toFixed(1)} mm3`);
  await reset(page, NA);

  console.log('== 6: refused in words');
  await open(page, cube);
  await pickSel(page, 'move', 'turn');
  await set(page, 'angle', '0');
  ok(/angle is zero/.test(await txt(page, 'err')) && await page.isDisabled('[data-sw="apply"]'), await txt(page, 'err'));
  await page.click('[data-dialog="swept"] [data-key="cancel"]'); await gone(page);
  const openShell = await box(page, [0.2, 0, 0], [0.22, 0.02, 0.02]);
  await page.evaluate((id) => window.modelcraft.model.change('open', (m) => { const d = m.def(m.root.insts.get(id).def); d.faces.delete([...d.faces.keys()][0]); }), openShell);
  await select(page, [openShell]);
  await page.evaluate(() => window.ccInput.run('edit.swept-solid'));
  await page.waitForTimeout(800);
  ok(!(await page.$('dialog[data-dialog="swept"]')) && /is not a closed solid/.test(await text(page)), 'open shell: no window, refused in words');
  await select(page, []);
  await page.evaluate(() => window.ccInput.run('edit.swept-solid'));
  await page.waitForTimeout(500);
  ok(/Select one solid first/.test(await text(page)), 'nothing selected: refused in words');
  await reset(page, NA);

  console.log('== 8: two picked points; Esc');
  await page.evaluate(() => { window.ccInput.run('view.top'); window.ccInput.run('camera.extents'); });
  await page.evaluate(() => { const { cam, view } = window.modelcraft; cam.target = [0.01, 0.01, 0]; view.invalidate(); });
  await page.waitForTimeout(500);
  await open(page, cube);
  const clickAt = async (p) => { const [x, y] = await screenOf(page, p); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(250); };
  await page.click('[data-sw="pick-slide"]');
  await clickAt([0, 0, 0.02]); await clickAt([0.02, 0, 0.02]);
  await settled(page);
  const dx = await page.inputValue('[data-sw="dx"]'), dy = await page.inputValue('[data-sw="dy"]');
  ok(dx === '20 mm' && dy === '0 mm', `From two points: X ${dx}, Y ${dy}; ${await txt(page, 'line')}`);
  await pickSel(page, 'move', 'turn');
  await pickSel(page, 'axis', 'pts');
  ok(/Pick the two points/.test(await txt(page, 'err')), await txt(page, 'err'));
  await page.click('[data-sw="pick-axis"]');
  await clickAt([0, 0, 0.02]); await clickAt([0.02, 0, 0.02]);
  await settled(page);
  ok(/From \(0 mm, 0 mm, 20 mm\) to \(20 mm, 0 mm, 20 mm\)/.test(await txt(page, 'pts')) && /Made from \d+ steps/.test(await txt(page, 'steps')), `${await txt(page, 'pts')} ${await txt(page, 'line')}`);
  await shot(page, '05-picked-axis.png');
  await page.focus('[data-sw="angle"]');
  await page.keyboard.press('Escape');
  await gone(page);
  ok((await info(page)).length === 1, 'Esc closes the window and makes nothing');

  console.log('== 7: save and reopen');
  await open(page, cube);
  await pickSel(page, 'move', 'turn');
  await make(page);
  s = await swept(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const saved = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(saved);
  await page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });
  await page.setInputFiles('[data-file-open]', saved);
  await page.waitForTimeout(2500);
  const back = await swept(page);
  ok(back && back.closed && near(back.vol, s.vol, 1e-12) && back.bad === 0, `reopened: ${back?.name}, closed ${back?.closed}, volume ${back && (back.vol * 1e9).toFixed(1)} mm3`);
  const both = await info(page);
  await select(page, both.map((o) => o.id));
  await page.evaluate(() => window.ccInput.run('organize.union'));
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size === 1, null, { timeout: 60000 }).catch(() => {});
  const u = await info(page);
  ok(u.length === 1 && u[0].closed && near(u[0].vol, s.vol, 1e-9), `Union takes it with the box: ${u.length} solid, ${(u[0].vol * 1e9).toFixed(1)} mm3`);

  console.log('== 9: a group of two overlapping solids (a door with a handle)');
  await page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); m.units = 'mm'; });
  await page.evaluate(() => { const m = window.modelcraft.model; m.units = 'mm'; m.change('clear', () => { for (const id of [...m.root.insts.keys()]) m.root.insts.delete(id); }); });
  const slab = await box(page, [0, 0, 0], [0.1, 0.02, 0.05]);
  const knob = await box(page, [0.08, 0.015, 0.02], [0.09, 0.035, 0.03]);
  const door = await page.evaluate(([a, b]) => window.modelcraft.model.change('door', (m) => m.makeGroup(m.root, [{ t: 'i', id: a }, { t: 'i', id: b }], 'group')), [slab, knob]);
  await open(page, door);
  await set(page, 'dz', '50');
  const l9 = await txt(page, 'line');
  await shot(page, '06-group.png');
  // the slab swept 100 x 20 x 100, and past its face the handle's own column 10 x 15 x 60
  const v9 = 100 * 20 * 100 + 10 * 15 * 60;
  await make(page);
  s = await swept(page);
  ok(s && s.closed && near(s.vol, v9 * 1e-9, 1e-11), `group of two: ${l9}; made ${(s.vol * 1e9).toFixed(1)} mm3, want ${v9}`);
} catch (e) {
  fail++; console.log('  FAIL crash — ' + (e && e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
