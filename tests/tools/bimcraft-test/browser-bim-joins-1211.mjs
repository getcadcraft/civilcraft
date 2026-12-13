#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bim-joins-1211.mjs — FX.1068 (message s-2668): walls that meet at a corner that is not 90 degrees join cleanly. Real page, headless.
 * Draws the surveyed-wall cases with TYPED coordinates (the Wall tool's typed entry: "x,y"), on a wall line turned 4 degrees off the x axis:
 * L corners of 86 / 94 / 60 / 120 / 135 degrees in one and two thicknesses, a step (long wall, short return, next long wall: the return shorter
 * than the walls are thick), the same step a few degrees off square, a T at 80 degrees, a sharp corner, then butt and square-off styles on the step.
 * It measures the plan outlines the page really drew (overlap of the bodies, one shared cut at each corner), saves a plan shot zoomed on each corner,
 * a 3D shot, saves the model, reopens it, and compares.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-bim-joins-1211.mjs [--target lab|use] [--shots dir]
 * --target use runs the SAME cases on the released build (/use/bimcraft): its failures are the reproduction and are reported, not counted.
 * Shots: tmp/shots/msg1211-bim-joins/<target>/ . Wall-clock time printed at the end.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const TARGET = args.includes('--target') ? args[args.indexOf('--target') + 1] : 'lab';
const SHOTS = path.resolve(args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(REPO, 'tmp/shots/msg1211-bim-joins', TARGET));
fs.mkdirSync(SHOTS, { recursive: true });
const BASE = 'https://getcadcraft.com';
const URL_APP = TARGET === 'use' ? '/use/bimcraft' : '/lab/bimcraft';
const { chain, overlap, cutGap } = await import(pathToFileURL(path.join(REPO, 'tools/bimcraft-test/wall-corners-test.mjs')).href);
let pass = 0, fail = 0, reproduced = [];
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else if (TARGET === 'use') { reproduced.push(m); console.log('  SEEN ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const t0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimjoins'], { encoding: 'utf8' }).trim().split('\n').pop());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch { /* another origin */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(200); await quiet(); };
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const planShot = async (n) => { const r = await page.evaluate(() => { const b = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return { x: Math.max(0, b.left), y: Math.max(0, b.top), width: Math.min(b.width, innerWidth - b.left), height: Math.min(b.height, innerHeight - b.top) }; }); await page.screenshot({ path: path.join(SHOTS, n + '.png'), clip: r }); };
const typed = async (v) => { await page.fill('[data-model-typed]', v); await page.press('[data-model-typed]', 'Enter'); await settled(); };
const f3 = (v) => v.toFixed(3);
const model = () => page.evaluate(() => {
  const S = window.bimcraftPlan.state;
  return { walls: S.data.walls.map((w) => ({ guid: w.guid, key: w.guid, a: w.a, b: w.b, t: w.t, type: w.typeKey })), outlines: [...S.outlines].map(([k, p]) => [k, p.map((q) => [q[0], q[1]]), p.ends ? { a: p.ends.a, b: p.ends.b } : null]) };
});
const measure = async (cases) => {
  const m = await model(), o = new Map(m.outlines.map(([k, p, e]) => { const q = p.slice(); if (e) q.ends = e; return [k, q]; }));
  return { m, o };
};
try {
  await page.goto(BASE + URL_APP + '?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Joins 1211'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  // the cases: each is a list of walls {type, a, b} at its own place on the sheet (14 m apart)
  const T3 = 'ext-300', T2 = 'generic-200';
  const cases = [];
  let col = 0, row = 0;
  const place = (name, steps, types, extra = {}) => {
    const origin = [col * 14000, -row * 12000];
    const w = chain(steps, 4, origin);
    cases.push({ name, walls: w.map((x, i) => ({ ...x, type: types[i] || types[0] })), origin, ...extra });
    if (++col >= 4) { col = 0; row++; }
  };
  for (const interior of [86, 94, 60, 120, 135]) place(`L${interior}-same`, [[0, 4000, 300], [180 - interior, 3000, 300]], [T3]);
  for (const interior of [86, 60]) place(`L${interior}-two`, [[0, 4000, 300], [180 - interior, 3000, 200]], [T3, T2]);
  place('step-r150', [[0, 4000, 300], [90, 150, 300], [-90, 4000, 300]], [T3]);
  place('step-r150-off3', [[0, 4000, 300], [93, 150, 300], [-91, 4000, 300]], [T3]);
  place('step-r150-offm3', [[0, 4000, 300], [87, 150, 300], [-89, 4000, 300]], [T3]);
  place('step-r300-off8', [[0, 4000, 300], [98, 300, 300], [-96, 4000, 300]], [T3]);
  place('step-thin-r150', [[0, 4000, 300], [90, 150, 200], [-90, 4000, 200]], [T3, T2, T2]);
  place('sharp20', [[0, 3000, 300], [160, 3000, 300]], [T3]);
  // a T at 80 degrees: the through wall, then the stem
  { const h = chain([[0, 8000, 300]], 4, [col * 14000, -row * 12000])[0];
    const th = 80 * Math.PI / 180, R = 4 * Math.PI / 180, o = [col * 14000, -row * 12000];
    const rot = (p) => { const q = [o[0] + p[0], o[1] + p[1]]; return [q[0] * Math.cos(R) - q[1] * Math.sin(R), q[0] * Math.sin(R) + q[1] * Math.cos(R)]; };   // as chain(): the whole chain, origin included, is turned about the sheet origin
    cases.push({ name: 'T80', walls: [{ ...h, type: T3 }, { key: 'w1', a: rot([4000 + 3000 * Math.cos(th), 3000 * Math.sin(th)]), b: rot([4000, 0]), t: 300, type: T3 }], origin: o, tee: true }); }

  console.log('== drawing ' + cases.length + ' cases with typed coordinates');
  let curType = null;
  for (const c of cases) {
    for (const w of c.walls) {
      await page.click('[data-mtool="wall"]'); await settled();
      if (w.type !== curType) { await page.selectOption('[data-model-walltype]', w.type); curType = w.type; await settled(); }
      await typed(f3(w.a[0]) + ',' + f3(w.a[1])); await typed(f3(w.b[0]) + ',' + f3(w.b[1]));
      await page.keyboard.press('Escape'); await settled();
    }
  }
  const { m: M0, o: O0 } = await measure();
  ok(M0.walls.length === cases.reduce((n, c) => n + c.walls.length, 0), 'every typed wall was drawn: ' + M0.walls.length, M0.walls.length);
  // the typed end points land exactly (to 0.001 mm)
  const first = cases[0].walls[0], got = M0.walls.find((w) => Math.hypot(w.a[0] - first.a[0], w.a[1] - first.a[1]) < 0.01 || Math.hypot(w.b[0] - first.a[0], w.b[1] - first.a[1]) < 0.01);
  ok(!!got, 'a typed point is exact (the first wall starts where it was typed)', [first.a, M0.walls[0]]);

  console.log('== every corner: no overlap, one shared cut');
  const nearW = (p) => M0.walls.find((w) => Math.hypot(w.a[0] - p[0], w.a[1] - p[1]) < 0.5 && true);
  const byEnds = (a, b) => M0.walls.find((w) => (Math.hypot(w.a[0] - a[0], w.a[1] - a[1]) < 0.5 && Math.hypot(w.b[0] - b[0], w.b[1] - b[1]) < 0.5) || (Math.hypot(w.a[0] - b[0], w.a[1] - b[1]) < 0.5 && Math.hypot(w.b[0] - a[0], w.b[1] - a[1]) < 0.5));
  const results = [];
  for (const c of cases) {
    const real = c.walls.map((w) => byEnds(w.a, w.b)), polys = real.map((w) => O0.get(w.guid));
    const ov = overlap(polys);
    let gap = 0;
    if (!c.tee && c.name.indexOf('sharp') < 0) for (let i = 0; i + 1 < real.length; i++) {
      // the wall list may hold a wall end-for-start or start-for-end: find which ends meet
      const A = real[i], B = real[i + 1];
      let best = null;
      for (const ea of ['a', 'b']) for (const eb of ['a', 'b']) if (Math.hypot(A[ea][0] - B[eb][0], A[ea][1] - B[eb][1]) < 0.5) best = [ea, eb];
      if (best) gap = Math.max(gap, cutGap(O0, A, best[0], B, best[1]));
    }
    results.push([c.name, ov, gap]);
    ok(ov <= 1 && gap <= 0.01, `${c.name}: bodies overlap ${ov.toFixed(1)} mm2, cut gap ${gap.toFixed(3)} mm`, { ov, gap, ...(ov > 1 ? { walls: real.map((w) => [w.a, w.b, w.t]), polys } : {}) });
  }
  // a zoomed plan shot on each case
  for (const c of cases) {
    const pts = c.walls.flatMap((w) => [w.a, w.b]);
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    // the corner the case is about: the middle node of the chain (the first wall's end), the T's foot
    const node = c.tee ? c.walls[1].b : c.walls[0].b;
    await page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view; pv.fit({ x0: x - 700, y0: y - 450, x1: x + 700, y1: y + 450 }); pv.render?.(); }, node);
    await page.waitForTimeout(250);
    await planShot('plan-' + c.name);
  }
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.fit?.(); });

  console.log('== 3D: the same walls as bodies');
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(1500);
  await shot('3d-all');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(400);

  console.log('== styles on the step (butt, square off), then save and reopen');
  const stepCase = cases.find((c) => c.name === 'step-r150-off3');
  if (TARGET === 'lab') {
    const styled = await page.evaluate(async (ws) => {
      const JS = await import('/assets/apps/bimcraft/dev/wall-joinstyle.js');
      const MW = await import('/assets/apps/bimcraft/dev/model-walls.js');
      const ed = window.bimcraftLive?.editor || window.bimcraftRes?.editor;
      if (!ed) return { err: 'no editor' };
      const W = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(ed.W, ed.api, ed.mid);
      const all = MW.readWalls(W), near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5;
      const mine = ws.map((w) => all.find((x) => (near(x.a, w.a) && near(x.b, w.b)) || (near(x.a, w.b) && near(x.b, w.a))));
      const recs = MW.readJoinRecords(W).filter((r) => r.kind === 'L' && mine.some((x) => x && (x.guid === r.a.guid || x.guid === r.b.guid)) && mine.some((x) => x && x.guid === r.b.guid) && mine.some((x) => x && x.guid === r.a.guid));
      const out = [];
      for (const style of ['butt', 'square']) {
        for (const r of recs) ed.modelChange(JS.setJoinStyle(r.key, { style, through: r.a.guid }), { label: 'Join style' });
        window.bimcraftPlan.refresh(true);
        await new Promise((r) => setTimeout(r, 900));
        const S = window.bimcraftPlan.state;
        out.push({ style, polys: mine.map((x) => (S.outlines.get(x.guid) || []).map((q) => [q[0], q[1]])) });
      }
      return { out, n: recs.length };
    }, stepCase.walls);
    ok(!styled.err && styled.n === 2, 'two L corners of the step found for the style change', styled);
    if (styled.out) {
      await settled();
      for (const s of styled.out) ok(overlap(s.polys) <= 1, `step: ${s.style} style, bodies do not overlap`, overlap(s.polys));
    }
    await page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view; pv.fit({ x0: x - 700, y0: y - 450, x1: x + 700, y1: y + 450 }); pv.render?.(); }, stepCase.walls[0].b);
    await page.waitForTimeout(250); await planShot('plan-step-r150-off3-square');
    await page.evaluate(async (ws) => {   // back to mitre so the saved file is compared like for like
      const JS = await import('/assets/apps/bimcraft/dev/wall-joinstyle.js');
      const MW = await import('/assets/apps/bimcraft/dev/model-walls.js');
      const ed = window.bimcraftLive?.editor || window.bimcraftRes?.editor;
      const W = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(ed.W, ed.api, ed.mid);
      for (const r of MW.readJoinRecords(W)) if (r.style && r.style !== 'mitre') ed.modelChange(JS.setJoinStyle(r.key, { style: 'mitre' }), { label: 'Join style' });
      window.bimcraftPlan.refresh(true);
    }, null);
    await settled();
  }
  const before = await measure();
  const saved = await page.evaluate(async () => {
    const ed = window.bimcraftLive?.editor || window.bimcraftRes?.editor;
    if (!ed) return null;
    const bytes = ed.save(); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  });
  ok(!!saved, 'the model saved');
  if (saved) {
    const buf = Buffer.from(saved, 'base64');
    fs.writeFileSync(path.join(SHOTS, 'saved.ifc'), buf);
    const txt = buf.toString('latin1');
    ok((txt.match(/IFCARBITRARYCLOSEDPROFILEDEF/g) || []).length >= before.m.walls.length, 'the saved IFC holds a profile body for every wall', (txt.match(/IFCARBITRARYCLOSEDPROFILEDEF/g) || []).length);
    await page.goto(BASE + URL_APP + '?space=paper', { waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', { name: 'joins.ifc', mimeType: 'application/octet-stream', buffer: buf });
    await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
    await page.waitForSelector('[data-model-layout="plan"]', { timeout: 60000 });
    await page.click('[data-model-layout="plan"]'); await page.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length, null, { timeout: 60000 }); await settled();
    const after = await measure();
    ok(after.m.walls.length === before.m.walls.length, 'reopened: the same number of walls', [after.m.walls.length, before.m.walls.length]);
    const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) s += p[i][0] * p[(i + 1) % p.length][1] - p[i][1] * p[(i + 1) % p.length][0]; return Math.abs(s / 2); };
    const sum = (m) => [...m.o.values()].reduce((v, p) => v + area(p), 0);
    ok(Math.abs(sum(after) - sum(before)) <= 1, 'reopened: the same total plan area of the walls', [sum(after), sum(before)]);
    let worst = 0;
    for (const w of before.m.walls) { const w2 = after.m.walls.find((x) => x.guid === w.guid); const p1 = before.o.get(w.guid), p2 = after.o.get(w.guid); if (!w2 || !p1 || !p2) { worst = Infinity; break; } worst = Math.max(worst, Math.abs(area(p1) - area(p2))); }
    ok(worst <= 0.01, 'reopened: every wall has the same outline area', worst);
    const ov = overlap([...after.o.values()]);
    ok(ov <= 1, 'reopened: bodies still do not overlap', ov);
    await shot('reopened');
  }
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e)); try { await shot('error'); } catch { /* none */ }
}
await browser.close();
try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimjoins'], { stdio: 'ignore' }); } catch { /* none */ }
const secs = ((Date.now() - t0) / 1000).toFixed(0);
if (problems.length) console.log('page problems: ' + problems.slice(0, 5).join(' | '));
console.log(`\n${TARGET}: ${pass} ok, ${fail} failed${TARGET === 'use' ? ', ' + reproduced.length + ' seen on the released build (the report reproduced)' : ''} in ${secs} s; shots in ${SHOTS}`);
process.exit(fail ? 1 : 0);
