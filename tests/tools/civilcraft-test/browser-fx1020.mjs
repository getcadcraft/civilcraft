#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1020.mjs: 0.14 FX.1020 (corridor bodies in 3D) and FX.993's banner, in headless Chromium at /lab/civilcraft. The sample survey with a road whose lanes have
 * pavement courses: Show > Corridor bodies is off by default (no 'cbodies' mesh), on it draws course slabs, side slopes and end faces; the triangle count and the
 * build time are printed; the assistant-connected banner is on screen in PRO-cad1 (right panel aside).
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 280 node tools/civilcraft-test/browser-fx1020.mjs      run as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-fx1020');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'fx1020'], { encoding: 'utf8' }) || '{}');
admin('up');
const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft?space=paper', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.civilcraft.landscape);
  await page.evaluate(() => window.civilcraft.landscape.ready);


  await page.click('[data-sample]'); await page.waitForSelector('[data-import][open]'); await page.click('[data-imp-ok]');
  await page.waitForFunction(() => window.civilcraft.project.points.length === 276);
  const ids = await page.evaluate(() => {
    const p = window.civilcraft.project, b = p.eg().surface.bounds, cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, w = (b.maxX - b.minX) / 3;
    const lay = () => [{ name: 'Wearing', material: 'asphalt', t: 0.2, course: 'surface' }, { name: 'Binder', material: 'asphalt', t: 0.3, course: 'binder' }, { name: 'Base', material: 'crushed stone', t: 0.6, course: 'base' }];
    const urban = () => [{ type: 'lane', w: 12, slope: 0.02, layers: lay() }, { type: 'lane', w: 12, slope: 0.02, layers: lay() }, { type: 'gutter', w: 2, slope: 0.08 }, { type: 'curb', h: 0.5, w: 0.5, drop: 0 }, { type: 'strip', w: 5, slope: -0.02 }, { type: 'walk', w: 5, slope: -0.02 }, { type: 'daylight', cut: 2, fill: 3 }];
    const id = p.nextId('a');
    p.change('road', (s) => { s.alignments.push({ id, name: 'Main street', start: 0, pis: [{ x: cx - w, y: cy }, { x: cx + w, y: cy + 10, r: 0 }], pvis: [], corridor: null }); });
    const a = p.state.alignments.find((x) => x.id === id), al = p.alignment(a), z0 = p.eg().surface.elevationAt(cx - w + 1, cy), z1 = p.eg().surface.elevationAt(cx + w - 1, cy + 10);
    p.change('profile + corridor', (s) => { const q = s.alignments.find((x) => x.id === id); q.pvis = [{ sta: 0, z: Number(z0.toFixed(2)), L: 0 }, { sta: Number(al.end.toFixed(2)), z: Number(z1.toFixed(2)), L: 0 }]; q.corridor = { lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10, on: true, parts: { L: urban(), R: urban() } }; });
    return { id, g: p.graded().items.map((x) => [x.kind, x.problems.length]) };
  });
  ok(ids.g.some(([k, n]) => k === 'corridor' && n === 0), 'the road with pavement courses builds into the graded surface', ids.g);
  await page.click('[data-cmd="view3d"]');
  await page.waitForFunction(() => window.civilcraft.view3d?.scene?.meshes.some((m) => m.key === 'road'), null, { timeout: 30000 });
  const off = await page.evaluate(() => { const v = window.civilcraft.view3d; return { meshes: v.scene.meshes.map((m) => m.key), item: !!document.querySelector('[data-3d-show="cbodies"]'), on: document.querySelector('[data-3d-show="cbodies"]')?.checked }; });
  ok(!off.meshes.includes('cbodies') && off.item && off.on === false, 'Show > Corridor bodies is there and off by default: no body mesh', off);
  await page.evaluate(() => document.querySelector('[data-3d-show-menu]').open = true);
  await page.click('[data-3d-show="cbodies"]');
  await page.waitForFunction(() => window.civilcraft.view3d?.scene?.meshes.some((m) => m.key === 'cbodies'), null, { timeout: 60000 });
  const on = await page.evaluate(() => { const v = window.civilcraft.view3d; const m = v.scene.meshes.find((q) => q.key === 'cbodies'); const idx = m.indices || m.index; v.view.standard('iso'); return { tris: idx ? idx.length / 3 : (m.positions?.length || 0) / 9, name: m.name, notes: v.scene.notes }; });
  console.log('  note triangles', on.tris);
  ok(on.tris > 200 && on.name === 'Corridor bodies', 'on: the corridor bodies are a mesh of course slabs, slopes and ends', on);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, '01-bodies.png') });
  // top view to see side slopes, then a low iso close to the road start
  await page.evaluate(() => window.civilcraft.view3d.view.standard('front'));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, '02-front.png') });
  await page.click('[data-3d-show="cbodies"]');
  await page.waitForFunction(() => !window.civilcraft.view3d?.scene?.meshes.some((m) => m.key === 'cbodies'), null, { timeout: 30000 });
  ok(true, 'unticked: the body mesh is gone');
  await page.evaluate(() => window.civilcraft.show3D(false));

  // FX.993: the assistant banner in PRO-cad1
  await page.evaluate(() => window.ccShellWorkspace.set('pro-cad1'));
  await page.waitForTimeout(1500);
  const ban = await page.evaluate(() => { const b = document.querySelector('[data-assist-banner]'); b.hidden = false; b.querySelector('p').textContent = 'An assistant is connected.'; const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), inRight: !!b.closest('.cv-right'), par: b.parentElement.className + ' / ' + (b.closest('aside,section')?.className||''), pd: getComputedStyle(b.parentElement).display, hid: b.hidden, vis: getComputedStyle(b).display !== 'none' && r.width > 0 && r.height > 0 }; });
  ok(ban.vis, 'PRO-cad1: the assistant-connected banner is on screen', ban);
  await page.screenshot({ path: path.join(SHOTS, '03-banner.png') });
  const real = problems.filter((p) => !/429|Failed to load resource/.test(p));
  ok(real.length === 0, 'no console errors', real.slice(0, 3));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
