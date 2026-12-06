#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-block-build.mjs — Build from blocks (0.13 MW.112), headless Chromium at /lab/modelcraft:
 *   1  a box 40 x 20 x 10 mm: Blocks, size 10: read-out 4 x 2 x 1, 8 blocks; OK: a new group beside it, same outline, volume 8000 mm3, closed
 *   2  a sphere r 20: Blocks size 4, then 2: more blocks; Print check clean; the file keeps solids on a save/load round trip
 *   3  Bricks at the starting sizes: courses, studs on the open tops, a list with several sizes, Copy the list, CSV text
 *   4  One solid for each brick: one brick inside the new group is a solid
 *   6  Hide the original: only the bricks show; one Undo brings the original back and removes the bricks
 *   7  size 0.1 mm: refused with the size to type; a loose face: refused in words
 * No console errors.   node tools/modelcraft-test/browser-wrap.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/block-build.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/block-build')));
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
  const one = (d) => { const si = M.solidInfo(d), pr = M.solidProblems(d); return { closed: si.closed, volume: si.volume, bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0) }; };
  return [...m.root.insts.entries()].map(([id, i]) => {
    const d = m.def(i.def), b = m.bbox(d, i.m);
    const kids = [...d.insts.values()].map((k) => m.def(k.def));
    return { id, name: d.name, hidden: !!i.hidden, size: [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(5)), min: b.min.map((v) => +v.toFixed(5)), kids: d.insts.size,
      kidVol: kids.reduce((v, k) => v + one(k).volume, 0), kidsSolid: kids.length ? kids.every((k) => { const o = one(k); return o.closed && o.bad === 0; }) : null, ...one(d) };
  });
});
const open = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('edit.block-build'); }, sel);
  await page.waitForTimeout(500);
};
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="block-build"]'));
const text = (page) => page.evaluate(() => document.body.innerText);
const type = async (page, key, v) => { await page.fill('[data-bb="' + key + '"]', v); await page.dispatchEvent('[data-bb="' + key + '"]', 'input'); };
const line = async (page, re) => { await page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-bb="line"]')?.textContent || ''), re.source, { timeout: 30000 }); return page.textContent('[data-bb="line"]'); };
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model&lang=en', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  for (const r of ['/modelcraft/dev/model\\.js', '/modelcraft/dev/vec\\.js', '/modelcraft/dev/print-solid\\.js']) await imp(page, r);
  const ids = await page.evaluate(() => {
    const M = window.__M['/modelcraft/dev/model\\.js'], PS = window.__M['/modelcraft/dev/print-solid\\.js'], V = window.__M['/modelcraft/dev/vec\\.js'], mc = window.modelcraft;
    const mm = 0.001, out = {};
    out.box = mc.model.change('box', (m) => {
      M.addPolygon(m.root, [[0, 0, 0], [40 * mm, 0, 0], [40 * mm, 20 * mm, 0], [0, 20 * mm, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 10 * mm);
      return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
    });
    const tris = [], r = 20 * mm, nu = 48, nv = 24, pt = (u, v) => [150 * mm + r * Math.sin(v) * Math.cos(u), r * Math.sin(v) * Math.sin(u), r * Math.cos(v) + r];
    for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
      const u0 = 2 * Math.PI * a / nu, u1 = 2 * Math.PI * (a + 1) / nu, v0 = Math.PI * b / nv, v1 = Math.PI * (b + 1) / nv;
      if (b > 0) tris.push([pt(u0, v0), pt(u0, v1), pt(u1, v0)]);
      if (b < nv - 1) tris.push([pt(u1, v0), pt(u0, v1), pt(u1, v1)]);
    }
    out.sphere = mc.model.change('sphere', (m) => { const r2 = PS.solidFromTris(m, tris, 'Ball'); return m.place(m.root, r2.def.id, V.translation([0, 0, 0])); });
    document.querySelector('[data-hint]').hidden = true;
    return out;
  });
  const base = await info(page);
  ok(base.length === 2 && base.every((o) => o.closed), 'a box and a ball, both closed solids');
  const undoN = () => page.evaluate(() => window.modelcraft.model.undoStack.length);
  const steps0 = await undoN();

  console.log('== 7a: a loose face, nothing selected');
  await page.evaluate(() => { window.modelcraft.host.setSel([]); window.ccInput.run('edit.block-build'); });
  await page.waitForTimeout(500);
  ok(!(await page.$('dialog[data-dialog="block-build"]')) && /Select one or more solids first/.test(await text(page)), 'nothing selected: no window, said in words');
  const face = await page.evaluate(() => {
    const M = window.__M['/modelcraft/dev/model\\.js'];
    return window.modelcraft.model.change('face', (mm) => { M.addPolygon(mm.root, [[0, 0.3, 0], [0.002, 0.3, 0], [0.002, 0.302, 0], [0, 0.302, 0]], [0, 0, 1]); return [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })).slice(-1); });
  });
  await open(page, face);
  ok(!(await page.$('dialog[data-dialog="block-build"]')) && /A loose face or edge is not a solid/.test(await text(page)), 'a loose face: refused in words');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 1: box, Blocks size 10');
  await open(page, [{ t: 'i', id: ids.box }]);
  await page.waitForSelector('dialog[data-dialog="block-build"][open]');
  await page.selectOption('[data-bb="kind"]', 'blocks');
  await type(page, 'size', '10 mm');
  const l1 = await line(page, /4 × 2 × 1 cells, 8 blocks/);
  ok(true, 'the read-out says: ' + l1);
  await page.screenshot({ path: path.join(OUT, '01-dialog-blocks.png') });
  await page.click('[data-bb="apply"]'); await gone(page);
  let all = await info(page);
  const nb = all.find((o) => /, blocks(#\d+)?$/.test(o.name));
  ok(!!nb && all.length === 3, 'a new group beside the box: ' + nb?.name);
  ok(nb && nb.size.join() === '0.04,0.02,0.01' && Math.abs(nb.kidVol * 1e9 - 8000) < 1, 'same outline, volume ' + (nb?.kidVol * 1e9).toFixed(3) + ' mm3');
  ok(nb && nb.kids >= 1 && nb.kidsSolid === true, 'the result is solid (every piece closed, no problems)');
  ok(await undoN() === steps0 + 1, 'one undo step');
  ok(/Built 8 blocks/.test(await text(page)), 'a line is printed');
  await page.screenshot({ path: path.join(OUT, '02-blocks-box.png') });
  await page.evaluate(() => window.modelcraft.model.undo());
  ok((await info(page)).length === 2, 'undo: the new group is gone');

  console.log('== 2: ball, Blocks 4 mm then 2 mm');
  const before = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  await open(page, [{ t: 'i', id: ids.sphere }]);
  await page.waitForSelector('dialog[data-dialog="block-build"][open]');
  await type(page, 'size', '4 mm');
  const l4 = await line(page, /cells, \d+ blocks/); const n4 = +l4.match(/(\d+) blocks/)[1];
  await type(page, 'size', '2 mm');
  await page.waitForFunction((n) => { const m = document.querySelector('[data-bb="line"]').textContent.match(/(\d+) blocks/); return m && +m[1] > n * 5; }, n4, { timeout: 30000 });
  const l2 = await page.textContent('[data-bb="line"]'); const n2 = +l2.match(/(\d+) blocks/)[1];
  ok(n4 > 400 && n4 < 700 && n2 > n4 * 6, 'size 4: ' + n4 + ' blocks, size 2: ' + n2 + ' (finer, more)');
  await type(page, 'size', '4 mm'); await line(page, new RegExp(n4 + ' blocks'));
  await page.screenshot({ path: path.join(OUT, '03-dialog-ball.png') });
  await page.click('[data-bb="apply"]'); await gone(page);
  all = await info(page);
  const ball = all.find((o) => /Ball, blocks/.test(o.name));
  ok(!!ball && ball.kidsSolid === true, 'Print check on the blocks result: closed, no problems (' + ball?.name + ')');
  await page.evaluate(() => { window.modelcraft.host.setSel([]); window.ccInput.run('camera.extents'); }); await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, '04-ball-blocks.png') });
  const file = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  const fileBefore = before;
  await page.evaluate((txt) => { const m = window.modelcraft.model; m.load(JSON.parse(txt)); }, file);
  all = await info(page);
  const ball2 = all.find((o) => /Ball, blocks/.test(o.name));
  ok(!!ball2 && ball2.kidsSolid === true, 'saved and loaded again: still a solid');
  await page.evaluate((txt) => { window.modelcraft.model.load(JSON.parse(txt)); }, fileBefore);
  ok((await info(page)).length === 2, 'back to the box and the ball');
  const steps1 = await undoN();

  console.log('== 3: ball, Bricks at the starting sizes');
  await open(page, [{ t: 'i', id: ids.sphere }]);
  await page.waitForSelector('dialog[data-dialog="block-build"][open]');
  await page.selectOption('[data-bb="kind"]', 'bricks');
  await type(page, 'scale', '0.5');
  const lb = await line(page, /cells, \d+ bricks/);
  const lst = await page.textContent('[data-bb="list"]');
  const sizes = lst.split('\n').filter(Boolean);
  ok(sizes.length >= 3 && /^\d × \d+: \d+$/.test(sizes[0]), 'the list shows several sizes: ' + sizes.join(' | '));
  ok(await page.evaluate(() => document.querySelector('[data-bb="each"]').checked && !document.querySelector('[data-bb="each"]').disabled), 'One solid for each brick is on');
  await page.screenshot({ path: path.join(OUT, '05-dialog-bricks.png') });

  console.log('== 5: Copy the list, CSV');
  await page.click('[data-bb="copy"]');
  await page.waitForTimeout(400);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok(clip === lst, 'the clipboard holds the lines (' + clip.split('\n').length + ' lines)');
  const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await page.click('[data-bb="csv"]');
  const d = await dl;
  if (d) { const fp = path.join(OUT, 'list.csv'); await d.saveAs(fp); const csv = fs.readFileSync(fp, 'utf8'); ok(/^width,length,count\n/.test(csv) && csv.trim().split('\n').length === sizes.length + 1, 'the CSV file: ' + d.suggestedFilename() + ', ' + csv.trim().split('\n').slice(0, 3).join(' / ')); }
  else ok(false, 'CSV download did not start');

  console.log('== 4 + 6: each brick a solid; hide the original; undo');
  await page.check('[data-bb="hide"]');
  await page.click('[data-bb="apply"]'); await gone(page);
  all = await info(page);
  const br = all.find((o) => /Ball, bricks/.test(o.name));
  ok(!!br && br.kids > 40, 'a new group of bricks: ' + br?.name + ', ' + br?.kids + ' bricks');
  ok(br && br.kidsSolid === true, 'every brick shape is a closed solid, no problems');
  ok(all.find((o) => o.name === 'Ball')?.hidden === true, 'the original ball is hidden');
  ok(await undoN() === steps1 + 1, 'one undo step for the bricks and the hiding');
  await page.evaluate(() => { window.modelcraft.host.setSel([]); window.ccInput.run('camera.extents'); }); await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, '06-bricks-only.png') });
  const one = await page.evaluate((gid) => {
    const mc = window.modelcraft, m = mc.model, g = m.def(m.root.insts.get(gid).def), bid = [...g.insts.keys()][0];
    mc.host.path = [gid]; mc.host.setSel([{ t: 'i', id: bid }]);
    const L = window.__M['/modelcraft/dev/print-solid\\.js'];
    return { sel: mc.host.sel.length, solid: L.placementTris(m, g, bid).length > 0 };
  }, br.id);
  ok(one.sel === 1 && one.solid, 'one brick inside the group: it alone is selected and has faces');
  await page.evaluate(() => { window.modelcraft.host.path = []; window.modelcraft.model.undo(); });
  all = await info(page);
  ok(all.length === 2 && all.find((o) => o.name === 'Ball')?.hidden === false, 'one Undo: the original is back and the bricks are gone');

  console.log('== 8: brick sizes typed in inches (not on the 1 µm grid)');
  await open(page, [{ t: 'i', id: ids.sphere }]);
  await page.waitForSelector('dialog[data-dialog="block-build"][open]');
  await page.selectOption('[data-bb="kind"]', 'bricks');
  await type(page, 'pitch', '5/16 in'); await type(page, 'course', '3/8 in'); await type(page, 'stud-d', '3/16 in'); await type(page, 'stud-h', '1/16 in');
  await line(page, /cells, \d+ bricks/);
  await page.click('[data-bb="apply"]'); await gone(page);
  const odd = (await info(page)).find((o) => /Ball, bricks/.test(o.name));
  ok(!!odd && odd.kidsSolid === true, 'bricks at 5/16 in pitch: built, every brick shape closed');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 9: one solid for each brick off: each course one solid');
  await open(page, [{ t: 'i', id: ids.sphere }]);
  await page.waitForSelector('dialog[data-dialog="block-build"][open]');
  await page.selectOption('[data-bb="kind"]', 'bricks');
  await page.uncheck('[data-bb="each"]');
  await line(page, /cells, \d+ bricks/);
  await page.click('[data-bb="apply"]'); await gone(page);
  const crs = (await info(page)).find((o) => /Ball, bricks/.test(o.name));
  ok(!!crs && crs.kids >= 3 && crs.kids <= 6 && crs.kidsSolid === true, 'each course one closed solid: ' + crs?.kids + ' courses');
  await page.screenshot({ path: path.join(OUT, '08-courses.png') });
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 7b: size 0.1 mm on the ball');
  await open(page, [{ t: 'i', id: ids.sphere }]);
  await page.waitForSelector('dialog[data-dialog="block-build"][open]');
  await page.selectOption('[data-bb="kind"]', 'blocks');
  await type(page, 'size', '0.1 mm');
  await page.waitForFunction(() => /longest side would take more than 200 cells/.test(document.querySelector('[data-bb="err"]').textContent), null, { timeout: 30000 });
  const er = await page.textContent('[data-bb="err"]');
  ok(/Type 0\.2 mm or more|Type 0\.\d+ mm or more/.test(er) && await page.evaluate(() => document.querySelector('[data-bb="apply"]').disabled), 'refused with the size to type: ' + er);
  await page.screenshot({ path: path.join(OUT, '07-refused.png') });
  await page.click('[data-key="cancel"]'); await gone(page);
  ok(await undoN() === steps1, 'cancel changed nothing');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
