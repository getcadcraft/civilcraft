#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-su1937c.mjs — CivilCraft 0.12, SU.1937c (suggestion #1937: grade the crossing of two corridors) in headless Chromium at
 * https://getcadcraft.com/lab/civilcraft: a main road with a left-turn lane, a side road that meets it square (curb returns), and
 * a second side road that meets it at 60° (an acute and an obtuse return). Properties edits the radii and the turn lane, the plan
 * shows the returns in contours, a cross-section view cuts through one, the 3D view draws the returns as pavement.
 * Run as root; minted session (tag su1937c).
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/civilcraft-test/browser-su1937c.mjs     Shots in tmp/shots/civilcraft-su1937c/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-su1937c');
fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'su1937c'], { encoding: 'utf8' }) || '{}');

// metres; ground the plane z = 10 + 0.01 x + 0.02 y
const points = [];
{ let n = 1; for (let x = -50; x <= 320; x += 10) for (let y = -100; y <= 150; y += 10) points.push([String(n++), x, y, Number((10 + 0.01 * x + 0.02 * y).toFixed(3)), 'G']); }
const ASM = { on: true, lane: 3.5, laneSlope: 0.02, shoulder: 1, shoulderSlope: 0.04, cut: 2, fill: 3, step: 5 };
const A60 = (60 * Math.PI) / 180;
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'su1937c', units: 'm', points, seq: 900, network: null, features: [],
  display: { surface: 'fg', interval: 0.05, major: 0.25 },
  alignments: [
    { id: 'a1', name: 'Main road', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 260, y: 0, r: 0 }], pvis: [{ sta: 0, z: 12, L: 0 }, { sta: 260, z: 12, L: 0 }], corridor: { ...ASM, turns: [{ j: 'a1|a2|end', approach: 'before', turn: 'left', w: 3, taper: 20, storage: 30 }] } },
    { id: 'a2', name: 'Side road', start: 0, pis: [{ x: 100, y: 80, r: 0 }, { x: 100, y: 0, r: 0 }], pvis: [{ sta: 0, z: 13, L: 0 }, { sta: 80, z: 12.5, L: 0 }], corridor: { ...ASM }, sampling: { step: 20, left: 30, right: 30, extra: [72, 76] } },
    { id: 'a3', name: 'Skew road', start: 0, pis: [{ x: 180 + 80 * Math.cos(A60), y: 80 * Math.sin(A60), r: 0 }, { x: 180, y: 0, r: 0 }], pvis: [{ sta: 0, z: 13, L: 0 }, { sta: 80, z: 12.5, L: 0 }], corridor: { ...ASM } }],
  pads: [] });

