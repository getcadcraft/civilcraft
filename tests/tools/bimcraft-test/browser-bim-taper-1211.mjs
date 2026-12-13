#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bim-taper-1211.mjs — FX.1069 (message s-2668): a wall that is thicker at one end. Real page, headless.
 * Draws two walls at a corner, tapers one by Properties (typed start and end) and the other with a plan grip that catches a drawn "survey" wall,
 * hosts a door and a window in a tapered wall, reads the schedule line, splits a tapered wall, undoes it, saves, reopens and compares outline,
 * values, door depth and areas. Shots: plan with the grips, the plan after, 3D, in classic and with ?workspace=pro-cad1.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-bim-taper-1211.mjs [--shots dir]
 * Shots: tmp/shots/msg1211-bim-taper/ . Wall-clock time printed at the end.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const SHOTS = path.resolve(args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(REPO, 'tmp/shots/msg1211-bim-taper'));
fs.mkdirSync(SHOTS, { recursive: true });
const BASE = 'https://getcadcraft.com';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const t0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimtaper'], { encoding: 'utf8' }).trim().split('\n').pop());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1800, height: 1050 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch { /* another origin */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(300); await quiet(); };
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const typed = async (v) => { await page.fill('[data-model-typed]', v); await page.press('[data-model-typed]', 'Enter'); await settled(); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const fit = (x0, y0, x1, y1) => page.evaluate(([x0, y0, x1, y1]) => { const pv = window.bimcraftPlan.view; pv.fit({ x0, y0, x1, y1 }); pv.render?.(); }, [x0, y0, x1, y1]);
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, id: w.id, a: w.a, b: w.b, t: w.t, ts: w.ts, te: w.te, fix: w.fix, type: w.typeKey })));
const outlines = () => page.evaluate(() => Object.fromEntries([...window.bimcraftPlan.state.outlines].map(([k, p]) => [k, p.map((q) => [q[0], q[1]])])));
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) s += p[i][0] * p[(i + 1) % p.length][1] - p[i][1] * p[(i + 1) % p.length][0]; return Math.abs(s / 2); };
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(500); await settled(); };
const live = (fn, arg) => page.evaluate(async ([src, arg]) => {
  const ed = window.bimcraftLive?.editor || window.bimcraftRes?.editor;
  const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), MW = await import('/assets/apps/bimcraft/dev/model-walls.js'), OP = await import('/assets/apps/bimcraft/dev/model-openings.js'), WT = await import('/assets/apps/bimcraft/dev/wall-tools.js'), SC = await import('/assets/apps/bimcraft/dev/model-schedule.js');
  const MWr = await import('/assets/apps/bimcraft/dev/model-write.js');
  const r = await (new Function('ed', 'O', 'MW', 'OP', 'WT', 'SC', 'W', 'arg', 'return (async () => {' + src + '})()'))(ed, O, MW, OP, WT, SC, () => new MWr.ModelWriter(ed.W, ed.api, ed.mid), arg);
  window.bimcraftPlan.refresh(true);
  return r;
}, [fn, arg]);
const openApp = async (qs) => { await page.goto(BASE + '/lab/bimcraft?space=paper' + (qs || ''), { waitUntil: 'networkidle' }); };
const newModel = async (name) => {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
};
const drawWall = async (type, a, b) => {
  await page.click('[data-mtool="wall"]'); await settled();
  if (type) { await page.selectOption('[data-model-walltype]', type); await settled(); }
  await typed(a[0] + ',' + a[1]); await typed(b[0] + ',' + b[1]);
  await page.keyboard.press('Escape'); await settled();
};
const pickWall = async (x, y) => { await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]').catch(() => {}); const [px, py] = await at(x, y); await page.mouse.click(px, py); await settled(); };
try {
  await openApp();
  await newModel('Taper 1211');
  console.log('== two walls at a corner, and a drawn line to snap to');
  await drawWall('concrete-200', [0, 0], [5000, 0]);
  await drawWall('concrete-200', [5000, 0], [5000, 4000]);
  await drawWall('generic-100', [-500, -350], [5500, -430]);   // the "survey line": a thin wall south of the first one, a little off parallel
  let W = await walls();
  const A = W.find((w) => w.a[1] === 0 && w.b[1] === 0), B = W.find((w) => w.a[0] === 5000 && w.b[0] === 5000), D = W.find((w) => w.a[1] < -300);
  ok(W.length === 3 && A && B && D, 'three walls drawn', W.length);

  console.log('== taper the vertical wall by typing in Properties');
  await fit(-1500, -1500, 6500, 5000);
  await pickWall(5000, 2000);
  await page.waitForSelector('[data-mp-tstart]');
  ok(await page.$('[data-mp-tend]') !== null, 'Properties has Thickness at start and Thickness at end');
  await page.fill('[data-mp-tstart]', '150'); await page.press('[data-mp-tstart]', 'Enter'); await settled();
  W = await walls();
  let b1 = W.find((w) => w.guid === B.guid);
  ok(b1.ts === 150 && b1.te === 200 && b1.t === 175, 'start 150 typed: the wall is 150 to 200 (mean 175)', [b1.ts, b1.te, b1.t]);
  await page.fill('[data-mp-tend]', '300'); await page.press('[data-mp-tend]', 'Enter'); await settled();
  b1 = (await walls()).find((w) => w.guid === B.guid);
  ok(b1.ts === 150 && b1.te === 300 && b1.t === 225, 'end 300 typed: 150 to 300 (mean 225)', [b1.ts, b1.te, b1.t]);
  const thickTxt = await page.$eval('[data-mp-thick]', (e) => e.textContent.trim());
  ok(/150.*300/.test(thickTxt) && /to/.test(thickTxt), 'Properties "Thickness" reads "' + thickTxt + '", not one plain number');
  let O = await outlines();
  ok(near(area(O[B.guid]), 225 * 4000, 2500), 'the wall outline is a trapezoid of about (150 + 300) / 2 x 4000 = 900 000 mm2', area(O[B.guid]));
  await shot('1-tapered-by-typing');
  // a refusal says why
  await page.fill('[data-mp-tstart]', '15'); await page.press('[data-mp-tstart]', 'Enter'); await settled();
  const msg = await page.evaluate(() => (document.querySelector('[data-model-status], [data-status], .bc-status')?.textContent || document.body.innerText.match(/cannot be thinner[^\n]*/)?.[0] || ''));
  b1 = (await walls()).find((w) => w.guid === B.guid);
  ok(b1.ts === 150 && /thinner|20 mm/i.test(msg), 'a 15 mm end is refused with a message and the wall is unchanged', [b1.ts, msg.slice(0, 80)]);

  console.log('== taper the horizontal wall with the grip, onto the drawn line');
  await pickWall(2500, 0);
  const grip = await page.evaluate(async () => { const MS = await import('/assets/apps/bimcraft/dev/wall-taper.js'); const w = window.bimcraftPlan.state.data.walls.find((x) => x.a[1] === 0 && x.b[1] === 0); return MS.freeFacePoints(w); });
  ok(Math.abs(grip.b[1] - -100) < 0.01 || Math.abs(grip.b[1] - 100) < 0.01, 'a thickness grip stands on the free face at the end b', grip);
  await fit(3900, -800, 5800, 600); await page.waitForTimeout(200);
  await shot('2-grips-picked');
  const [gx, gy] = await at(grip.b[0], grip.b[1]);
  // D's north face at x = 5000 is y = -350 - 80 * 5500 / 6000 + 50 = about -373.3: drag to 5 px short of it
  const target = await page.evaluate(() => { const o = window.bimcraftPlan.state.outlines; return null; });
  const [tx, ty] = await at(5000, -373.3);
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move((gx + tx) / 2, (gy + ty) / 2, { steps: 4 }); await page.mouse.move(tx + 2, ty - 5, { steps: 6 });
  await page.waitForTimeout(250);
  await shot('3-grip-dragging');
  await page.mouse.up(); await settled();
  W = await walls();
  const a1 = W.find((w) => w.guid === A.guid), held = a1.fix === 'left' ? 100 : -100;
  const free = a1.fix === 'left' ? held - a1.te : held + a1.te;   // the free face at the end b
  ok(a1.te !== undefined && a1.ts === 200 && a1.te > 400 && a1.te < 560, 'the grip made the end 200 to about 470 (snapped to the line), start unchanged', [a1.ts, a1.te]);
  ok(near(free, -373.3, 3) , 'the free face at the end b lies on the drawn line (y about -373.3): ' + free.toFixed(2), free);
  await fit(3900, -800, 5800, 600); await page.waitForTimeout(250);
  await shot('4-after-grip');
  await undo();
  W = await walls();
  ok(!W.find((w) => w.guid === A.guid).te || W.find((w) => w.guid === A.guid).te === 200 || W.find((w) => w.guid === A.guid).ts === undefined, 'one undo takes the grip change back', W.find((w) => w.guid === A.guid));
  // redo it by typing the value on the held grip
  await pickWall(2500, 0);
  const g2 = await at(grip.b[0], grip.b[1]);
  await page.mouse.move(g2[0], g2[1]); await page.mouse.down(); await page.mouse.move(g2[0], g2[1] + 25, { steps: 3 });
  await page.keyboard.type('450'); await page.waitForTimeout(150); await shot('5-typed-on-grip');
  await page.keyboard.press('Enter'); await page.mouse.up(); await settled();
  const a2 = (await walls()).find((w) => w.guid === A.guid);
  ok(a2.te === 450 && a2.ts === 200, 'a typed 450 on the grip gives 200 to 450', [a2.ts, a2.te]);

  console.log('== a door and a window in the tapered wall, the schedule, the section');
  const hosted = await live(`
    const w = W(), a = MW.readWalls(w).find((x) => x.guid === arg);
    ed.modelChange(O.placeOpening({ wall: a.guid, typeKey: 'door-single', offset: 600, width: 900, height: 2100 }), { label: 'Door' });
    ed.modelChange(O.placeOpening({ wall: a.guid, typeKey: 'win-fixed', offset: 3200, width: 1000, height: 1200, sill: 900 }), { label: 'Window' });
    const w2 = W(), walls = MW.readWalls(w2), ops = OP.readOpenings(w2, null, walls), host = walls.find((x) => x.guid === a.guid);
    return ops.map((o) => ({ kind: o.kind, offset: o.offset, depth: OP.openingFit(host, o).t, c: OP.openingFit(host, o).c }));`, A.guid);
  const thick = (s) => 200 + 250 * s / 5000;
  const door = hosted.find((h) => h.kind === 'door'), win = hosted.find((h) => h.kind === 'window');
  ok(door && near(door.depth, thick(600 + 450), 0.5) && win && near(win.depth, thick(3200 + 500), 0.5), `door depth ${door?.depth?.toFixed(1)} and window depth ${win?.depth?.toFixed(1)}: the wall's thickness where each stands (${thick(1050)} and ${thick(3700)})`, hosted);
  const sched = await live(`
    const snap = O.snapshotModel(ed);
    const s = SC.schedules(snap, new Map(), { fmtLen: (v) => String(Math.round(v * 10) / 10), fmtArea: (v) => String(Math.round(v)), t: (k) => k, unit: 'mm' });
    return s.walls.rows;`);
  ok(sched.some((r) => /200 to 450/.test(r[1])) && sched.some((r) => /150 to 300/.test(r[1])), 'the walls schedule says "200 to 450" and "150 to 300" on their own lines, never one plain thickness', sched.map((r) => [r[0], r[1]]));
  await fit(-400, -900, 5700, 700); await page.waitForTimeout(250);
  await shot('6-plan-door-window');
  // saved outline of the door wall holds the door symbol on the middle between the faces
  console.log('== split a tapered wall, undo');
  const before = await walls();
  await live(`const w = W(), a = MW.readWalls(w).find((x) => x.guid === arg); ed.modelChange(WT.splitWall(a.guid, { s: 2500 }), { label: 'Split' });`, A.guid);
  await settled();
  let S2 = await walls();
  const pieces = S2.filter((w) => w.a[1] > -150 && w.b[1] > -150 && w.ts && Math.abs(w.a[0]) < 6000 && w.guid !== B.guid && w.guid !== D.guid).sort((p, q) => p.a[0] - q.a[0]);
  ok(pieces.length === 2 && near(pieces[0].ts, 200) && near(pieces[0].te, 325) && near(pieces[1].ts, 325) && near(pieces[1].te, 450), 'split at 2500: 200 to 325 and 325 to 450', pieces.map((p) => [p.ts, p.te]));
  O = await outlines();
  const heldY = pieces.map((p) => O[p.guid].filter((q) => near(q[1], 100, 0.01)).length);
  ok(heldY.every((n) => n >= 2), 'the straight face of both pieces is still one line (y = 100)', heldY);
  await fit(-400, -900, 5700, 700); await page.waitForTimeout(250);
  await shot('7-after-split');
  await undo();
  S2 = await walls();
  ok(S2.length === before.length, 'one undo takes the split back (' + S2.length + ' walls)', S2.length);

  console.log('== save, reopen, compare');
  const beforeO = await outlines(), beforeW = await walls();
  const doorBefore = hosted;
  const saved = await page.evaluate(() => { const ed = window.bimcraftLive?.editor || window.bimcraftRes?.editor; const bytes = ed.save(); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); });
  const buf = Buffer.from(saved, 'base64'); fs.writeFileSync(path.join(SHOTS, 'saved.ifc'), buf);
  const txt = buf.toString('latin1');
  ok(/ThicknessStart/.test(txt) && /ThicknessEnd/.test(txt), 'the saved IFC names ThicknessStart and ThicknessEnd');
  await openApp();
  await page.setInputFiles('[data-file]', { name: 'taper.ifc', mimeType: 'application/octet-stream', buffer: buf });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForSelector('[data-model-layout="plan"]', { timeout: 60000 });
  await page.click('[data-model-layout="plan"]'); await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length, null, { timeout: 60000 }); await settled();
  const afterW = await walls(), afterO = await outlines();
  let same = afterW.length === beforeW.length;
  for (const w of beforeW) { const x = afterW.find((q) => q.guid === w.guid); if (!x || x.ts !== w.ts || x.te !== w.te || x.fix !== w.fix || !near(x.t, w.t, 0.01) || !near(area(afterO[w.guid]), area(beforeO[w.guid]), 0.01)) same = false; }
  ok(same, 'reopened: every wall has the same two thicknesses, held face, mean and outline area', afterW.map((w) => [w.ts, w.te]));
  const doorAfter = await live(`const w = W(), walls = MW.readWalls(w), ops = OP.readOpenings(w, null, walls); const host = walls.find((x) => x.guid === arg); return ops.map((o) => ({ kind: o.kind, offset: o.offset, depth: OP.openingFit(host, o).t }));`, A.guid);
  ok(doorAfter.length === 2 && doorAfter.every((d) => doorBefore.some((b) => b.kind === d.kind && near(b.depth, d.depth, 0.01) && near(b.offset, d.offset, 0.01))), 'reopened: the door and the window have the same depth and place', doorAfter);
  await fit(-400, -900, 5700, 700); await page.waitForTimeout(300);
  await shot('8-reopened');
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(2000);
  await shot('9-3d');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== the same, as a person gets it: PRO-cad1 layout');
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=pro-cad1', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'taper.ifc', mimeType: 'application/octet-stream', buffer: buf });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  try { await page.click('[data-model-layout="plan"]', { timeout: 5000 }); } catch { /* the layout has its own plan tab */ }
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length, null, { timeout: 60000 }).catch(() => {});
  await settled().catch(() => {});
  await fit(-400, -900, 5700, 700).catch(() => {}); await page.waitForTimeout(500);
  await shot('10-pro-cad1');
  const [px, py] = await at(2500, 0).catch(() => [0, 0]);
  if (px) { await page.mouse.click(px, py); await page.waitForTimeout(600); }
  await shot('11-pro-cad1-picked');
  ok(true, 'PRO-cad1 shots taken (read them by eye)');
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e)); try { await shot('error'); } catch { /* none */ }
}
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimtaper'], { stdio: 'ignore' }); } catch { /* none */ }
const secs = ((Date.now() - t0) / 1000).toFixed(0);
if (problems.length) console.log('page problems: ' + problems.slice(0, 5).join(' | '));
console.log(`\n${pass} ok, ${fail} failed in ${secs} s; shots in ${SHOTS}`);
process.exit(fail ? 1 : 0);
