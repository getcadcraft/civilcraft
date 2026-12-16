#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-solids-mw629.mjs — 0.15 MW.629 in ModelCraft's real page (headless Chromium at /lab/modelcraft): Union of a box and a
 * cylinder keeps the round side soft (smooth), Subtract of a sphere leaves a smooth dimple, Split with three cutters keeps
 * them whole (switch on / automatic) and one undo step undoes each. The Solids menu and the command search are used.
 *   node tools/modelcraft-test/browser-solids-mw629.mjs [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/solids-mw629')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const pg = await ctx.newPage();
  pg.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  pg.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await pg.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
  await pg.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await pg.selectOption('[data-units]', 'm');
  await pg.evaluate(() => { const c = window.modelcraft.cam; c.eye = [7, -8, 5]; c.target = [2, 2, 0.5]; window.modelcraft.view.invalidate(); });
  const map = await pg.evaluate(() => Object.entries(JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports).find(([k]) => /modelcraft\/dev\/model\.js/.test(k))?.[1]);
  /** a box and a pulled-circle cylinder (and a faceted sphere) as named groups */
  const make = (what) => pg.evaluate(async ([u, items]) => {
    const M = await import(u), mc = window.modelcraft;
    for (const [kind, name, a, b] of items) mc.model.change(kind, (m) => {
      const def = m.root, hadF = new Set(def.faces.keys()), hadE = new Set(def.edges.keys());
      if (kind === 'sphere') {
        const R = 0.8, pt = (i, j) => [a[0] + R * Math.sin(Math.PI * j / 12) * Math.cos(2 * Math.PI * i / 16), a[1] + R * Math.sin(Math.PI * j / 12) * Math.sin(2 * Math.PI * i / 16), a[2] + R * Math.cos(Math.PI * j / 12)];
        const polys = [];
        for (let i = 0; i < 16; i++) for (let j = 0; j < 12; j++) { const i2 = (i + 1) % 16, p = pt(i, j), q = pt(i2, j), r = pt(i2, j + 1), s = pt(i, j + 1); if (j === 0) polys.push([p, s, r]); else if (j === 11) polys.push([p, s, q]); else polys.push([p, s, r], [p, r, q]); }
        const nd = M.meshDef(m, polys, name, 'group'); m.place(def, nd.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return;
      }
      const had = new Set(def.faces.keys());
      if (kind === 'box') M.addPolygon(def, [[a[0], a[1], a[2]], [a[0] + b[0], a[1], a[2]], [a[0] + b[0], a[1] + b[1], a[2]], [a[0], a[1] + b[1], a[2]]], [0, 0, 1]);
      else M.addPolygon(def, M.ngonPts([a[0], a[1], a[2]], [0, 0, 1], [1, 0, 0], b[0], 24), [0, 0, 1]);
      M.pushPull(def, [...def.faces.keys()].find((id) => !had.has(id)), kind === 'box' ? b[2] : b[1]);
      const iid = m.makeGroup(def, [...[...def.faces.keys()].filter((i) => !hadF.has(i)).map((id) => ({ t: 'f', id })), ...[...def.edges.keys()].filter((i) => !hadE.has(i)).map((id) => ({ t: 'e', id }))], 'group');
      m.def(def.insts.get(iid).def).name = name;
    });
    mc.view.invalidate(); mc.host.setSel([]);
  }, [map, what]);
  const state = () => pg.evaluate(async (u) => { const M = await import(u), m = window.modelcraft.model; return [...m.root.insts].map(([id, i]) => { const d = m.def(i.def), n = M.solidInfo(d); let soft = 0, hard = 0; for (const e of d.edges.values()) e.soft ? soft++ : hard++; return { id, name: d.name, closed: n.closed, volume: Math.abs(n.volume ?? 0), faces: n.faces, soft, hard }; }); }, map);
  const steps = () => pg.evaluate(() => window.modelcraft.model.undoStack.length);
  const select = (names) => pg.evaluate((n) => { const m = window.modelcraft.model, ids = n.map((x) => [...m.root.insts].find(([, i]) => m.def(i.def).name === x)[0]); window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))); }, names);
  const menu = async (act) => { await pg.click('[data-solid-menu] summary'); await pg.click(`[data-solid-menu] [data-act="${act}"]`); await pg.waitForTimeout(150); };
  const settled = (re) => pg.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-msg]').textContent), re.source, { timeout: 30000 }).catch(() => {});
  const msg = () => pg.textContent('[data-msg]');

  console.log('== 1 Union: box with a cylinder through it');
  await make([['box', 'Slab', [0, 0, 0], [4, 4, 1]], ['cyl', 'Pin', [2, 2, -1], [0.7, 3]]]);
  let n0 = await steps();
  await select(['Slab', 'Pin']); await menu('solid-union'); await settled(/Union/);
  let s = await state();
  ok(s.length === 1 && s[0].closed && (await steps()) === n0 + 1, 'Union: one closed group, one undo step: ' + await msg());
  ok(s[0].soft >= 40 && s[0].hard === 108, `the round side's triangle edges are soft (${s[0].soft} soft) and only the seams and corners are hard (${s[0].hard})`);
  await pg.evaluate(() => { const c = window.modelcraft.cam; c.eye = [6, -6, 4]; c.target = [2, 2, 0.5]; window.modelcraft.view.invalidate(); });
  await pg.waitForTimeout(500);
  await pg.screenshot({ path: path.join(OUT, '1-union.png') });
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  ok((await state()).length === 2 && (await steps()) === n0, 'one Undo gives box and cylinder back');

  console.log('== 2 Subtract a sphere from the box');
  await pg.evaluate(() => { const m = window.modelcraft.model; m.change('rm', (mm) => { for (const [id, i] of [...mm.root.insts]) if (mm.def(i.def).name === 'Pin') mm.root.insts.delete(id); mm.purge(); }); });
  await make([['sphere', 'Ball', [2, 2, 1.13]]]);
  await select(['Ball']); n0 = await steps();
  await menu('solid-subtract'); // pick the sphere to take away, then the box (the first click is the cutter)
  const click = async (p) => { const xy = await pg.evaluate((pp) => { const sc = window.modelcraft.cam.project(pp); const r = document.querySelector('[data-over]').getBoundingClientRect(); return [r.left + sc[0], r.top + sc[1]]; }, p); await pg.mouse.move(xy[0], xy[1], { steps: 3 }); await pg.mouse.click(xy[0], xy[1]); await pg.waitForTimeout(500); };
  await click([2, 2, 1.7]); await click([0.3, 0, 0.5]); await settled(/Subtracted/);
  s = await state();
  ok(s.length === 1 && s[0].closed && s[0].soft >= 60, `Subtract: the dimple is soft-edged (${s[0]?.soft} soft, ${s[0]?.hard} hard): ${await msg()}`);
  await pg.screenshot({ path: path.join(OUT, '2-dimple.png') });
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  ok((await steps()) === n0, 'one Undo');

  console.log('== 2b Subtract a sphere that does not touch the box (FX.1191): refused, both kept');
  await pg.evaluate(() => { const m = window.modelcraft.model; m.change('rm', (mm) => { for (const [id, i] of [...mm.root.insts]) if (mm.def(i.def).name === 'Ball') mm.root.insts.delete(id); mm.purge(); }); });
  await make([['sphere', 'Far', [7, 2, 1.13]]]);
  await pg.evaluate(() => { const c = window.modelcraft.cam; c.eye = [3.5, -12, 8]; c.target = [3.5, 2, 0.5]; window.modelcraft.view.invalidate(); });
  await pg.waitForTimeout(500);
  await select(['Far']); n0 = await steps();
  const before = await state();
  await menu('solid-subtract');
  await click([7, 2, 1.93]); await click([0.3, 0, 0.5]); await settled(/overlap/);
  s = await state();
  ok(/do not overlap: nothing was subtracted/.test(await msg()), 'the message says nothing was subtracted: ' + await msg());
  ok(s.length === before.length && s.length === 2 && (await steps()) === n0 && s.every((x) => x.closed) && before.every((b) => s.some((x) => x.name === b.name && Math.abs(x.volume - b.volume) < 1e-9)), 'both shapes kept, no undo step');
  await pg.keyboard.press('Escape');
  await pg.evaluate(() => { const m = window.modelcraft.model; m.change('rm', (mm) => { for (const [id, i] of [...mm.root.insts]) if (mm.def(i.def).name === 'Far') mm.root.insts.delete(id); mm.purge(); }); });

  console.log('== 3 Split a box with three cylinders');
  await pg.evaluate(() => { const m = window.modelcraft.model; m.change('rm', (mm) => { for (const [id, i] of [...mm.root.insts]) if (mm.def(i.def).name === 'Ball') mm.root.insts.delete(id); mm.purge(); }); });
  await make([['cyl', 'C1', [1, 2, -1], [0.7, 3]], ['cyl', 'C2', [2, 2, -1], [0.7, 3]], ['cyl', 'C3', [3, 2, -1], [0.7, 3]]]);
  n0 = await steps();
  await select(['Slab', 'C1', 'C2', 'C3']); await menu('solid-split'); await settled(/Split\./);
  s = await state();
  ok(s.length === 7 && ['C1', 'C2', 'C3'].every((c) => s.some((x) => x.name === c)) && s.filter((x) => /^Slab/.test(x.name)).length === 4 && s.every((x) => x.closed), `automatic with three cutters: the box is 4 pieces, the 3 cutters unchanged (${s.map((x) => x.name).join(', ')})`);
  ok((await steps()) === n0 + 1, 'one undo step');
  await pg.screenshot({ path: path.join(OUT, '3-split.png') });
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  s = await state();
  ok(s.length === 4 && (await steps()) === n0, 'one Undo gives the box back');
  // the switch: Ctrl+K "keep the cutter whole" cycles automatic → on → off
  const toggle = async () => { await pg.locator('[data-over]').focus(); await pg.keyboard.press('Control+k'); await pg.waitForTimeout(300); await pg.keyboard.type('keep the cutter whole'); await pg.waitForTimeout(400); await pg.keyboard.press('Enter'); await pg.waitForTimeout(400); };
  const s0 = await state();
  await toggle(); ok(/keeps every cutter whole/.test(await msg()), 'the command sets the switch on: ' + await msg());
  await toggle(); ok(/divides the cutter too/.test(await msg()), '…then off: ' + await msg());
  await select(['Slab', 'C1']); await menu('solid-split'); await settled(/Split\./);
  s = await state();
  const c1v = s0.find((x) => x.name === 'C1').volume;
  ok(s.length === 5 && s.find((x) => x.name === 'C1').volume < c1v - 1e-6 && s.some((x) => x.name === 'Slab ∩ C1'), `switch off, one cutter: as before, the cutter is divided too (${s.map((x) => x.name).join(', ')})`);
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  await toggle(); await toggle();
  await select(['Slab', 'C2']); await menu('solid-split'); await settled(/Split\./);
  s = await state();
  ok(s.length === 5 && Math.abs(s.find((x) => x.name === 'C2').volume - s0.find((x) => x.name === 'C2').volume) < 1e-9, `switch on, one cutter: the cutter stays (${s.map((x) => x.name).join(', ')})`);
  await pg.close();
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
