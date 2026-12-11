#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw514.mjs — the Mirror modifier on a group (MW.514) in a real page, headless Chromium at /lab/modelcraft:
 * add it, tick red then green, turn it off, undo, edit the source and see the mirrored half follow, bake; the stack is the same
 * after a reload through the file.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-mw514.mjs [--out <dir>] [--keep-admin]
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
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw514')));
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

  /** A new box 0.5 × 0.5 × 0.5 with its lowest corner at (2, 0, 0), grouped and selected. */
  const makeGroup = () => page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const mc = window.modelcraft;
    mc.model.change('box', (m) => { M.addPolygon(m.root, [[2, 0, 0], [2.5, 0, 0], [2.5, 0.5, 0], [2, 0.5, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 0.5); });
    const iid = mc.model.change('group', (m) => m.makeGroup(m.root, [...m.root.faces.keys()].map((id) => ({ t: 'f', id })), 'group', 'Post'));
    mc.host.changed(); mc.host.setSel([{ t: 'i', id: iid }]);
    return iid;
  });
  const state = (iid) => page.evaluate((iid) => {
    const mc = window.modelcraft, inst = mc.model.root.insts.get(iid), d = mc.model.def(inst.def), bb = mc.model.bbox(mc.model.root);
    return { stacked: !!d.mods && !Array.isArray(d.mods), ops: d.mods?.ops || [], n: d.insts.size, x: [bb.min[0], bb.max[0]], y: [bb.min[1], bb.max[1]], top: bb.max[2], det: [...d.insts.values()].map((c) => c.m[0] * c.m[5] * c.m[10]) };
  }, iid);
  const said = () => page.evaluate(() => document.body.innerText);
  const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(); };
  const near = (a, b) => Math.abs(a - b) < 1e-9;

  await open();
  const iid = await makeGroup();
  await wait();
  // 1. add Mirror
  const types = await page.$$eval('[data-mod-add] option', (o) => o.map((x) => x.textContent));
  ok(types.includes('Mirror') && types.includes('Scale') && types.includes('Array'), '1. Add a modifier offers: ' + types.join(', '));
  await page.selectOption('[data-mod-add]', 'mirror'); await wait();
  const rows = await page.$$eval('.mc-mod-props label', (l) => l.map((x) => x.textContent));
  ok(rows.join('|') === 'Across X (red)|Across Y (green)|Across Z (blue)', '1. fields: ' + rows.join(', '));
  ok((await said()).includes('Two axes make four.'), '1. the panel says what it does');
  let s = await state(iid);
  ok(s.stacked && s.n === 2 && s.ops[0].type === 'mirror' && s.ops[0].params.x === true && near(s.x[0], 1.5) && near(s.x[1], 2.5) && s.det.sort()[0] < 0, `1. a stack of two: original and mirror image (x ${s.x}); the post at x 2..2.5 is mirrored about the group's own origin x = 2, so also at 1.5..2`);
  await page.click('button:has-text("Extents")'); await wait(500);
  await page.screenshot({ path: path.join(OUT, '01-mirror-x.png') });
  // 2. also green: four
  await page.check('#mc-mod-0-y'); await wait();
  s = await state(iid);
  ok(s.n === 4 && near(s.y[0], -0.5) && near(s.y[1], 0.5) && s.det.filter((d) => d < 0).length === 2, `2. green also ticked: four copies, y ${s.y}`);
  await page.click('button:has-text("Extents")'); await wait(500);
  await page.screenshot({ path: path.join(OUT, '02-mirror-xy.png') });
  // 3. off, undo
  await page.uncheck('#mc-mod-0-on'); await wait();
  s = await state(iid);
  ok(s.n === 1 && near(s.x[0], 2), '3. turned off: the original alone (x from 2)');
  await undo(); s = await state(iid);
  ok(s.n === 4 && s.ops[0].on === true, '3. undo: four again');
  // 4. edit the source: all follow
  await page.evaluate(() => { const mc = window.modelcraft, M = null; });
  const before = (await state(iid)).top;
  await page.evaluate((iid) => { const mc = window.modelcraft, d = mc.model.def(mc.model.root.insts.get(iid).def), src = mc.model.def(d.mods.src); window.__mw514src = src.id; }, iid);
  await page.click('[data-mod-edit-source]'); await wait();
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const mc = window.modelcraft;
    mc.model.change('taller', (m) => { const src = m.def(window.__mw514src); const top = [...src.faces.keys()].find((id) => src.faces.get(id).loops[0].every((v) => (src.verts.get(v).p ?? src.verts.get(v))[2] > 0.25)); M.pushPull(src, top, 0.5); });
    mc.host.changed();
  });
  await page.evaluate(() => { const mc = window.modelcraft; while (mc.host.path.length) mc.host.closeContext(); }); await wait();
  s = await state(iid);
  ok(near(before, 0.5) && near(s.top, 1.0) && s.n === 4, `4. source pushed up 0.5: every copy now ${s.top} high (was ${before}), still four`);
  await page.screenshot({ path: path.join(OUT, '03-source-edit.png') });
  // 5. save to the file form and open again
  const again = await page.evaluate(async (iid) => {
    const mc = window.modelcraft, json = JSON.parse(JSON.stringify(mc.model.toJSON()));
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const d = new M.Model(); d.load(json);
    const def = d.def(d.root.insts.get(iid).def), bb = d.bbox(d.root);
    return { stacked: M.isStacked(def), n: def.insts.size, type: def.mods?.ops[0]?.type, x: [bb.min[0], bb.max[0]] };
  }, iid);
  ok(again.stacked && again.n === 4 && again.type === 'mirror' && near(again.x[0], 1.5), '5. saved and opened: still a Mirror stack of four');
  // 6. bake
  await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), iid); await wait();
  await page.click('[data-mod-bake]'); await wait();
  s = await state(iid);
  ok(!s.stacked && near(s.x[0], 1.5) && near(s.top, 1.0), '6. Bake: plain geometry, same extent');
  await undo(); s = await state(iid);
  ok(s.stacked && s.n === 4, '6. undo gives the stack back');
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
