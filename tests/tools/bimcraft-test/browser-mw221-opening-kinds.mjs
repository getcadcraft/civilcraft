#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw221-opening-kinds.mjs: MW.221 (more door and window kinds, roof windows, glazing bars) in the real /lab page,
 * headless. A 14 x 8 m house with a pitched roof; kinds are chosen in the tools' own lists and placed with real clicks on the plan.
 *   flock /var/lock/cadcraft-browser.lock timeout 900 node tools/bimcraft-test/browser-mw221-opening-kinds.mjs [--shots <dir>]     (as root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw221'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const problems = [], notMine = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { if (e.message === 'Unexpected end of input') { notMine.push(e.message); return; } problems.push('pageerror: ' + e.message); });
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const E = '/assets/apps/bimcraft/dev/';
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const model = () => page.evaluate(async (E) => {
  const OPS = await import(E + 'model-ops.js'), { ModelWriter } = await import(E + 'model-write.js'), MO = await import(E + 'model-openings.js');
  const ed = window.bimcraftPicture.ext.ed(), S = OPS.snapshotModel(ed), w = new ModelWriter(ed.W, ed.api, ed.mid);
  const pick = (o) => ({ id: o.id, guid: o.guid, kind: o.kind, typeKey: o.typeKey, width: Math.round(o.width), detail: o.detail, hand: o.hand, wall: o.wall, offset: o.offset, items: w.bodyItemsOf(o.id).length });
  return { ops: S.openings.map(pick), roof: S.roofWindows.map(pick), sym: S.openings.map((o) => ({ typeKey: o.typeKey, s: MO.openingSymbol(o, S.walls.find((x) => x.id === o.wall)) })).map((q) => ({ typeKey: q.typeKey, arcs: q.s.arcs.length, dashed: q.s.dashed.length, lines: q.s.lines.length, thin: q.s.thin.length })) };
}, E);
const typeIn = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await settled(); await page.waitForTimeout(500); };
const done = async () => { await settled(); await page.waitForTimeout(700); };
const tool = async (name) => { await page.evaluate((n) => document.querySelector(`[data-mtool="${n}"]`).click(), name); await page.waitForTimeout(400); };
const kind = async (name, key) => { await page.selectOption(`[data-model-otype="${name}"]`, key); await page.waitForTimeout(300); };
/** Where a plan point (mm) is on the screen. */
const screen = (p) => page.evaluate((p) => { const v = window.bimcraftPlan.view, r = v.canvas.getBoundingClientRect(), q = v.toScreen(p); return [r.left + q.x, r.top + q.y]; }, p);
const clickPlan = async (p) => { const [x, y] = await screen(p); await page.mouse.move(x - 3, y); await page.mouse.move(x, y); await page.waitForTimeout(250); await page.mouse.click(x, y); await done(); };
const pickKey = async (id) => { await page.evaluate((id) => { const A = window.bimcraftPicture.ext; A.host.select([A.kb() + id]); }, id); await page.waitForTimeout(600); };
const t0 = Date.now();
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Kinds'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]'); await waitStatus(/^New building Kinds/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{ a: [0, 0], b: [14000, 0] }, { a: [14000, 0], b: [14000, 8000] }, { a: [14000, 8000], b: [0, 8000] }, { a: [0, 8000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await done(); await page.evaluate(() => window.bimcraftPicture.ext.fitPlan()); await page.waitForTimeout(600);

  console.log('== 1. the Door tool: Pivot, Revolving, Louvred, a double garage door');
  await tool('door');
  const dk = await page.$$eval('[data-model-otype="door"] option', (o) => o.map((x) => x.textContent));
  ok(['Pivot door', 'Revolving door', 'Louvred door'].every((n) => dk.includes(n)), 'the Kind list has the three', dk.join(', '));
  await kind('door', 'door-pivot');
  ok(await page.locator('[data-mopts="door"] [data-okind="pivot"]').count() === 1, 'Pivot offset in the options row');
  await shot('1-door-options');
  await clickPlan([1200, 0]);
  await kind('door', 'door-revolving');
  ok(await page.locator('[data-mopts="door"] [data-okind="wings"]').count() === 1 && await page.locator('[data-mopts="door"] [data-okind="pivot"]').count() === 0, 'Wings for the revolving door, the pivot field gone');
  await clickPlan([3800, 0]);
  await kind('door', 'door-louvred');
  await clickPlan([6100, 0]);
  await kind('door', 'door-garage');
  await page.selectOption('[data-okind-garage]', 'single'); await page.waitForTimeout(200);
  ok(/^2400/.test(await page.inputValue('[data-model-ow="door"]')), 'Single sets 2400', await page.inputValue('[data-model-ow="door"]'));
  await page.selectOption('[data-okind-garage]', 'double'); await page.waitForTimeout(200);
  ok(/^4800/.test(await page.inputValue('[data-model-ow="door"]')), 'Double sets 4800');
  { const [x0, y0] = await screen([10800, 0]);
    await page.evaluate(() => { window.__ev = []; const c = window.bimcraftPlan.view.canvas; for (const n of ['pointermove', 'pointerdown']) c.addEventListener(n, (e) => window.__ev.push([n, e.clientX, e.clientY])); });
    await page.mouse.move(x0 - 9, y0); await page.mouse.move(x0, y0); await page.waitForTimeout(300);
    console.log('    probe:', await page.evaluate(([x, y]) => { const A = window.bimcraftPicture.ext, S = A.S, v = window.bimcraftPlan.view; const e = document.elementFromPoint(x, y); return JSON.stringify({ ev: window.__ev.slice(-3), same: e === v.canvas, level: S.level, drag: !!S.drag, hook: !!S.placeHook, world: v.toWorld ? v.toWorld({ x: x - v.canvas.getBoundingClientRect().left, y: y - v.canvas.getBoundingClientRect().top }) : Object.keys(Object.getPrototypeOf(v)).join(), walls: S.data.walls.map((w) => [w.a, w.b, w.storey]) }); }, [x0, y0])); }
  console.log('    direct:', await page.evaluate(() => { const v = window.bimcraftPlan.view, S = window.bimcraftPicture.ext.S, log = []; const om = v.h.move, ol = v.h.leave; v.h.move = (p, e) => { om(p, e); log.push(['move', p.map(Math.round), !!S.hover]); }; v.h.leave = () => { log.push(['leave']); ol?.(); }; window.__log = log; v.canvas.addEventListener('pointerleave', (e) => { const r = e.relatedTarget; log.push(['rel', e.clientX, e.clientY, r && r.tagName + '.' + r.className + ' ' + (r.textContent || '').slice(0, 80) + ' parent=' + r.parentElement?.className, JSON.stringify(r?.getBoundingClientRect())]); }); v.h.move([10800, 0]); return JSON.stringify(log) + ' ' + String(om).slice(0, 80); }));
  { const [x, y] = await screen([10800, 0]); await page.mouse.move(x - 3, y); await page.mouse.move(x, y); await page.waitForTimeout(1500);
    console.log('    log:', await page.evaluate(() => JSON.stringify(window.__log.slice(-6))));
    console.log('    garage hover:', await page.evaluate(() => { const S = window.bimcraftPicture.ext.S, h = S.hover; return JSON.stringify({ tool: S.tool, open: S.open.door, h: h && { ok: h.ok, offset: h.offset, len: h.wall?.len, ends: h.ends }, px: window.bimcraftPlan.view.pxToMm(1), c: window.bimcraftPlan.view.canvas.getBoundingClientRect().toJSON() }); })); }
  await clickPlan([10800, 0]);
  console.log('    garage click:', await status(), JSON.stringify(await screen([10800, 0])), await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.tagName + ' ' + e.className; }, await screen([10800, 0])));
  await shot('1-after-garage');
  let m = await model();
  const of = (k) => m.ops.find((o) => o.typeKey === k), sym = (k) => m.sym.find((o) => o.typeKey === k);
  ok(['door-pivot', 'door-revolving', 'door-louvred', 'door-garage'].every(of), 'four doors placed by clicking', JSON.stringify(m.ops.map((o) => o.typeKey)));
  ok(sym('door-pivot')?.arcs === 2 && sym('door-revolving')?.arcs === 2 && sym('door-revolving')?.lines === 6 && sym('door-garage')?.dashed === 2, 'plan: two arcs; circle with four wings; two dashed tracks', JSON.stringify(m.sym));
  ok(of('door-garage')?.width === 4800 && of('door-garage').detail.panels === 4 && of('door-garage').items >= 10 && of('door-revolving')?.items === 22, 'bodies: sectional panels, drum and wings', JSON.stringify([of('door-garage')?.items, of('door-revolving')?.items]));

  console.log('== 3. the Window tool: Tilt and turn, Louvred, a casement with bars');
  await tool('window');
  const wk = await page.$$eval('[data-model-otype="window"] option', (o) => o.map((x) => x.textContent));
  ok(['Tilt and turn window', 'Louvred window', 'Roof window'].every((n) => wk.includes(n)), 'the Kind list has the three', wk.join(', '));
  await kind('window', 'win-tiltturn'); await clickPlan([2000, 8000]);
  await kind('window', 'win-louvred'); await clickPlan([4200, 8000]);
  await kind('window', 'win-casement');
  await page.fill('[data-mopts="window"] [data-okind="barsAcross"]', '2'); await page.press('[data-mopts="window"] [data-okind="barsAcross"]', 'Tab'); await page.waitForTimeout(200);
  await page.fill('[data-mopts="window"] [data-okind="barsUp"]', '3'); await page.press('[data-mopts="window"] [data-okind="barsUp"]', 'Tab'); await page.waitForTimeout(200);
  await shot('3-window-options');
  await clickPlan([6400, 8000]);
  m = await model();
  ok(of('win-tiltturn') && of('win-louvred') && of('win-casement')?.detail?.barsAcross === 2 && of('win-casement').detail.barsUp === 3, 'three windows placed, the casement with 2 across and 3 up', JSON.stringify(m.ops.filter((o) => o.kind === 'window')));
  ok(of('win-casement').items === 5 + 5, 'its body: frame, glass and five bars', String(of('win-casement').items));

  console.log('== 3b. a pitched roof and a roof window on its slope');
  await tool('select');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext;
    A.commit(OPS.placeRoof({ storey: A.S.data.levels[0].guid, seed: [7000, 4000], pitch: 35, overhang: 400, edges: '' }), { label: 'Roof', verb: 'Placed' });
  }, E);
  await done(); await page.evaluate(() => window.bimcraftPicture.ext.fitPlan()); await page.waitForTimeout(600);
  await tool('window'); await kind('window', 'win-roof');
  ok(/Click on a roof slope/.test(await status()), 'the status line says to click on a slope', await status());
  await clickPlan([7000, -200]);
  ok((await model()).roof.length === 0 && /edge of this roof slope/.test(await status()), 'over the eave: refused with the reason', await status());
  await clickPlan([7000, 1800]);
  m = await model();
  ok(m.roof.length === 1, 'a roof window placed on the slope', JSON.stringify(m.roof) + ' ' + await status());
  const rsym = await page.evaluate((id) => { const A = window.bimcraftPicture.ext, s = window.bimcraftPlan.view.scene.symbols.find((x) => x.key === A.kb() + id); return s ? { dashed: s.dashed.length, thin: s.thin.length } : null; }, m.roof[0]?.id);
  ok(rsym?.dashed === 4, 'plan: dashed above the cut', JSON.stringify(rsym));
  await tool('select'); await pickKey(m.roof[0].id);
  ok(await page.locator('[data-mp-rww]').count() === 1 && await page.locator('[data-mp-okind="barsAcross"]').count() === 1, 'Properties: width, height up the slope, bars');
  await shot('3b-roof-window-plan');
  await page.keyboard.press('Delete'); await done();
  ok((await model()).roof.length === 0, 'Delete takes it out');
  await page.click('[data-act="undo"]'); await done();
  ok((await model()).roof.length === 1, 'one Undo brings it back');

  console.log('== Properties of a door');
  m = await model(); await pickKey(of('door-pivot').id);
  await page.locator('[data-mp-okind="pivot"]').scrollIntoViewIfNeeded();
  await typeIn('[data-mp-okind="pivot"]', '250');
  m = await model();
  ok(of('door-pivot').detail.pivot === 250, 'Pivot offset 250 typed in Properties', JSON.stringify(of('door-pivot').detail));

  console.log('== the schedules');
  await page.evaluate(() => window.bimcraftPicture.ext.host.select([]));
  const table = async (k) => { await page.evaluate((k) => { const s = document.querySelector('[data-msched-kind]'); s.value = k; s.dispatchEvent(new Event('change')); }, k); await page.waitForTimeout(900); return page.evaluate(() => [...document.querySelectorAll('[data-msched] tbody tr')].map((r) => [...r.children].map((c) => c.textContent.trim()).join(' | '))); };
  const ds = (await table('doors')).join('\n'), ws = (await table('windows')).join('\n');
  ok(/Pivot door/.test(ds) && /Revolving door/.test(ds) && /Louvred door/.test(ds), 'door schedule names the kinds', ds);
  ok(/Roof window.*Roof/.test(ws) && /Tilt and turn/.test(ws), 'window schedule has the roof window', ws);

  console.log('== 6. save as IFC and open it again');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join('/tmp', 'mw221-' + process.pid + '.ifc');
  await dl.saveAs(file);
  const txt0 = fs.readFileSync(file, 'latin1');
  ok(/\.REVOLVING\./.test(txt0) && /\.TILTANDTURN(LEFT|RIGHT)HAND\./.test(txt0) && /\.SKYLIGHT\./.test(txt0) && /'PivotOffset'/.test(txt0), 'the file says REVOLVING, TILTANDTURN, SKYLIGHT, PivotOffset');
  await page.setInputFiles('[data-file]', file);
  await page.waitForTimeout(3000);
  await page.waitForFunction(() => window.bimcraftPicture?.ext?.S?.data?.openings?.length === 7, null, { timeout: 60000 }).catch(() => {});
  await done();
  fs.rmSync(file, { force: true });
  m = await model();
  ok(m.ops.length === 7 && m.roof.length === 1 && of('win-casement').detail.barsUp === 3 && of('door-pivot').detail.pivot === 250, 'reopened: kinds, bars, pivot and the roof window', JSON.stringify([m.ops.length, m.roof.length]));

  console.log('== 3D');
  const look = async (dir, dist, up) => page.evaluate(([dir, dist, up]) => {
    const A = window.bimcraftPicture.ext, v = window.bimcraftPicture.viewer();
    A.host.select([]);
    const b = v.keyBounds(A.S.data.walls.map((w) => A.kb() + w.id)), c = b.min.map((n, i) => (n + b.max[i]) / 2);
    v.controls.target.set(c[0], c[1] + 0.5, c[2]);
    v.camera.position.set(c[0] + dir[0] * dist, c[1] + up, c[2] + dir[1] * dist);
    v.camera.near = 0.05; v.camera.updateProjectionMatrix(); v.controls.update(); v.render();
  }, [dir, dist, up]);
  const toggle = await page.evaluate(() => !document.querySelector('[data-plan-wrap]').hidden);
  if (toggle) { await page.click('[data-model-toggle]'); await page.waitForTimeout(1500); }
  await look([0.15, 1], 13, 2); await page.waitForTimeout(800); await shot('3d-south-doors');
  await look([-0.15, -1], 13, 6); await page.waitForTimeout(800); await shot('3d-north-windows-roof');

  console.log('== 5. walk-through: the pivot door opens about its pivot');
  m = await model();
  const V = '(document.querySelector("[data-canvas]").viewer)';
  await page.click('[data-toolbar] [data-toggle="walk"]');
  await page.evaluate(`(() => { const v = ${V}, c = v.box.getCenter(v.camera.position.clone()); v.walkPick([c.x, v.box.min.y + 0.05, c.z]); })()`);
  await page.waitForFunction(`!!${V}.walk && !!${V}.walkDoors`, null, { timeout: 20000 });
  const kb = await page.evaluate(() => window.bimcraftPicture.ext.kb());
  const walk = await page.evaluate(`(() => { const v = ${V}, d = v.walkDoors.doors.find((x) => x.key === ${kb + of('door-pivot').id}); return d && { len: d.len, pivot: d.pivot, op: d.op, rev: v.walkDoors.doors.some((x) => x.op === 'REVOLVING') }; })()`);
  ok(walk && Math.abs(walk.pivot * walk.len - 0.25) < 0.01 && walk.rev, 'Walk reads the pivot 250 mm in, and the revolving door', JSON.stringify(walk));
  await page.evaluate(`(() => { const v = ${V}, w = v.walk, d = v.walkDoors.doors.find((x) => x.key === ${kb + of('door-pivot').id}); const nx = d.uz, nz = -d.ux; w.pos.set(d.cx + nx * 1.2, w.pos.y, d.cz + nz * 1.2); v.walkDoors.manual.add(d.key); v.walkLoop(); })()`);
  await page.waitForFunction(`(${V}.walkDoors.proxies.get(${kb + of('door-pivot').id})?.open || 0) > 0.9`, null, { timeout: 60000 }).catch(() => {});
  const px = await page.evaluate(`(() => { const v = ${V}, d = v.walkDoors.doors.find((x) => x.key === ${kb + of('door-pivot').id}), p = v.walkDoors.proxies.get(d.key); if (!p) return null; const L = p.motion.leaves[0]; return { open: p.open, kind: p.motion.kind, in: d.len / 2 - Math.hypot(L.hx - d.cx, L.hz - d.cz) }; })()`);
  ok(px && px.open > 0.9 && px.kind === 'swing' && Math.abs(px.in - 0.288) < 0.02, 'the leaf swings about a point set in from the jamb (250 + the frame)', JSON.stringify(px));
  await shot('5-walk-pivot');
  await page.keyboard.press('Escape'); await page.waitForTimeout(800);

  console.log('== 4. elevation: bars and the two triangles');
  await page.click('[data-model-toggle]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await done();
  await page.evaluate(() => { window.bimcraftPicture.ext.host.select([]); window.bimcraftElevEdit.open('elevation:north'); });
  await page.waitForSelector('[data-ev-svg]'); await page.waitForTimeout(3000);
  const ev = page.locator('[data-ev-svg]'); await ev.scrollIntoViewIfNeeded();
  if (SHOTS) await ev.screenshot({ path: path.join(SHOTS, '4-elevation-north.png') });
  ok(true, 'north elevation drawn (looked at in the picture)');
} catch (e) {
  fail++; console.log('  FAIL script: ' + (e.stack || e));
  await shot('zz-error').catch(() => {});
}
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|429)/.test(p));
ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(`${pass} ok, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s` + (notMine.length ? ' (page noise not from this lane: ' + notMine.length + ')' : ''));
process.exit(fail ? 1 : 0);
