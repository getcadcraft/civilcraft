#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-3d-components.mjs: s-3212 on /lab/civilcraft. A template corridor (one point code renamed to EP), a plain corridor, a gravel terrain
 * template and a clip boundary; 3D with the design only (Corridor components + Existing ground clipped). Screenshots in $CC_SHOTS or tmp/shots.
 *   tools/gpu-remote/run.sh --session msg1224a --lab --timeout 600 -- tools/civilcraft-test/browser-3d-components.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-3d-components');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 600) => page.waitForTimeout(ms);
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  await wait(900);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await E(async () => {
    const TP = await import('/assets/apps/civilcraft/dev/templates.js');
    const EX = TP.exampleTemplates('ft'), tpl = (id, nid) => ({ ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });
    const lanes = tpl('lanes', 'tp1');
    for (const q of lanes.points) { if (q.code === 'EOP') q.code = 'EP'; if (q.from === 'EOP') q.from = 'EP'; }
    for (const c of lanes.components) c.pts = c.pts.map((p) => (p === 'EOP' ? 'EP' : p));
    const p = window.civilcraft.project, pts = [];
    for (let x = 0; x <= 600; x += 25) for (let y = 0; y <= 400; y += 25) pts.push({ n: String(pts.length + 1), x, y, z: 100 + 2 * Math.sin(x / 90) + y / 200, d: 'G' });
    p.setPoints(pts, 'ground');
    const BASE_ = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 20 };
    const side = { uses: [{ tpl: 'tp1' }], end: { tpl: 'tp3' } };
    p.change('road', (s) => {
      s.templates = [lanes, tpl('daylight', 'tp3'), tpl('gravel', 'tp4'), tpl('topsoil', 'tp5')]; s.seq = 40;
      s.alignments.push({ id: 'a1', name: 'Templates', start: 0, pis: [{ x: 80, y: 120, r: 0 }, { x: 520, y: 120, r: 0 }], pvis: [{ sta: 0, z: 106, L: 0 }, { sta: 440, z: 106, L: 0 }], sampling: null, corridor: { ...BASE_, regions: [{ from: 0, L: side, R: side }] } });
      s.alignments.push({ id: 'a2', name: 'Plain', start: 0, pis: [{ x: 80, y: 280, r: 0 }, { x: 520, y: 280, r: 0 }], pvis: [{ sta: 0, z: 106, L: 0 }, { sta: 440, z: 106, L: 0 }], sampling: null, corridor: BASE_ });
      s.pads.push({ id: 'p1', name: 'Gravel pad', z: 103, pts: [{ x: 120, y: 340 }, { x: 200, y: 340 }, { x: 200, y: 390 }, { x: 120, y: 390 }] });
      s.pads.push({ id: 'p2', name: 'Cut shape', z: 100, pts: [{ x: 420, y: 80 }, { x: 560, y: 80 }, { x: 560, y: 180 }, { x: 420, y: 180 }] });
      s.merge = { order: {}, clips: [{ id: 'cl1', name: 'c', shape: { kind: 'pad', id: 'p2' }, mode: 'out', targets: ['a1'] }] };
    });
    window.civilcraft.command('fit');
  });
  await wait(800);
  await page.keyboard.press('d');
  await page.waitForSelector('[data-3d-show]', { state: 'attached', timeout: 30000 });
  await wait(2500);
  const items = await page.$$eval('[data-3d-show]', (a) => a.map((i) => [i.getAttribute('data-3d-show'), i.checked]));
  ok(!items.some(([k]) => k === 'roads'), 'no Road surfaces item in Show');
  ok(items.some(([k, on]) => k === 'cbodies' && on), 'Corridor components is on from the start');
  await E(() => { for (const [k, on] of [['egclip', true], ['eg', false], ['fg', false], ['contours', false]]) { const i = document.querySelector(`[data-3d-show="${k}"]`); if (i && i.checked !== on) i.click(); } });
  await wait(2500);
  await page.screenshot({ path: path.join(SHOTS, 'design-iso.png') });
  const box = await E(() => { const r = [...document.querySelectorAll('canvas')].map((c) => c.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx + 200, cy);
  for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, -200); await wait(150); }
  await wait(1200);
  await page.screenshot({ path: path.join(SHOTS, 'design-near.png') });
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 420, cy + 20, { steps: 8 }); await page.mouse.up(); await wait(1200);
  await page.screenshot({ path: path.join(SHOTS, 'design-turned.png') });
  const keys = await E(() => window.civilcraft.view3d.scene.meshes.map((m) => m.key));
  ok(keys.includes('cbodies') && keys.includes('egclip') && !keys.includes('eg') && !keys.includes('road'), 'the design and the clipped ground are what is drawn', keys);
  // the template corridor alone, close up at its clipped end
  await E(() => window.civilcraft.project.change('road', (s) => { s.alignments = s.alignments.filter((a) => a.id === 'a1'); }));
  await wait(1500);
  await page.click('button:has-text("Extents")'); await wait(1200);
  await page.screenshot({ path: path.join(SHOTS, 'templates.png') });
  await page.selectOption('[data-3d-view]', 'top'); await wait(1000);
  await page.screenshot({ path: path.join(SHOTS, 'templates-top.png') });
  await page.mouse.move(cx + 150, cy + 100);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -200); await wait(150); }
  await wait(1200);
  await page.screenshot({ path: path.join(SHOTS, 'templates-end.png') });
  ok(!problems.length, 'no page errors', problems);
} finally { await browser.close(); }
console.log(`browser-3d-components: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
