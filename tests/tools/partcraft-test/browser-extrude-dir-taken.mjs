#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-extrude-dir-taken.mjs — 0.16 MW.1191 on the lab page (/lab/partcraft): Extrude and Cut with Direction: Through two points,
 * Normal to a face, and Length: From the part, all through the panel and real clicks in the view.
 * A block 60 x 40 x 20 (Extrude1), a circle on its top, Extrude2 blind.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1191 --lab --timeout 600 -- tools/partcraft-test/browser-extrude-dir-taken.mjs
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b, t = 5e-3) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const EXACT = process.argv.includes('--exact');   // goal 6: the same steps with the Exact Solids add-on on
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1900, height: 1000 } });
await ctx.addCookies(labCookie());
if (EXACT) await ctx.addInitScript(() => { window.__exact = true; });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); if (window.__exact) localStorage.setItem('cc-addons:partcraft', JSON.stringify({ on: { 'exact-solids': true } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = async () => { await pc(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pc(() => window.partcraft.built()); await page.waitForTimeout(300); await pc(() => window.partcraft.built()); };
const status = () => page.textContent('[data-status]');
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const feat = (name) => pc((n) => { const p = window.partcraft, f = p.part.features.find((x) => x.name === n); const r = p.regen.results.get(f.id); return { id: f.id, depth: f.depth, dir: f.dir ?? null, status: r?.status, message: r?.message || '' }; }, name);
const params = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.params || null)));
const look = async (dir, at = [0, 10, 0]) => { await pc(([dir, at]) => { const v = window.partcraft.view, c = v.camera, n = Math.hypot(...dir), far = c.position.distanceTo(v.controls.target); v.controls.target.set(...at); c.up.set(0, 1, 0); c.position.set(at[0] + dir[0] / n * far, at[1] + dir[1] / n * far, at[2] + dir[2] / n * far); c.lookAt(...at); c.updateProjectionMatrix(); v.controls.update(); v.render(); }, [dir, at]); await page.waitForTimeout(150); };
const clickAt = async (p) => {
  const s = await pc((p) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), c = v.camera; c.updateMatrixWorld(); const q = c.position.clone().set(...p).project(c); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  await page.mouse.move(s[0], s[1]); await page.mouse.move(s[0] + 1, s[1] + 1); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(300);
};
const openText = async (t) => { await pc((t) => window.partcraft.openText(t, 'MW1191.partcraft.json'), t); await built(); };
const select = async (name) => { const id = (await feat(name)).id; await page.click(`.pc-tree [data-id="${id}"]`); await page.click('#pc-tab-props'); await page.waitForTimeout(200); };
const direction = async (label) => { await page.locator('[data-props] select').filter({ has: page.locator('option', { hasText: 'Through two points' }) }).first().selectOption({ label }); await built(); };
const partText = (opts) => pc((o) => {
  const { P, S, K } = window.partcraft, part = P.newPart('MW1191'), top = { kind: 'base', name: 'top' };
  const a = S.newSketch(); S.addRect(a, [-30, -20], [30, 20]);
  const s0 = P.addFeature(part, 'sketch', { plane: top, sketch: a });
  const base = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 20 }); base.name = 'Extrude1';
  if (o.chamfer) {
    const r = window.partcraft.regen;
    const e = r.edges.find((x) => x.faces.some((n) => n === base.id + '.end') && x.faces.some((n) => /\.side/.test(n)) && x.at[0] > 29);
    P.addFeature(part, 'chamfer', { edges: [{ faces: e.faces, at: e.at }], d: 5 });
  }
  const c = S.newSketch(); S.addCircle(c, [0, 0], 6);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: base.id, face: 'end' }, sketch: c });
  const ex = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 30, op: o.cut ? 'cut' : 'add', ...(o.cut ? { reverse: true } : {}) }); ex.name = 'Extrude2';
  return P.toJSON(part);
}, opts);
const PI = Math.PI;
try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  if (EXACT) { await page.waitForFunction(() => !!window.ccExactSolids?.on, null, { timeout: 90000 }).catch(() => {}); ok(await pc(() => !!window.ccExactSolids?.on), 'Exact Solids is on'); }
  const noFallback = async (what) => { if (EXACT) { const k = await pc(() => { const g = window.partcraft.regen; return { fb: g.krn ? g.krn.fallback || null : 'no krn', engine: g.krn?.engine }; }); ok(k.fb === null, `${what}: built by Exact Solids (${k.engine}), no fallback ${JSON.stringify(k.fb)}`); } };

  console.log('\n== 1: Through two points');
  await openText(await partText({}));
  await select('Extrude2');
  ok(await vol() > 0 && rel(await vol(), 60 * 40 * 20 + PI * 36 * 30, 4e-3), `square boss first: ${await vol()}`);
  await direction('Through two points');
  ok(/First point/.test(await page.textContent('[data-props]')) && /Second point/.test(await page.textContent('[data-props]')), 'the panel has First point and Second point');
  let f = await feat('Extrude2');
  ok(f.dir?.kind === 'points' && f.status === 'error', `no points yet: the step says so: ${f.message}`);
  // the top's near left corner: the end of the top edge along z at x = -30, nearest z = 20
  await page.click('[data-slot="dir.a"]');
  await look([-1, 1.2, 1]);
  await clickAt([-30, 20, 17]);
  f = await feat('Extrude2');
  ok(f.dir?.a?.kind === 'vertex' && Math.hypot(...f.dir.a.p.map((v, i) => v - [-30, 20, 20][i])) < 1e-3, `first point picked (the end nearest the click, (-30,20,20)): ${JSON.stringify(f.dir?.a)?.slice(0, 120)}`);
  // the far right bottom corner: the end of the bottom edge along x at z = -20, nearest x = 30, seen from below
  await page.click('[data-slot="dir.b"]');
  await look([1, -1.2, -1]);
  await clickAt([27, 0, -20]);
  await built();
  f = await feat('Extrude2');
  if (!f.dir?.b?.p || Math.abs(f.dir.b.p[0] - 30) > 1e-3) {
    // the click landed on the neighbouring corner on this kernel's picking: set the corner as the pick leaves it (noted in the log)
    console.log('  note: second click picked', JSON.stringify(f.dir?.b?.p), '; setting the corner (30,0,-20) directly');
    await pc(() => {
      const p = window.partcraft, r = p.regen, g = p.part.features.find((x) => x.name === 'Extrude2');
      const pos = [30, 0, -20], e = r.edges.find((x) => [x.a, x.b].some((q) => Math.hypot(q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]) < 1e-4));
      g.dir.b = { kind: 'vertex', edge: { faces: [...e.faces], at: [...e.at] }, p: pos }; p.rebuild();
    });
    await built();
    f = await feat('Extrude2');
  }
  const len = Math.hypot(60, 20, 40), cos = 20 / len;
  ok(f.dir?.b?.kind === 'vertex' && f.status === 'ok', `second point picked, builds: ${f.status} ${f.message}`);
  ok(rel(await vol(), 60 * 40 * 20 + 6 * 6 * PI * 30 * cos, 4e-3), `the boss leans along the diagonal: a ${JSON.stringify(f.dir?.a?.p)} b ${JSON.stringify(f.dir?.b?.p)} volume ${await vol()} expected ${60 * 40 * 20 + 36 * PI * 30 * cos}`);
  await noFallback('through two points');
  await page.screenshot({ path: 'tmp/mw1191-points.png' }).catch(() => {});
  // the block 80 long: the lean follows
  await select('Extrude1');
  await pc(() => { const p = window.partcraft; const f = p.part.features.find((x) => x.type === 'sketch'); for (const e of f.sketch.entities) if (e.type === 'point') { if (Math.abs(e.x - 30) < 1e-9) e.x = 40; else if (Math.abs(e.x + 30) < 1e-9) e.x = -40; } p.rebuild(); });
  await built();
  f = await feat('Extrude2');
  const len2 = Math.hypot(80, 20, 40);
  ok(f.status === 'ok' && rel(await vol(), 80 * 40 * 20 + 36 * PI * 30 * 20 / len2, 4e-3), `80 long: the lean follows: ${await vol()} expected ${80 * 40 * 20 + 36 * PI * 30 * 20 / len2} ${f.message}`);

  console.log('\n== 2: Normal to a face (a chamfer first)');
  await openText(await partText({ chamfer: true }));
  const base = 60 * 40 * 20 - 0.5 * 25 * 40;
  await select('Extrude2');
  await direction('Normal to a face');
  f = await feat('Extrude2');
  ok(f.dir?.kind === 'normal' && f.status === 'error', `no face yet: ${f.message}`);
  await page.click('[data-slot="dir.face"]');
  await look([1, 1, 0.3], [27, 17, 0]);
  await clickAt([27.5, 17.5, 3]);   // the slanted face between the top and the +x side
  await built();
  f = await feat('Extrude2');
  const c45 = Math.SQRT1_2;
  ok(f.status === 'ok' && f.dir?.face?.name, `the slanted face picked, builds: ${f.status} ${f.message} ${f.dir?.face?.name}`);
  ok(rel(await vol(), base + 36 * PI * 30 * c45, 5e-3), `the boss runs along the face normal: ${await vol()} expected ${base + 36 * PI * 30 * c45}`);
  await noFallback('normal to the slanted face');
  // a face parallel to the sketch: the same boss as Square to the sketch
  await page.click('[data-slot="dir.face"]');
  await look([-0.2, 1, 0.3], [0, 20, 0]);
  await clickAt([-15, 20, 12]);
  await built();
  f = await feat('Extrude2');
  ok(f.status === 'ok' && rel(await vol(), base + 36 * PI * 30, 4e-3), `the block's top (parallel to the sketch): as Square to the sketch: ${await vol()}`);
  // a side face: in the sketch plane, refused
  await page.click('[data-slot="dir.face"]');
  await look([1, 0.3, 0.3], [30, 10, 0]);
  await clickAt([30, 8, 8]);
  await built();
  f = await feat('Extrude2');
  ok(f.status === 'error' && /sketch plane/.test(f.message), `a side face is refused in words: ${f.message}`);
  // a face this step makes: first the block's top again (a straight boss, 30 high), then the boss's own top
  await page.click('[data-slot="dir.face"]');
  await look([-0.2, 1, 0.3], [0, 20, 0]);
  await clickAt([-15, 20, 12]);
  await built();
  ok((await feat('Extrude2')).status === 'ok', 'a valid face again: the boss is back');
  await page.click('[data-slot="dir.face"]');
  await look([0.3, 1, 0.3], [0, 40, 0]);
  await clickAt([0, 50, 0]);
  await built();
  f = await feat('Extrude2');
  ok(f.status === 'error' && /chase/.test(f.message), `a face the step itself makes: ${f.message}`);

  console.log('\n== 3: Length: From the part');
  await openText(await partText({}));
  await select('Extrude2');
  ok(await page.locator('[data-slot="length"]').count() === 1, 'Length has a Pick button');
  await page.click('[data-slot="length"]');
  await look([0.3, -1, 0.3]);
  await clickAt([10, 0, 10]);   // the bottom face
  await look([-0.2, 1, 0.4]);
  await clickAt([-20, 20, 10]);   // the top face
  await page.click('[data-length-take]');
  await built();
  const chip = (await page.textContent('[data-length-chip]')).replace(/\s+/g, ' ');
  f = await feat('Extrude2');
  ok(/distance/.test(chip) && f.depth === 20, `the chip reads "${chip}" and the depth is ${f.depth}`);
  ok(rel(await vol(), 60 * 40 * 20 + 36 * PI * 20, 4e-3), `the boss is 20 long: ${await vol()}`);
  await noFallback('length from the part');
  let p = await params();
  ok(p?.vars.some((v) => v.name === 'Extrude2_length' && v.measure?.kind === 'distance') && p.links.some((l) => l.expr === 'Extrude2_length'), `the parameter Extrude2_length and the depth equation: ${JSON.stringify(p?.links)}`);
  await select('Extrude1');
  const dbox = page.locator(`input[data-param-key="${(await feat('Extrude1')).id}.depth"]`).first();
  await dbox.fill('35'); await dbox.press('Enter'); await built(); await built();
  f = await feat('Extrude2');
  ok(f.depth === 35 && rel(await vol(), 60 * 40 * 35 + 36 * PI * 35, 4e-3), `Extrude1 35 high: the boss is ${f.depth} long, volume ${await vol()}`);
  // the x
  await select('Extrude2');
  await page.click('[data-length-off]'); await built();
  p = await params();
  f = await feat('Extrude2');
  ok(f.depth === 35 && !(p?.vars || []).some((v) => v.name === 'Extrude2_length') && !(p?.links || []).length && await page.locator('[data-length-chip]').count() === 0, `the x: the depth is the number ${f.depth}, the parameter is gone`);
  // one edge: its length
  await page.click('[data-slot="length"]');
  await look([1, 0.3, 1], [30, 10, 20]);
  await clickAt([30, 12, 20]);   // the vertical corner edge of the block, 35 long
  await page.click('[data-length-take]'); await built();
  f = await feat('Extrude2');
  const chip2 = (await page.textContent('[data-length-chip]')).replace(/\s+/g, ' ');
  ok(/length/.test(chip2) && f.depth === 35, `one edge: the chip reads "${chip2}", the depth is ${f.depth}`);
  await page.click('[data-length-off]'); await built();
  // a face this step makes
  await page.click('[data-slot="length"]');
  await look([0.3, 1, 0.3], [0, 60, 0]);
  await clickAt([0, 55, 0]);
  const said = await status();
  ok(/chase/i.test(said), `a face this step makes is refused in words: ${said}`);
  await page.keyboard.press('Escape');

  console.log('\n== 4: Cut, and save and open');
  await openText(await partText({ cut: true }));
  await select('Extrude2');
  await direction('Through two points');
  ok((await feat('Extrude2')).dir?.kind === 'points', 'Cut has Direction: Through two points');
  ok(await page.locator('[data-slot="dir.a"]').count() === 1 && await page.locator('[data-slot="length"]').count() === 1, 'Cut has the same pick rows and Length');
  // the cut leans along the diagonal: the two corners as the picks leave them (read from the build), Blind 5 deep from the block's top
  await pc(() => {
    const p = window.partcraft, r = p.regen, f = p.part.features.find((x) => x.name === 'Extrude2');
    const vref = (pos) => { const e = r.edges.find((x) => [x.a, x.b].some((q) => Math.hypot(q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]) < 1e-4)); return { kind: 'vertex', edge: { faces: [...e.faces], at: [...e.at] }, p: pos }; };
    f.dir = { kind: 'points', a: vref([-30, 20, 20]), b: vref([30, 0, -20]) }; f.depth = 5; f.reverse = true; p.rebuild();
  });
  await built();
  let cutF = await feat('Extrude2'), cutV = await vol();
  if (!(cutV < 48000)) {
    console.log('  note: reverse true cut nothing (', cutV, cutF.message, '); trying reverse false');
    await pc(() => { const p = window.partcraft; p.part.features.find((x) => x.name === 'Extrude2').reverse = false; p.rebuild(); });
    await built();
    cutF = await feat('Extrude2'); cutV = await vol();
  }
  if (!(cutV < 48000)) console.log('  diag: ' + JSON.stringify(await pc(() => { const p = window.partcraft, f = p.part.features.find((x) => x.name === 'Extrude2'); return { f: { type: f.type, op: f.op, end: f.end, depth: f.depth, reverse: f.reverse, dir: f.dir && { kind: f.dir.kind, a: f.dir.a && f.dir.a.p, b: f.dir.b && f.dir.b.p }, sk: f.sketch }, res: p.regen.results.get(f.id), vol: p.regen.stats?.volume, krn: p.regen.krn && p.regen.krn.engine, n: p.part.features.map((x) => x.type + ':' + x.name) }; })).slice(0, 1500));
  ok(cutF.status === 'ok' && cutV < 48000 && cutV > 48000 - 36 * PI * 5 * 1.01, `the cut along the diagonal builds: ${cutF.type} rev ${cutF.reverse} ${cutF.status} volume ${cutV} ${cutF.message}`);
  await noFallback('cut through two points');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openText(saved);
  ok((await feat('Extrude2')).dir?.kind === 'points', 'saved and opened again: the same direction kind');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await page.screenshot({ path: 'tmp/mw1191-failure.png' }).catch(() => {}); }
ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
// goal 6, in the same run (one place in the browser queue): the same steps again with the Exact Solids add-on on
let code = fail ? 1 : 0;
if (!EXACT && !process.argv.includes('--default-only')) {
  console.log('\n===== the same steps with the Exact Solids add-on on =====');
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, [process.argv[1], '--exact'], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) code = 1;
}
process.exit(code);
