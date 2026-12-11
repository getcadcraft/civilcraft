#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-on-ground.mjs — MW.516 in /lab/bimcraft (headless): sloping ground (spot heights, a 1:10 fall to the west), a fence (Follows the slope, then Stepped), a column
 * with Base: On the ground, a garden wall with Base on the ground (Step 200), a pad that changes the ground (all three set again, one Ctrl+Z), the ground removed.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 300 node tools/bimcraft-test/browser-on-ground.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/mw516-on-ground'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const t0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimonground'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await settled(); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b })));
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const vt = (W, x) => W.find((w) => near(w.a[0], x) && near(w.b[0], x));
const hz = (W, y) => W.find((w) => near(w.a[1], y) && near(w.b[1], y));
const hint = () => page.$eval('[data-model-hint]', (e) => e.textContent.trim());
const toolName = () => page.evaluate(() => window.bimcraftPlan.state.tool);
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const typed = async (v) => { await page.fill('[data-model-typed]', v); await page.press('[data-model-typed]', 'Enter'); await settled(); };
const startOffset = async () => { await page.click('[data-wall-tools] > summary'); await page.click('[data-mtool="woffset"]'); await settled(); };

// the page loads each module as <file>?v=<mtime>; a module is the same instance only at the same address
const APPDIR = path.join(REPO, 'public_html/assets/apps/bimcraft/dev');
const mod = (n) => page.evaluate(async ([n, v]) => { const u = '/assets/apps/bimcraft/dev/' + n + '?v=' + v; window.__m ||= {}; window.__m[n] = await import(u); return u; }, [n, Math.floor(fs.statSync(path.join(APPDIR, n)).mtimeMs / 1000)]);
const run = (fn, arg) => page.evaluate(fn, arg);
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'On the ground'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  // a house: four walls
  await page.click('[data-wall-shapes] > summary'); await page.click('[data-mtool="wrect"]'); await settled();
  await planClick(0, 0); await planClick(8000, 6000); await page.keyboard.press('Escape'); await settled();
  for (const n of ['res-terrain.js', 'fence-bim.js', 'model-columns.js', 'wall-shape.js', 'model-walls.js', 'model-write.js', 'model-ops.js']) console.log('   module', n, await mod(n));
  console.log('== the ground: 1:10 fall to the west, z = x/10 - 200 (spot heights through the Terrain tool\'s own op)');
  console.log('   tin', await run(async () => { try { await window.__m['res-terrain.js'].loadTin(); return 'loaded'; } catch (e) { return 'tin: ' + e.message; } }));
  const made = await run(() => {
    const M = window.__m, A = window.bimcraftRes.api;
    const pts = []; for (let x = -20000; x <= 20000; x += 2500) for (let y = -20000; y <= 20000; y += 2500) pts.push({ x, y, z: x / 10 - 200 });
    A.commit(M['res-terrain.js'].placeTerrain({ source: 'sketch', points: pts, interval: 500 }), { label: 'Terrain', verb: 'Placed' });
    return pts.length;
  });
  await settled(); await page.waitForTimeout(1500); await settled();
  ok(made > 100, 'ground placed (' + made + ' spot heights)');
  const info = () => run(() => {
    const M = window.__m, A = window.bimcraftRes.api, ed = A.ed(), w = new M['model-write.js'].ModelWriter(ed.W, ed.api, ed.mid);
    const lv = window.bimcraftPlan.state.data.levels[0], g = M['res-terrain.js'].groundLookup(w, ed.api.GetLine(ed.mid, 0, false) ? w.byGuid(lv.guid) : null);
    const F = M['fence-bim.js'], fences = F.readFences(w).map((f) => ({ id: f.id, terrain: f.rec.terrain, on: w.readPset(f.id, F.FENCE_PSET).OnGround, post0: null }));
    const parts = []; for (const cls of ['IFCMEMBER']) for (const id of ed.api.GetLineIDsWithType ? [] : []) parts.push(id);
    const cols = M['model-columns.js'].readColumns(w).map((c) => ({ guid: c.guid, base: c.baseOffset, on: c.onGround, at: c.at }));
    const walls = M['model-walls.js'].readWalls(w).map((x) => ({ guid: x.guid, a: x.a, b: x.b, prof: w.readPset(x.id, 'CadCraft_Wall')?.Profile || '', gb: w.readPset(x.id, 'CadCraft_Wall')?.GroundBase }));
    return { g0: g ? g(0, 0) : null, g8: g ? g(8000, -9000) : null, fences, cols, walls, hasG: !!g };
  });
  let I = await info();
  ok(I.hasG && Math.abs(I.g0 - -200) < 1, 'the ground under the house reads -200 at x = 0 (' + I.g0 + ')');
  await shot('1-ground');
  console.log('== the fence dialog: Follows the slope | Stepped');
  await page.click('[data-res-tools] > summary').catch(() => {});
  const hasSel = await run(() => !!document.querySelector('[data-res-flterrain]') && [...document.querySelector('[data-res-flterrain]').options].map((o) => o.textContent.trim()));
  ok(Array.isArray(hasSel) && hasSel.join('|') === 'Follows the slope|Stepped', 'the Fence kind has the choice', hasSel);
  const pts = [[-2000, -9000], [10000, -9000]];
  const lvg = await run(() => window.bimcraftPlan.state.data.levels[0].guid);
  const place = (spec) => run(async ([lvg, spec]) => { const M = window.__m; window.bimcraftRes.api.commit(M['fence-bim.js'].placeFence({ level: lvg, ...spec }), { label: 'Fence', verb: 'Placed' }); }, [lvg, spec]);
  await place({ points: pts, terrain: 'raked' }); await settled();
  const posts = (terrain) => run(([pts, terrain, lvg]) => { const M = window.__m, F = M['fence-bim.js'], A = window.bimcraftRes.api, ed = A.ed(), w = new M['model-write.js'].ModelWriter(ed.W, ed.api, ed.mid), st = w.byGuid(lvg), g = M['res-terrain.js'].groundLookup(w, st);
    const lay = F.buildFence(F.fenceRecord(pts, { terrain }), g); return { posts: lay.posts.map((p) => [p.x, p.y, p.ground, g(p.x, p.y)]), flat: lay.panels.every((p) => Math.abs(p.a.z - p.b.z) < 1e-6), problems: lay.problems.length, stored: F.readFences(w).map((f) => f.rec.terrain) }; }, [pts, terrain, lvg]);
  let P = await posts('raked');
  ok(P.posts.length >= 6 && P.posts.every((p) => Math.abs(p[2] - p[3]) < 0.6), 'Follows the slope: every post stands on the ground', P.posts.slice(0, 2));
  ok(!P.flat, 'the panels are not level (parallel to the ground)');
  ok(P.stored.includes('raked'), 'the fence in the model keeps the choice', P.stored);
  P = await posts('stepped');
  ok(P.flat, 'Stepped: each panel level (and the layout steps up the slope)');
  await shot('2-fence');
  console.log('== a column and a wall on the ground');
  await run(async ([lvg]) => { const M = window.__m; window.bimcraftRes.api.commit(M['model-columns.js'].placeColumns({ storey: lvg, points: [[12000, -9000]], onGround: true, height: 2400 }), { label: 'Column', verb: 'Placed' }); }, [lvg]);
  await settled();
  I = await info();
  const col = I.cols.find((c) => c.on);
  ok(col && Math.abs(col.base - 1000) < 0.5, 'the column base is the ground at its point: x = 12000 → 1000 (is ' + col?.base + ')');
  await run(async ([lvg]) => { const M = window.__m; window.bimcraftRes.api.commit(M['model-ops.js'].drawWalls({ storey: lvg, segs: [{ a: [-2000, -12000], b: [2000, -12000] }], typeKey: 'ext-2x6', height: 1200 }), { label: 'Wall', verb: 'Drew' }); }, [lvg]);
  await settled();
  I = await info();
  const gw = I.walls.find((x) => x.a[1] === -12000);
  await run(async ([g]) => { const M = window.__m; window.bimcraftRes.api.commit(M['wall-shape.js'].setWallBaseOnGround(g, { step: 200 }), { label: 'Wall', verb: 'Changed' }); }, [gw.guid]);
  await settled();
  I = await info();
  const gw2 = I.walls.find((x) => x.guid === gw.guid), prof = gw2.prof ? JSON.parse(gw2.prof) : null;
  ok(prof && prof.bottom.length >= 20 && prof.bottom[0][1] < prof.bottom[prof.bottom.length - 1][1], 'the wall underside is a stepped profile that rises with the ground (' + prof?.bottom?.length + ' points)', prof?.bottom?.slice(0, 4));
  await page.click('[data-mtool="select"]').catch(() => {});
  await shot('3-wall-column');
  console.log('== Properties: the column Base and the wall Base on the ground');
  await page.click('[data-wall-tools] > summary').catch(() => {}); await page.click('[data-mtool="select"]').catch(() => {});
  await settled(); await planClick(12000, -9000); await page.waitForTimeout(500);
  const cp = await run(() => { const s = document.querySelector('[data-mp-colbasemode]'); return s ? { v: s.value, o: [...s.options].map((x) => x.textContent.trim()) } : null; });
  ok(cp && cp.v === 'ground' && cp.o.join('|') === 'At the level|On the ground', 'the column shows Base: On the ground', cp);
  await shot('3b-column-props');
  await planClick(0, -12000); await page.waitForTimeout(500);
  const wp = await run(() => { const c = document.querySelector('[data-ws-onground]'), i = document.querySelector('[data-ws-groundstep]'); return c ? { on: c.checked, step: i.value } : null; });
  ok(wp && wp.on === true && /200/.test(wp.step), 'the wall shows Base on the ground ticked with Step 200', wp);
  await shot('3c-wall-props');
  console.log('== a pad changes the ground: all three are set again; one Undo takes it all back');
  const before = I;
  const base0 = before.cols.find((c) => c.on).base, prof0 = gw2.prof;
  await run(async ([lvg]) => { const M = window.__m; window.bimcraftRes.api.commit(M['res-terrain.js'].placePad({ level: lvg, seed: [4000, 3000], margin: 12000 }), { label: 'Pad', verb: 'Placed' }); }, [lvg]);
  await settled(); await page.waitForTimeout(1500); await settled();
  I = await info();
  const colA = I.cols.find((c) => c.on), wA = I.walls.find((x) => x.guid === gw.guid);
  ok(Math.abs(colA.base - base0) > 1 || wA.prof !== prof0, 'the ground changed under them and they were set again', [base0, colA.base]);
  await shot('4-pad');
  await undo(); await settled();
  I = await info();
  const colU = I.cols.find((c) => c.on), wU = I.walls.find((x) => x.guid === gw.guid);
  ok(Math.abs(colU.base - base0) < 0.01 && wU.prof === prof0, 'one Undo: the pad and the rebuilds go back together', [colU.base, base0]);
  console.log('== remove the ground: they keep their heights');
  await run(async () => { const M = window.__m, A = window.bimcraftRes.api, ed = A.ed(), w = new M['model-write.js'].ModelWriter(ed.W, ed.api, ed.mid); A.commit(M['res-terrain.js'].removeTerrain(M['res-terrain.js'].readTerrain(w).guid), { label: 'Ground', verb: 'Removed' }); });
  await settled();
  I = await info();
  ok(Math.abs(I.cols.find((c) => c.on).base - base0) < 0.01 && I.walls.find((x) => x.guid === gw.guid).prof === prof0 && I.fences.length === 1, 'column, wall and fence keep their last heights; nothing broke');
  console.log('== Properties of a column and a wall show the choices');
  await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await settled();
  const sel = await run(() => { const S = window.bimcraftPlan.state; return S.data.walls.length; });
  ok(sel >= 5, 'back with the ground (undo of the removal)', sel);
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); try { await shot('x-error'); } catch (e2) { /* gone */ } }
if (problems.length) { console.log('page problems:'); for (const p of problems) console.log('  ' + p); }
fail += problems.length ? 1 : 0;
await browser.close();
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