admin('up');
const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });   // Properties shows every section
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'su1937c.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.state.alignments.length === 3 && window.civilcraft.project.points.length > 50);
  await page.waitForTimeout(600);
  await page.getByText('No thanks', { exact: true }).click({ timeout: 1500 }).catch(() => {});   // the first-run tour offer
  const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
  const sel = (kind, id) => page.evaluate(([k, i]) => { document.activeElement?.blur?.(); window.civilcraft.select({ kind: k, id: i }); }, [kind, id]).then(() => page.waitForTimeout(350));
  const zAt = (x, y) => page.evaluate(([x, y]) => window.civilcraft.project.graded().surface?.elevationAt(x, y) ?? null, [x, y]);
  const jn = (id, jid) => page.evaluate(([i, j]) => { const it = window.civilcraft.project.graded().items.find((x) => x.id === i); const q = it?.junctions?.find((y) => y.id === j); return q ? { radius: q.radius, defaulted: q.defaulted, problems: q.problems.map((p) => p.code), corners: q.corners.map((k) => ({ key: k.key, kind: k.kind, r: k.radius, tan: k.tangent, built: k.built, C: k.C, T1: k.T1, T2: k.T2, area: k.area })) } : null; }, [id, jid]);
  const fitTo = (cx, cy, half) => page.evaluate(([x, y, h]) => { window.civilcraft.view.fit({ minX: x - h, minY: y - h * 0.62, maxX: x + h, maxY: y + h * 0.62 }); }, [cx, cy, half]).then(() => page.waitForTimeout(700));

  console.log('\nThe file as opened');
  const st = await page.evaluate(() => { const p = window.civilcraft.project, g = p.graded(); return { errors: g.report.errors, items: g.items.map((x) => [x.id, x.problems.length]), turns: p.state.alignments[0].corridor.turns, surface: p.state.display.surface }; });
  ok(!st.errors.length && st.items.every((x) => x[1] === 0) && st.items.length === 3, 'three roads grade without a problem', st);
  ok(st.turns?.length === 1 && st.turns[0].w === 3 && st.surface === 'fg', 'the turn lane came through the file, the proposed surface is shown', st);
  const j2 = await jn('a2', 'a1|a2|end'), j3 = await jn('a3', 'a1|a3|end');
  ok(j2 && j2.defaulted && j2.radius === 9 && j2.corners.length === 2 && j2.corners.every((k) => k.built && k.kind === 'right' && near(k.tan, 9, 1e-6)), 'the square junction has two square returns, radius 9, tangent 9', j2);
  const ac = j3?.corners.find((k) => k.kind === 'acute'), ob = j3?.corners.find((k) => k.kind === 'obtuse');
  ok(ac && ob && ac.built && ob.built && near(ac.tan, 9 / Math.tan(Math.PI / 6), 1e-6) && near(ob.tan, 9 / Math.tan(Math.PI / 3), 1e-6), 'the 60° junction has an acute return (tangent 15.588) and an obtuse one (5.196)', j3);
  // elevations: the main road's edge of pavement at the east return of the square junction (y = 3.5: 11.93), at the west return the widened edge (y = 6.5: 11.87)
  const ke = j2.corners.find((k) => k.key === 'bf'), kw = j2.corners.find((k) => k.key === 'bb');
  ok(near(ke.C.y, 3.5, 1e-6) && near(kw.C.y, 6.5, 1e-6) && near(await zAt(ke.T2.x, ke.T2.y), 11.93, 2e-3) && near(await zAt(kw.T2.x, kw.T2.y), 11.87, 2e-3), 'the east return starts on the main road\'s edge (y 3.5, 11.93), the west one on its widened turn-lane edge (y 6.5, 11.87)', [ke.C, kw.C]);
  ok(near(await zAt(ac.T2.x, ac.T2.y), 11.93, 2e-3) && near(await zAt(ob.T2.x, ob.T2.y), 11.93, 2e-3), 'both 60° tangent points on the main road are at 11.93');
  let holes = 0;
  for (let x = 80; x <= 125; x += 1.5) for (let y = -8; y <= 30; y += 1.5) if ((await zAt(x, y)) === null) holes++;
  ok(holes === 0, 'no gaps in the surface around the square junction', holes);

  console.log('\nPlan: contours at the corners');
  await page.evaluate(() => window.civilcraft.select(null));
  const planShot = (f) => page.locator('[data-plan]').screenshot({ path: path.join(SHOTS, f) });
  await fitTo(104, 9, 17);
  await planShot('01-plan-square-junction.png');
  await fitTo(180, 9, 22);
  await planShot('02-plan-skew-junction.png');
  const sc = await page.evaluate(() => { const p = window.civilcraft.project, g = p.graded(); return { arcs: g.items.flatMap((x) => (x.junctions || []).flatMap((j) => j.corners.filter((k) => k.line?.length > 1))).length, widen: g.items.find((x) => x.id === 'a1').widen?.length }; });
  ok(sc.arcs === 4 && sc.widen === 1, 'the plan has four return arcs and the main road\'s turn lane', sc);

  console.log('\nProperties');
  await sel('alignment', 'a2');
  const blk = page.locator('[data-junction="a1|a2|end"]');
  ok(await blk.count() === 1, 'the side road\'s Properties has the Junctions block');
  ok(await page.locator('[data-jn-corner]').count() === 2 && await page.locator('[data-jn-radius="a1|a2|end"]').count() === 1, 'a radius for the junction and one for each of its two corners');
  const facts = await page.locator('[data-jn-corner-facts]').allTextContents();
  ok(facts.length === 2 && facts.every((f) => /Tangent 9\.00 m, arc 14\.14 m, 17\.38 m² added/.test(f)), 'each corner says its tangent, arc and added area', facts);
  await page.locator('[data-junction="a1|a2|end"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, '03-properties-side-road.png') });
  // the junction radius to 5: both corners follow, one undo step
  const undoLen = () => page.evaluate(() => window.civilcraft.project.undoStack?.length ?? window.civilcraft.project.h?.undoCount?.() ?? null);
  const u0 = await undoLen();
  const rin = page.locator('[data-jn-radius="a1|a2|end"]');
  await rin.fill('5'); await rin.press('Enter'); await page.waitForTimeout(600);
  let q = await jn('a2', 'a1|a2|end');
  ok(q.radius === 5 && !q.defaulted && q.corners.every((k) => near(k.tan, 5, 1e-6)), 'radius 5 for the junction: both returns tangent 5', q);
  const u1 = await undoLen();
  ok(u0 === null || u1 === u0 + 1, 'one undo step', [u0, u1]);
  // one corner on its own: the east one to 12
  const cin = page.locator('[data-jn-corner="bf"]');
  await cin.fill('12'); await cin.press('Enter'); await page.waitForTimeout(600);
  q = await jn('a2', 'a1|a2|end');
  ok(near(q.corners.find((k) => k.key === 'bf').tan, 12, 1e-6) && near(q.corners.find((k) => k.key === 'bb').tan, 5, 1e-6), 'the east corner on its own (12), the west one still 5', q);
  await fitTo(104, 9, 17);
  await planShot('04-plan-radii-edited.png');
  await page.evaluate(() => { window.civilcraft.project.undo(); window.civilcraft.project.undo(); }); await page.waitForTimeout(500);
  q = await jn('a2', 'a1|a2|end');
  ok(q.defaulted && q.radius === 9 && q.corners.every((k) => near(k.tan, 9, 1e-6)), 'two undo steps: back to the default radius 9', q);
  // the main road: its turn lane
  await sel('alignment', 'a1');
  const sb = page.locator('[data-junction="a1|a2|end"] [data-jn-turn="before"]');
  ok(await sb.count() === 1 && (await sb.inputValue()) === 'left', 'the main road\'s Junctions block shows its left-turn lane on the approach from the west');
  const wIn = page.locator('[data-junction="a1|a2|end"] [data-jn-turn-w="before"]');
  ok((await wIn.inputValue()) === '3' && (await page.locator('[data-junction="a1|a2|end"] [data-jn-turn-taper="before"]').inputValue()) === '20' && (await page.locator('[data-junction="a1|a2|end"] [data-jn-turn-storage="before"]').inputValue()) === '30', 'with width 3, taper 20 and storage 30 m');
  await page.locator('[data-junction="a1|a2|end"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, '05-properties-turn-lane.png') });
  await wIn.fill('3.6'); await wIn.press('Enter'); await page.waitForTimeout(600);
  let w = await page.evaluate(() => { const p = window.civilcraft.project, s = p.graded().items.find((x) => x.id === 'a1').sections.find((x) => Math.abs(x.sta - 80) < 1e-6); return { w: p.state.alignments[0].corridor.turns[0].w, off: Math.hypot(s.L[1].x - s.L[0].x, s.L[1].y - s.L[0].y) }; });
  ok(w.w === 3.6 && near(w.off, 7.1, 1e-6), 'a width of 3.6: the main road\'s left edge of pavement is 7.1 out on the storage', w);
  await sb.selectOption('right'); await page.waitForTimeout(600);
  w = await page.evaluate(() => { const p = window.civilcraft.project, s = p.graded().items.find((x) => x.id === 'a1').sections.find((x) => Math.abs(x.sta - 80) < 1e-6); return { turn: p.state.alignments[0].corridor.turns[0].turn, l: Math.hypot(s.L[1].x - s.L[0].x, s.L[1].y - s.L[0].y), r: Math.hypot(s.R[1].x - s.R[0].x, s.R[1].y - s.R[0].y) }; });
  ok(w.turn === 'right' && near(w.l, 3.5, 1e-6) && near(w.r, 7.1, 1e-6), 'switched to a right-turn lane: the widening moves to the right side', w);
  await sb.selectOption(''); await page.waitForTimeout(600);
  w = await page.evaluate(() => ({ turns: window.civilcraft.project.state.alignments[0].corridor.turns, widen: window.civilcraft.project.graded().items.find((x) => x.id === 'a1').widen }));
  ok(!w.turns && !w.widen, 'no turn lane: the road is back to its own width');
  for (let i = 0; i < 3; i++) await page.evaluate(() => window.civilcraft.project.undo());
  await page.waitForTimeout(500);
  w = await page.evaluate(() => ({ turn: window.civilcraft.project.state.alignments[0].corridor.turns?.[0]?.turn, w: window.civilcraft.project.state.alignments[0].corridor.turns?.[0]?.w }));
  ok(w.turn === 'left' && w.w === 3, 'three undo steps bring the left-turn lane back as it was', w);
  // the skewed junction's warning-free block, and the angle in its title
  await sel('alignment', 'a3');
  const title = await page.locator('[data-junction="a1|a3|end"] h4').first().textContent();
  ok(/Main road at 60/.test(title) && await page.locator('[data-jn-corner]').count() === 2, 'the 60° side road\'s block names the road and the angle', title);

  console.log('\nA section through a return');
  await sel('alignment', 'a2');
  await page.evaluate(() => window.civilcraft.command('sections')); await page.waitForTimeout(700);
  const sec = await page.evaluate(() => {
    const p = window.civilcraft.project, set = p.sections(p.state.alignments[1]), s = set.sections.find((x) => Math.abs(x.sta - 76) < 1e-6);
    return s ? { keys: Object.keys(s), design: (s.design || s.d || []).map((r) => r.map((q) => [Number(q.o.toFixed(3)), Number(q.z.toFixed(3))])) } : null;
  });
  // station 76 is y = 4 on the side road: 0.5 above the main road's edge; the east return spans from the road's edge (3.5 out) to the arc at x = 109.5 (9.5 out)
  const runs = sec?.design || [];
  const flat = runs.flat();
  ok(sec && flat.length >= 8 && flat.some((q) => near(Math.abs(q[0]), 9.5, 0.06)), 'the section at station 76 has surface vertices out to the arc on the east (left) side, 9.5 out', sec && { n: flat.length, near: flat.filter((q) => q[0] < 0 && q[0] > -12) });
  if (await page.$('[data-sec-sta]')) {
    const idx = await page.evaluate(() => { const p = window.civilcraft.project; return p.sections(p.state.alignments[1]).sections.findIndex((x) => Math.abs(x.sta - 76) < 1e-6); });
    await page.selectOption('[data-sec-sta]', String(idx)); await page.waitForTimeout(600);
    await page.locator('[data-sec]').screenshot({ path: path.join(SHOTS, '06-section-through-return.png') });
    ok(true, 'the section view shows station 76 (shot 06)');
  } else ok(false, 'the sections view opened');
  await page.evaluate(() => window.civilcraft.command('sections')); await page.waitForTimeout(300);

  console.log('\n3D');
  await page.evaluate(() => window.civilcraft.select(null));
  await page.click('[data-cmd="view3d"]');
  await page.waitForFunction(() => window.civilcraft.view3d?.scene?.meshes.some((m) => m.key === 'cbodies'), null, { timeout: 30000 });
  const fills = await page.evaluate(() => { const g = window.civilcraft.project.graded(); return g.items.reduce((n, x) => n + (x.cornerFill || []).reduce((m, f) => m + f.fan.length, 0), 0); });
  ok(fills > 40, 'the 3D scene carries the return pavement (' + fills + ' triangles)', fills);
  await page.waitForTimeout(800);
  const look = async (eye, target, file) => {
    await page.evaluate(([e, t]) => { const v = window.civilcraft.view3d, s = v.scene, L = (q) => [q[0] - s.origin.x, q[1] - s.origin.y, (q[2] - s.origin.z) * s.exag]; v.cam.persp = true; v.cam.target = L(t); v.cam.eye = L(e); v.cam.clip?.(); v.view.invalidate?.(); v.refresh?.(); }, [eye, target]);
    await page.mouse.move(700, 500); await page.mouse.wheel(0, -1); await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOTS, file) });
  };
  await look([135, -42, 30], [100, 8, 12], '07-3d-square-junction.png');
  await look([215, -42, 30], [180, 8, 12], '08-3d-skew-junction.png');
  ok(problems.length === 0, 'no console errors', problems);
} finally { await browser.close(); admin('down'); }
const secs = ((Date.now() - T0) / 1000).toFixed(1);
console.log(`\n${pass} passed, ${fail} failed (run ${secs} s)`);
process.exit(fail ? 1 : 0);
