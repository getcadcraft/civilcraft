#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bim-joins-open-1211.mjs — FX.1068 follow-up: a person opens an EXISTING project saved in the released build (0.14, jagged corners)
 * in the lab build and looks at the corners without touching anything. Phase A draws a step (150 mm return, a few degrees off square) and a 60 degree
 * corner in /use/bimcraft with typed coordinates and saves the file; phase B opens that file in /lab/bimcraft and reads, per view:
 *   plan (the outlines the plan draws), 3D (the stored body of every wall: what the 3D view and the IFC hold), the 3D cut at 1.2 m (a section of the stored bodies),
 * whether the open file counts as changed, and whether Undo has anything. Then it saves again and reopens.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-bim-joins-open-1211.mjs
 * Shots: tmp/shots/msg1211-bim-joins/open/ . Wall-clock time printed at the end.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/msg1211-bim-joins/open'); fs.mkdirSync(SHOTS, { recursive: true });
const BASE = 'https://getcadcraft.com';
const { chain, overlap } = await import(pathToFileURL(path.join(REPO, 'tools/bimcraft-test/wall-corners-test.mjs')).href);
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const t0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimjoinsopen'], { encoding: 'utf8' }).trim().split('\n').pop());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch { /* another origin */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' ')));
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(250); await quiet(); };
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const typed = async (v) => { await page.fill('[data-model-typed]', v); await page.press('[data-model-typed]', 'Enter'); await settled(); };
const f3 = (v) => v.toFixed(3);
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) s += p[i][0] * p[(i + 1) % p.length][1] - p[i][1] * p[(i + 1) % p.length][0]; return Math.abs(s / 2); };
const fitTo = (c) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view; pv.fit({ x0: x - 700, y0: y - 450, x1: x + 700, y1: y + 450 }); pv.render?.(); }, c);
const planShot = async (n) => { const r = await page.evaluate(() => { const b = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return { x: Math.max(0, b.left), y: Math.max(0, b.top), width: Math.min(b.width, innerWidth - b.left), height: Math.min(b.height, innerHeight - b.top) }; }); await page.screenshot({ path: path.join(SHOTS, n + '.png'), clip: r }); };
// per wall: plan outline area (what the plan draws) and the stored body area (what 3D, the 3D cut and the IFC hold)
const read = () => page.evaluate(async () => {
  const MW = await import('/assets/apps/bimcraft/dev/model-walls.js');
  const ed = window.bimcraftLive.editor, W = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(ed.W, ed.api, ed.mid);
  const S = window.bimcraftPlan.state, rows = MW.readWalls(W);
  const pts = (p) => p.map((q) => [q[0], q[1]]);
  return { dirty: ed.dirty, changes: ed.changes.length, walls: rows.map((x) => {
      const ang = Math.atan2(x.b[1] - x.a[1], x.b[0] - x.a[0]), c = Math.cos(ang), sn = Math.sin(ang);
      const world = (MW.storedShape(W, x.id)?.points || []).map((q) => [x.a[0] + q[0] * c - q[1] * sn, x.a[1] + q[0] * sn + q[1] * c]);   // the stored body is in the wall's own axes
      return { guid: x.guid, a: x.a, b: x.b, plan: pts(S.outlines.get(x.guid) || []), body: world };
    }) };
});
const cases = [];
const place = (name, steps, col) => cases.push({ name, walls: chain(steps, 4, [col * 14000, 0]) });
place('step', [[0, 4000, 300], [93, 150, 300], [-91, 4000, 300]], 0);
place('L60', [[0, 4000, 300], [120, 3000, 300]], 1);
try {
  console.log('== A: the released build (/use/bimcraft 0.14) draws and saves');
  await page.goto(BASE + '/use/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'From 0.14'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  for (const c of cases) for (const w of c.walls) {
    await page.click('[data-mtool="wall"]'); await settled();
    await typed(f3(w.a[0]) + ',' + f3(w.a[1])); await typed(f3(w.b[0]) + ',' + f3(w.b[1]));
    await page.keyboard.press('Escape'); await settled();
  }
  const A = await read();
  ok(A.walls.length === 5, '0.14 drew five walls', A.walls.length);
  ok(A.walls.some((w) => Math.abs(area(w.plan) - area(w.body)) <= 1), '(0.14: plan and stored body agree, both the old shape)');
  const b64 = await page.evaluate(() => { const bytes = window.bimcraftLive.editor.save(); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); });
  const buf = Buffer.from(b64, 'base64'); const file = path.join(SHOTS, 'saved-by-0.14.ifc'); fs.writeFileSync(file, buf);
  await fitTo(cases[0].walls[0].b); await page.waitForTimeout(250); await planShot('A-0.14-step-plan');
  await fitTo(cases[1].walls[0].b); await page.waitForTimeout(250); await planShot('A-0.14-L60-plan');

  console.log('== B: the lab build opens that file, nothing touched');
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'from-0.14.ifc', mimeType: 'application/octet-stream', buffer: buf });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForSelector('[data-model-layout="plan"]', { timeout: 60000 });
  await page.waitForTimeout(2500);
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1500);
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length, null, { timeout: 60000 }).catch(() => {});
  const wait = () => page.waitForFunction(() => !/Working|Updating/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 60000 }).catch(() => {});
  await wait();
  await page.click('[data-model-layout="plan"]'); await settled();
  const B = await read();
  const planOv = overlap(B.walls.map((w) => w.plan)), bodyOv = overlap(B.walls.map((w) => w.body));
  const same = B.walls.every((w) => Math.abs(area(w.plan) - area(w.body)) <= 1);
  console.log('  seen: plan overlap ' + planOv.toFixed(0) + ' mm2, stored-body overlap ' + bodyOv.toFixed(0) + ' mm2, plan = body for every wall: ' + same + ', changed: ' + B.dirty + ', undo steps: ' + B.changes);
  ok(planOv <= 1, 'plan: the corners are closed (the plan outline is worked out when the file opens)', planOv);
  ok(bodyOv <= 1 && same, '3D and the stored IFC body: closed too (every wall body = its plan outline)', { bodyOv, same });
  ok(B.dirty === false && B.changes === 0, 'opening changed nothing the person has to save: the file is not marked changed and Undo is empty', { dirty: B.dirty, changes: B.changes });
  await fitTo(cases[0].walls[0].b); await page.waitForTimeout(250); await planShot('B-lab-step-plan');
  await fitTo(cases[1].walls[0].b); await page.waitForTimeout(250); await planShot('B-lab-L60-plan');
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(1200);
  await page.evaluate(([x, y]) => { const v = window.bimcraftLive.viewer; v.view?.('top'); }, [0, 0]).catch(() => {});
  await page.waitForTimeout(800); await shot('B-lab-3d-top');
  await page.click('[data-toggle="section"]').catch(() => {}); await page.waitForTimeout(600);
  await page.click('[data-sec-axis="top"]').catch(() => {}); await page.waitForTimeout(1200); await shot('B-lab-3d-cut');
  console.log('== C: save from the lab and reopen');
  const b64b = await page.evaluate(() => { const bytes = window.bimcraftLive.editor.save(); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); });
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'again.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(b64b, 'base64') });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForSelector('[data-model-layout="plan"]'); await page.click('[data-model-layout="plan"]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length, null, { timeout: 60000 }); await settled();
  const C = await read();
  ok(C.walls.length === 5 && overlap(C.walls.map((w) => w.body)) <= 1 && C.walls.every((w) => Math.abs(area(w.plan) - area(w.body)) <= 1), 'saved again and reopened: five walls, bodies closed', C.walls.length);
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e)); try { await shot('error'); } catch { /* none */ }
}
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimjoinsopen'], { stdio: 'ignore' }); } catch { /* none */ }
if (problems.length) console.log('page problems: ' + problems.slice(0, 5).join(' | '));
console.log(`\n${pass} ok, ${fail} failed in ${((Date.now() - t0) / 1000).toFixed(0)} s; shots in ${SHOTS}`);
process.exit(fail ? 1 : 0);
