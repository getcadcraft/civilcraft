#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-floor-grips.mjs — 0.12.1 DOME.13 (lane floorgrips) in the lab, headless, real pointer drags: corner and edge grips on a floor by
 * outline (floor-grips-ui.js). Part 1: a floor drawn with "Top above the level" 2 ft; select it; drag a corner; drag an edge; add a corner
 * (Ctrl on an edge grip) and pull it out; remove a corner (select it, Delete); a fold that is refused; Esc during a drag; undo each; save
 * and reopen. Part 2 (`--dome`): the Dome generator add-on on the sample house, a dome with one upper floor and a raised area written as
 * BimCraft objects; drag the raised area's edge; Place again: the edited object is kept.
 *   node tools/bimcraft-test/browser-floor-grips.mjs [--shots <dir>] [--no-dome]      run as root (test admin session, never the shared login)
 *   flock /var/lock/cadcraft-browser.lock node tools/bimcraft-test/browser-floor-grips.mjs --shots /tmp/x
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
const DOME = !process.argv.includes('--no-dome');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimfloorgrips'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const IGNORED = /\/api\/(library\/connect|v1\/hardware)/;
async function openPage() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORED.test(m.location().url || '') && !/status of (429|404)/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  return { ctx, page };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const shoelace = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);

try {
  const { page } = await openPage();
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
  const statusText = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  const floors = () => page.evaluate(() => window.bimcraftFloors.state.floors.map((f) => ({ guid: f.guid, id: f.id, points: f.points.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]), area: f.area, thickness: f.thickness, offset: f.offset, kind: f.kind, use: f.use, storey: f.storey })));
  const undo = async () => { await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(900); };
  /** Press on a point of the plan, move through `via`, release at `to`; mods are held for the press only. */
  async function drag(from, to, { mods = [], hold = false, moves = null } = {}) {
    const [ax, ay] = await at(...from), [bx, by] = await at(...to);
    await page.mouse.move(ax, ay);
    for (const m of mods) await page.keyboard.down(m);
    await page.mouse.down();
    for (const m of mods) await page.keyboard.up(m);
    await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 5 });
    await page.mouse.move(bx, by, { steps: 6 });
    if (!hold) { await page.mouse.up(); await settled(); }
  }
  const gripHud = () => page.evaluate(() => window.bimcraftPlan.view.overlay?.hud?.text || '');

  console.log('== part 1: a floor by outline, 2 ft above the level');
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Grips'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.click('[data-res-tools] summary').catch(() => {});
  await page.click('[data-mtool="drawfloor"]');
  await page.fill('[data-fl-top]', '609.6 mm'); await page.press('[data-fl-top]', 'Enter');
  for (const q of [[0, 0], [6000, 0], [6000, 4000], [0, 4000]]) await planClick(q[0], q[1]);
  await planClick(0, 0); await settled();
  let F0 = (await floors())[0];
  ok(F0 && F0.points.length === 4 && Math.abs(F0.area - 24e6) < 1 && Math.abs(F0.offset - 609.6) < 0.01, 'a 6 x 4 m floor with Top above the level 609.6 mm (2 ft)', F0);
  await page.click('[data-mtool="select"]');
  await planClick(3000, 2000); await settled();
  const grips0 = await page.evaluate(() => window.bimcraftFloorGrips.gripsOf().map((g) => g.kind));
  ok(grips0.filter((k) => k === 'corner').length === 4 && grips0.filter((k) => k === 'edge').length === 4, 'selected: a grip at each of the four corners and each of the four edge middles', grips0);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'floorgrips-1-selected.png') });
  const hist = [F0.points];
  const state = async () => (await floors())[0];

  // corner: (6000,4000) up to (6000,5000): straight up from the previous corner
  await drag([6000, 4000], [6000, 5000], { hold: true });
  const hud1 = await gripHud();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'floorgrips-2-corner-drag.png') });
  await page.mouse.up(); await settled();
  let F1 = await state();
  const c2 = F1.points.find((p) => Math.abs(p[0] - 6000) < 60 && p[1] > 4500);
  ok(/m²|ft²|sq/.test(hud1) && /\n/.test(hud1) === true, 'while dragging a corner the HUD shows both edge lengths and the area', hud1);
  ok(F1.points.length === 4 && c2 && Math.abs(c2[0] - 6000) < 60 && Math.abs(c2[1] - 5000) < 60 && Math.abs(F1.area - shoelace(F1.points)) < 1 && Math.abs(F1.offset - 609.6) < 0.01 && Math.abs(F1.thickness - F0.thickness) < 0.01, 'a corner dragged to (6000, 5000): the two edges follow, area by the shoelace formula, thickness and top unchanged', F1);
  hist.push(F1.points);

  // edge: the right edge out by 1.5 m
  const rightMid = [(F1.points[1][0] + F1.points[2][0]) / 2, (F1.points[1][1] + F1.points[2][1]) / 2];
  await drag(rightMid, [rightMid[0] + 1500, rightMid[1]]);
  let F2 = await state();
  const maxX = Math.max(...F2.points.map((p) => p[0]));
  ok(F2.points.length === 4 && Math.abs(maxX - 7500) < 60 && Math.abs(F2.area - shoelace(F2.points)) < 1, 'the right edge dragged out 1.5 m: the floor is wider (right side at ' + Math.round(maxX) + ')', F2);
  hist.push(F2.points);

  // add a corner: Ctrl on the bottom edge's middle grip, pull it down
  const bm = [(F2.points[0][0] + F2.points[1][0]) / 2, (F2.points[0][1] + F2.points[1][1]) / 2];
  await drag(bm, [bm[0], bm[1] - 1000], { mods: ['Control'] });
  let F3 = await state();
  const nc = F3.points.find((p) => p[1] < -900);
  ok(F3.points.length === 5 && nc && Math.abs(nc[1] + 1000) < 120 && Math.abs(F3.area - shoelace(F3.points)) < 1, 'Ctrl on an edge grip adds a corner there and pulls it out: five corners (new one at ' + (nc ? nc.map(Math.round) : '?') + ')', F3);
  hist.push(F3.points);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'floorgrips-3-added.png') });

  // remove it: click the corner's grip (it fills in), press Delete
  await planClick(nc[0], nc[1]); await page.waitForTimeout(200);
  const sel = await page.evaluate(() => window.bimcraftFloorGrips.state.sel);
  ok(sel !== null && (await floors()).length === 1, 'a click on a corner selects that corner (the floor stays picked)', sel);
  await page.keyboard.press('Delete'); await settled();
  let F4 = await state();
  ok(F4.points.length === 4 && !F4.points.some((p) => p[1] < -900), 'Delete removes the selected corner: four again', F4);
  hist.push(F4.points);

  // a fold is refused: the status line says why, the outline snaps back, no undo step
  const nHist = await page.evaluate(() => window.bimcraftLive.editor.changes.length);
  const tl = F4.points.find((p) => p[0] < 100 && p[1] > 3500) || F4.points[3];
  await drag(tl, [8500, 2000]);
  const F5 = await state();
  ok(JSON.stringify(F5.points) === JSON.stringify(F4.points) && /does not make a floor/.test(await statusText()) && (await page.evaluate(() => window.bimcraftLive.editor.changes.length)) === nHist, 'a drag that would fold the outline over itself is refused with the plain message; the outline is as it was and nothing was added to the undo list', await statusText());

  // Esc during a drag
  await drag(F4.points[1], [F4.points[1][0] + 800, F4.points[1][1] - 300], { hold: true });
  await page.keyboard.press('Escape'); await page.mouse.up(); await settled();
  const F6 = await state();
  ok(JSON.stringify(F6.points) === JSON.stringify(F4.points), 'Esc during a drag drops it: nothing changed');

  // typed length for the corner being stretched
  const c1 = F4.points[1];
  await drag(c1, [c1[0] + 1000, c1[1]], { hold: true });
  await page.keyboard.type('7000'); await page.keyboard.press('Enter'); await page.mouse.up(); await settled(); await page.waitForTimeout(600);
  const F7 = await state();
  ok(F7.points.length === 4 && Math.abs(dist(F7.points[0], F7.points[1]) - 7000) < 1, 'a length typed while the corner is held (7000) sets the edge from the previous corner', F7.points);
  hist.push(F7.points);

  // undo each
  let okUndo = true;
  for (let i = hist.length - 2; i >= 0; i--) { await undo(); const cur = (await state()).points; if (JSON.stringify(cur) !== JSON.stringify(hist[i])) { okUndo = false; console.log('    undo mismatch at', i, JSON.stringify(cur), JSON.stringify(hist[i])); } }
  ok(okUndo, 'undo takes each drag back, one step each, to the drawn rectangle');
  for (let i = 1; i < hist.length; i++) await page.click('[data-act="redo"]').then(() => settled()).catch(() => {});

  // save and reopen
  const b64 = await page.evaluate(() => { const b = window.bimcraftLive.editor.save(); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); });
  const beforeSave = await state();
  await page.evaluate(([b64]) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return window.bimcraftLive.open(u, 'grips.ifc'); }, [b64]);
  await page.waitForFunction(() => /grips/i.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const reopened = await page.evaluate(() => (window.bimcraftFloors?.state.floors || []).map((f) => f.points.length + ':' + Math.round(f.area) + ':' + f.offset)).catch(() => []);
  ok(reopened.length === 1 && reopened[0] === beforeSave.points.length + ':' + Math.round(beforeSave.area) + ':' + beforeSave.offset, 'saved and reopened: the same reshaped floor (corners, area, top)', [reopened, beforeSave.points.length, Math.round(beforeSave.area)]);
  await page.screenshot({ path: path.join(SHOTS || '/tmp', 'floorgrips-4-reopened.png') }).catch(() => {});
  await page.context().close();

  if (DOME) {
    console.log('== part 2: the Dome generator: a raised area written as a BimCraft object, dragged, Place again keeps it');
    const IDS = ['dome', 'dome-spec-us', 'dome-spec-eu'], IN = 304.8;
    const { page: pg } = await openPage();
    await pg.evaluate(() => { try { for (const k of Object.keys(localStorage)) if (/^cc-addon/.test(k)) localStorage.removeItem(k); } catch (e) { /* none */ } });
    await pg.reload({ waitUntil: 'networkidle' });
    await pg.setInputFiles('[data-file]', { name: 'bimcraft-house.ifc', mimeType: 'application/x-step', buffer: fs.readFileSync(path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc')) });
    await pg.waitForFunction(() => /^Opened bimcraft-house/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 });
    await pg.waitForFunction((ids) => !!window.ccAddons && ids.every((id) => window.ccAddons.list().some((x) => x.id === id)), IDS, { timeout: 30000 });
    for (const id of IDS) await pg.evaluate((id) => window.ccAddons.loader.setEnabled(id, true), id);
    await pg.waitForFunction((ids) => ids.every((id) => window.ccAddons.list().find((x) => x.id === id)?.state === 'active'), IDS, { timeout: 30000 }).catch(() => {});
    await pg.waitForFunction(() => !!window.ccDome, null, { timeout: 20000 });
    await pg.evaluate(() => { const t = document.querySelector('[data-rtab="addon-dome-dome"]'); if (t) t.click(); });
    await pg.waitForFunction(() => !!window.ccDome.panel && !!document.querySelector('[data-dome-panel] svg.dome-pic'), null, { timeout: 20000 });
    const CUSTOMER = { name: 'Customer dome', units: 'imperial', plan: 'round', shape: 'sphere', diameter: 40 * IN, height: 20 * IN, stem: 2 * IN, foam: 75, membrane: 1, shell: 100, thicken: 50, headroom: 2000, joined: [], tallSphere: false,
      openings: [{ kind: 'door', az: 0, width: 3 * IN, height: 7 * IN, sill: 0 }], floors: [{ level: 10 * IN, thickness: 150, load: 0 }],
      perimeterRamps: [], platforms: [{ at: 'opening', opening: 1, depth: 10 * IN, width: 10 * IN, height: 2 * IN, downs: [] }], snow: 0, wind: 0, seismic: 0, atX: 40000, atY: 0 };
    await pg.evaluate((b) => window.ccDome.panel.set(b), CUSTOMER);
    await pg.waitForTimeout(1500);
    const callAct = (id) => pg.evaluate(async (id) => { const r = window.ccDome.panel.result(); const o = {}; for (const c of document.querySelectorAll('[data-dome-opt]')) o[c.getAttribute('data-dome-opt')] = c.checked; r.hostOptions = o; const a = window.ccDome.host.actions.find((x) => x.id === id); try { return await a.run(r); } catch (e) { return 'ERROR ' + (e && e.message || e); } }, id);
    const placed = await callAct('place');
    console.log('  place: ' + String(placed).slice(0, 200));
    await pg.waitForTimeout(2500);
    // the plan on the level the raised area is on
    await pg.click('[data-model-toggle]').catch(() => {});
    await pg.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 20000 });
    await pg.click('[data-model-layout="plan"]').catch(() => {});
    const raised = () => pg.evaluate(() => window.bimcraftFloors.state.floors.filter((f) => Math.abs(f.offset - 609.6) < 1).map((f) => ({ guid: f.guid, id: f.id, storey: f.storey, points: f.points, area: f.area })));
    const R0 = await raised();
    ok(R0.length === 1, 'the dome wrote one raised area as a BimCraft floor (Top above the level 609.6 mm)', R0.length);
    const stor = R0[0].storey;
    await pg.evaluate((st) => { const s = document.querySelector('[data-model-level]'); s.value = String(st); s.dispatchEvent(new Event('change', { bubbles: true })); }, stor);
    await pg.waitForTimeout(800);
    const atP = (x, y) => pg.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
    const stl = () => pg.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
    await pg.click('[data-mtool="select"]');
    // fit the plan on the raised area
    await pg.evaluate((pts) => { const pv = window.bimcraftPlan.view, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); pv.cx = (Math.min(...xs) + Math.max(...xs)) / 2; pv.cy = (Math.min(...ys) + Math.max(...ys)) / 2; pv.scale = Math.min(500 / (Math.max(...xs) - Math.min(...xs)), 300 / (Math.max(...ys) - Math.min(...ys))); pv.render(); }, R0[0].points);
    const cx = R0[0].points.reduce((s, p) => s + p[0], 0) / R0[0].points.length, cy = R0[0].points.reduce((s, p) => s + p[1], 0) / R0[0].points.length;
    const [sx, sy] = await atP(cx, cy);
    await pg.mouse.click(sx, sy); await stl();
    const gr = await pg.evaluate(() => window.bimcraftFloorGrips.gripsOf().length);
    ok(gr >= 8, 'the raised area, selected in plan, shows corner and edge grips (' + gr + ')');
    const dome0 = await pg.evaluate((g) => window.ccDome.api.model.read((w) => { let v = w.api.GetLineIDsWithType(w.mid, w.api.GetTypeCodeFromName('IFCSLAB')); for (let i = 0; i < v.size(); i++) { const id = v.get(i), ps = w.readPset(id, 'CadCraft_DrawnFloor'); const dm = ps && w.readPset(id, 'CadCraft_Dome'); if (dm && Math.abs(Number(ps.Offset) - 609.6) < 1) return { job: dm.Job, hash: dm.NativeHash, name: (w.api.GetLine(w.mid, id, false).Name || {}).value }; } return null; }), null);
    const pts = R0[0].points;
    // the edge grip nearest the entry side: take the longest edge
    let bi = 0, bl = 0; pts.forEach((p, i) => { const l = dist(p, pts[(i + 1) % pts.length]); if (l > bl) { bl = l; bi = i; } });
    const a = pts[bi], b = pts[(bi + 1) % pts.length], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nn = [-(b[1] - a[1]) / bl, (b[0] - a[0]) / bl];
    const [mx, my] = await atP(...mid), [tx, ty] = await atP(mid[0] + nn[0] * 600, mid[1] + nn[1] * 600);
    await pg.mouse.move(mx, my); await pg.mouse.down(); await pg.mouse.move((mx + tx) / 2, (my + ty) / 2, { steps: 5 }); await pg.mouse.move(tx, ty, { steps: 5 });
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'floorgrips-5-dome-raised-drag.png') });
    await pg.mouse.up(); await stl();
    const R1 = await raised();
    ok(R1.length === 1 && Math.abs(R1[0].area - R0[0].area) > 100000, 'the raised area\'s longest edge dragged 600 mm: its area changed (' + Math.round(R0[0].area) + ' -> ' + Math.round(R1[0].area || 0) + ' mm2)', R1.map((r) => r.area));
    const dome1 = await pg.evaluate(() => window.ccDome.api.model.read((w) => { let v = w.api.GetLineIDsWithType(w.mid, w.api.GetTypeCodeFromName('IFCSLAB')); for (let i = 0; i < v.size(); i++) { const id = v.get(i), ps = w.readPset(id, 'CadCraft_DrawnFloor'); const dm = ps && w.readPset(id, 'CadCraft_Dome'); if (dm && Math.abs(Number(ps.Offset) - 609.6) < 1) return { job: dm.Job, hash: dm.NativeHash }; } return null; }));
    ok(dome0 && dome1 && dome1.job === dome0.job && dome1.hash === dome0.hash, 'the Dome\'s marks (Job and hash) are still on the floor after the grip edit', [dome0, dome1]);
    const again = await callAct('place');
    ok(/edited were kept|you edited/.test(String(again)), 'Place again: the edited raised area was kept ("' + (String(again).match(/\d+ objects? you edited[^.]*/) || [String(again).slice(0, 80)])[0] + '")', String(again).slice(0, 300));
    await pg.waitForTimeout(2500);
    const R2 = await raised();
    ok(R2.length === 1 && Math.abs(R2[0].area - R1[0].area) < 1, 'and it is still the person\'s outline, once (not doubled, not put back)', R2.map((r) => r.area));
    // 3D look
    await pg.click('[data-model-layout="3d"]').catch(() => {});
    await pg.waitForTimeout(2500);
    await pg.evaluate((id) => { const kb = window.bimcraftRes.api.kb(), v = window.bimcraftLive.viewer; window.bimcraftVis.pick([kb + id]); v.frameKeys([kb + id]); const c = v.camera, t = v.controls.target.clone(); c.position.set(t.x + (c.position.x - t.x) * 1.6, t.y + Math.abs(c.position.y - t.y) * 0.9 + 3, t.z + (c.position.z - t.z) * 1.6); v.controls.update && v.controls.update(); }, R2[0].id).catch(() => {});
    await pg.waitForTimeout(1200);
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'floorgrips-6-dome-3d.png') });
    await pg.context().close();
  }
  ok(problems.length === 0, 'no console error', problems.slice(0, 4));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  await browser.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
