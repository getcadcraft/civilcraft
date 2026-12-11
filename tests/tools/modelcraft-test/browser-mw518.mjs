#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw518.mjs — a component that stands on a face and fits it (MW.518) in a real page, headless Chromium at /lab/modelcraft:
 * Stands on in Entity info, the Place tool over a wall (also a wall inside a closed group), Move sliding on the face, Fit to the face with a
 * margin, Fit again after the wall grows, save and open again, one undo per placing.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-mw518.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`). Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw518')));
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const problems = [];
try {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US', acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url().replace(BASE, '')); });
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.modelcraft?.model);
    // the first-visit tip and guide cards lie over the drawing area: out of the way of the clicks
    await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
    await page.addStyleTag({ content: '[class^="mc-guide"] { display: none !important; }' });
  };
  const wait = (ms = 300) => page.waitForTimeout(ms);

  const IMP = () => page.evaluate(async () => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; window.__M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js'); });
  const near = (a, b, t = 1e-9) => Math.abs(a - b) < t;
  /** A wall 4 x 0.2 x 2.7 (a group) and a Panel component (a 0.6 x 0.02 x 0.9 slab and a 0.1 knob), the panel set aside at x 10. */
  const build = () => page.evaluate(() => {
    const M = window.__M, mc = window.modelcraft, m = mc.model;
    const box = (x0, y0, z0, x1, y1, z1, name) => m.change(name, (mm) => {
      const keep = new Set(mm.root.faces.keys());
      M.addPolygon(mm.root, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, 1]);
      const f = [...mm.root.faces.keys()].filter((k) => !keep.has(k)).at(-1);
      M.pushPull(mm.root, f, z1 - z0);
      return mm.makeGroup(mm.root, [...mm.root.faces.keys()].filter((k) => !keep.has(k)).map((k) => ({ t: 'f', id: k })), 'group', name);
    });
    const wall = box(0, 0, 0, 4, 0.2, 2.7, 'Wall');
    const a = box(10, 0, 0, 10.6, 0.02, 0.9, 'Slab'), b = box(10.25, 0.02, 0.4, 10.35, 0.04, 0.5, 'Knob');
    const comp = m.change('comp', (mm) => mm.makeGroup(mm.root, [{ t: 'i', id: a }, { t: 'i', id: b }], 'component', 'Panel'));
    mc.host.changed(); mc.host.setSel([{ t: 'i', id: comp }]);
    return { wall, comp, def: m.root.insts.get(comp).def };
  });
  /** Where a world point is on the page (the drawing area's own pixels + its position). */
  const screen = (p) => page.evaluate((p) => { const mc = window.modelcraft, r = mc.ui.over.getBoundingClientRect(), s = mc.cam.project(p); return [r.left + s[0], r.top + s[1]]; }, p);
  const front = () => page.evaluate(() => { const mc = window.modelcraft; mc.cam.set({ eye: [2, -9, 1.35], target: [2, 0, 1.35], fov: 35, persp: true, height: 6 }); mc.host.changed(); });
  const insts = () => page.evaluate(() => { const m = window.modelcraft.model; return [...m.root.insts].map(([id, i]) => ({ id, def: i.def, name: m.def(i.def).name, m: i.m.slice(), bb: m.bbox(m.def(i.def)) })); });
  const said = () => page.evaluate(() => document.body.innerText);
  const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(); };

  await open();
  await IMP();
  const { wall, comp, def } = await build();
  await wait();
  // 1. Stands on in Entity info
  const opts = await page.$$eval('#mc-stands-on option', (o) => o.map((x) => x.textContent));
  ok(opts.join('|') === 'Nothing|Any face|Upright faces|Level faces', '1. Stands on offers: ' + opts.join(', '));
  await page.selectOption('#mc-stands-on', 'upright'); await wait();
  await page.selectOption('#mc-stands-back', 'y'); await wait();
  ok(await page.evaluate((d) => { const s = window.modelcraft.model.def(d).stands; return s && s.on === 'upright' && s.back === 'y'; }, def), '1. setting stored on the definition (upright, back y)');
  ok(await page.$('#mc-stands-fit') !== null && (await page.$('#mc-stands-margin')) === null, '1. Fit to the face box shown, margin only once it is ticked');
  // 2. place over the wall's front face
  await front(); await wait();
  await page.evaluate(() => window.modelcraft.host.setSel([])); 
  await page.evaluate((d) => window.modelcraft.setTool ? window.modelcraft.setTool('place', d) : window.modelcraft.tools.set('place', d), def);
  const p1 = await screen([1.5, 0, 1.3]);
  await page.mouse.move(p1[0], p1[1]); await wait(250); await page.mouse.move(p1[0] + 2, p1[1] + 1); await wait(300);
  // the tip is drawn on the canvas ("On a face" beside the pointer): read in 01-preview-on-wall.png, not as page text
  await page.screenshot({ path: path.join(OUT, '01-preview-on-wall.png') });
  const nBefore = (await insts()).length;
  await page.mouse.click(p1[0] + 2, p1[1] + 1); await wait(400);
  let list = await insts(); let pl = list.find((i) => i.def === def && i.id !== comp);
  ok(list.length === nBefore + 1 && pl, '2. a copy was placed');
  const nrm = pl ? [pl.m[4], pl.m[5], pl.m[6]] : [0, 0, 0];
  // back = y (the component's own +y points away from the wall's face): its y axis equals the face normal (0,-1,0) to 1e-9
  ok(pl && near(nrm[0], 0) && near(nrm[1], -1) && near(nrm[2], 0), '2. its back axis equals the wall normal (0,-1,0): ' + nrm.map((v) => v.toFixed(12)).join(','));
  const up = pl ? [pl.m[8], pl.m[9], pl.m[10]] : [0, 0, 0];
  ok(pl && near(Math.abs(up[2]), 1) , '2. it stands upright (its z along the blue)');
  const back = pl ? pl.m[13] : 99;
  ok(near(back + 0, 0, 1e-6) || near(Math.abs(back), 0.0, 1e-6), '2. its back plane lies on the wall front (y = 0): ' + back);
  await page.screenshot({ path: path.join(OUT, '02-placed-on-wall.png') });
  // undo is one step
  await undo(); list = await insts();
  ok(list.length === nBefore, '2. one undo takes the placing back');
  await page.keyboard.press('Control+Shift+z'); await wait(); list = await insts();
  ok(list.length === nBefore + 1, '2. redo puts it back');
  // 3. the wall in a closed group (it is one: a group at the root, never opened) - done above; a floor click behaves as before
  await page.evaluate((d) => window.modelcraft.tools.set('place', d), def);
  const pf = await screen([1.5, -3, 0]);
  await page.mouse.move(pf[0], pf[1]); await wait(250); await page.mouse.move(pf[0] + 1, pf[1] + 1); await wait(300);
  await page.screenshot({ path: path.join(OUT, '06-over-ground.png') });   // no tip, an ordinary component
  await page.keyboard.press('Escape'); await wait();
  // 4. Move slides on the wall
  const placedId = (await insts()).find((i) => i.def === def && i.id !== comp).id;
  await page.evaluate((id) => { window.modelcraft.host.setSel([{ t: 'i', id }]); }, placedId); await wait();
  await page.evaluate(() => window.modelcraft.tools.set('move'));
  const bbp = (await insts()).find((i) => i.id === placedId);
  const c0 = await screen([bbp.m[12], 0, 1.0]);
  await page.mouse.move(c0[0], c0[1]); await wait(150); await page.mouse.click(c0[0], c0[1]); await wait(200);
  const c1 = await screen([2.8, 0, 1.0]);
  await page.mouse.move((c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2); await wait(150); await page.mouse.move(c1[0], c1[1]); await wait(250);
  await page.mouse.click(c1[0], c1[1]); await wait(400);
  const moved = (await insts()).find((i) => i.id === placedId);
  ok(moved.m[12] > bbp.m[12] + 0.5 && near(moved.m[13], bbp.m[13], 1e-6) && near(moved.m[5], -1, 1e-9), `4. Move slid it along the wall (x ${bbp.m[12].toFixed(3)} -> ${moved.m[12].toFixed(3)}), still on the face and turned to it`);
  await page.screenshot({ path: path.join(OUT, '03-moved.png') });
  // 5. Fit to the face, margin 50
  await page.evaluate((id) => { window.modelcraft.model.change('d', (m) => { m.root.insts.delete(id); }, []); window.modelcraft.host.setSel([]); window.modelcraft.host.changed(); }, placedId);
  // make the component stretch: ask for the stretch recipe once so its copy has a dyn original (Stretch this copy), then fit
  await page.evaluate((c) => window.modelcraft.host.setSel([{ t: 'i', id: c }]), comp); await wait();
  await page.check('#mc-stands-fit'); await wait();
  await page.fill('#mc-stands-margin', '50 mm'); await page.press('#mc-stands-margin', 'Tab'); await wait();
  const st5 = await page.evaluate((d) => window.modelcraft.model.def(d).stands, def);
  ok(st5.fit === true && near(st5.margin, 0.05, 1e-12), '5. Fit on, margin 50 mm stored as 0.05 m: ' + JSON.stringify(st5));
  await page.evaluate(() => window.modelcraft.host.setSel([]));
  await page.evaluate((d) => window.modelcraft.tools.set('place', d), def);
  await page.mouse.move(p1[0], p1[1]); await wait(250); await page.mouse.move(p1[0] + 2, p1[1] + 1); await wait(300);
  await page.mouse.click(p1[0] + 2, p1[1] + 1); await wait(500);
  const fitted = (await insts()).find((i) => i.def !== def && i.name.startsWith('Panel'));
  ok(fitted && near(fitted.bb.max[0] - fitted.bb.min[0], 3.9, 1e-6) && near(fitted.bb.max[2] - fitted.bb.min[2], 2.6, 1e-6), '5. fitted: ' + (fitted ? (fitted.bb.max[0] - fitted.bb.min[0]).toFixed(6) + ' x ' + (fitted.bb.max[2] - fitted.bb.min[2]).toFixed(6) : 'none') + ' (wall 4 x 2.7, margin 0.05)');
  await page.screenshot({ path: path.join(OUT, '04-fitted.png') });
  // 6. lengthen the wall, Fit again
  if (fitted) {
    await page.evaluate((w) => { const m = window.modelcraft.model; m.change('grow', (mm) => { const d = mm.def(mm.root.insts.get(w).def); for (const p of d.verts.values()) if (p[0] > 3.9) p[0] += 1; }); window.modelcraft.host.changed(); }, wall);
    await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), fitted.id); await wait(500);
    await page.click('#mc-stands-refit'); await wait(500);
    const again = (await insts()).find((i) => i.id === fitted.id);
    ok(near(again.bb.max[0] - again.bb.min[0], 4.9, 1e-6) && near(again.bb.max[2] - again.bb.min[2], 2.6, 1e-6), '6. Fit again after the wall grew by 1: ' + (again.bb.max[0] - again.bb.min[0]).toFixed(6) + ' wide');
    await page.screenshot({ path: path.join(OUT, '05-fit-again.png') });
    // 7. save and open
    const back2 = await page.evaluate((d) => { const mc = window.modelcraft, j = JSON.parse(JSON.stringify(mc.model.toJSON())), M = window.__M, m2 = new M.Model(); m2.load(j); return m2.def(d).stands; }, def);
    ok(back2 && back2.on === 'upright' && back2.fit === true && near(back2.margin, 0.05, 1e-12), '7. saved and opened: the setting is kept');
  }
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
