#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-create-similar.mjs — MW.45 Create similar in the real page, /lab, headless: a wall, a door, a window, a floor, a column and a beam are drawn with non-default settings, the settings are changed away, the element is picked and Create similar (the Properties button, and Shift+C) starts its tool with the element's settings; the refusals in words; Esc; one undo. Pattern of browser-walltools.mjs: a rectangle of walls from the
 * Shapes menu (one undo step), a polygon, Split and the left part moved (spec test 6), Offset with a typed distance, Box stretch, edit by
 * dimension and Lock dimension in Properties, lock a wall to a grid line and move the line, Measure from on the model bar, the Wall row's
 * Shape list, placement offset and Join off on the Wall tool, Grow from in Properties.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-create-similar.mjs [--shots <dir>]      run as root (a test admin session)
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimsimilar'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
// the anonymous hardware report is throttled per network (30 an hour): after many runs from this machine it answers 429; not this test's
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };   // a Redo's rebuild starts a moment after the click
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t, len: w.len, joins: (w.joins || []).length, joinOff: w.joinOff })));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
// Undo / Redo rebuild the model from bimcraft.js (not the plan's own queue): wait until the 3D view has the model back
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };
const typed = async (v) => { await page.fill('[data-model-typed]', v); await page.press('[data-model-typed]', 'Enter'); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };
const pick = async (x, y) => { await page.click('[data-mtool="select"]'); await settled(); await planClick(x, y); await settled(); };
const imp = (mod) => `new URL('./${mod}', [...document.scripts].map((s) => s.src).find((s) => /\\/bimcraft\\.js/.test(s)) || location.href)`;
const gridTool = async () => { if (!(await page.isVisible('[data-mtool="grid"]'))) await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="grid"]'); await settled(); };
const hz = (W, y) => W.find((w) => near(w.a[1], y, 1) && near(w.b[1], y, 1));
const vt = (W, x) => W.find((w) => near(w.a[0], x, 1) && near(w.b[0], x, 1));

const status = () => page.textContent('[data-status]');
const S = (f) => page.evaluate(f);
const pickWall = async (x, y, mods) => { await page.click('[data-mtool="select"]'); await settled(); await planClick(x, y, mods ? { modifiers: mods } : undefined); await settled(); };
const selectIds = async (kinds) => { await page.click('[data-mtool="select"]'); await settled(); await page.evaluate((ids) => { const api = window.bimcraftGrids.api; api.host.select(ids.map((id) => api.kb() + id)); }, kinds); await page.waitForTimeout(300); };
const props = () => page.waitForSelector('[data-model-similar-btn]', { timeout: 20000 });
const similarBtn = async () => { await props(); await page.click('[data-model-similar-btn]'); await page.waitForTimeout(300); };
const opts = (sel) => page.$$eval(sel + ' option', (o) => o.map((x) => x.value));
const openings = () => page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ guid: o.guid, kind: o.kind, typeKey: o.typeKey, width: o.width, height: o.height, sill: o.sill, offset: o.offset })));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Similar'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== 1 Wall: non-default type, 2700, Inside face');
  await page.click('[data-mtool="wall"]'); await settled();
  const wt = await opts('[data-model-walltype]');
  const wtype = wt[Math.min(2, wt.length - 1)];
  await page.selectOption('[data-model-walltype]', wtype);
  await page.selectOption('[data-model-wallref]', 'inside');
  await page.selectOption('[data-model-walltop]', 'fixed');
  await setField('[data-model-wallh]', '2700');
  await planClick(0, 0); await planClick(6000, 0); await page.keyboard.press('Enter'); await settled();
  let W = await walls();
  const w0 = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ typeKey: w.typeKey, just: w.justification, fixed: w.fixedHeight, top: w.topLevel })));
  ok(w0.length === 1 && w0[0].typeKey === wtype && w0[0].just === 'interior' && Math.abs(w0[0].fixed - 2700) < 1, 'the wall has the type, 2700 and the inside location line', w0);
  // set the tool away from it
  await page.selectOption('[data-model-walltype]', wt[0]); await page.selectOption('[data-model-wallref]', 'center'); await page.selectOption('[data-model-walltop]', 'level');
  await pickWall(3000, 0);
  await similarBtn();
  let st = await S(() => ({ tool: window.bimcraftPlan.state.tool, w: window.bimcraftPlan.state.wall }));
  ok(st.tool === 'wall' && st.w.typeKey === wtype && st.w.reference === 'inside' && st.w.top === 'fixed' && Math.abs(st.w.height - 2700) < 1, 'Create similar: the Wall tool is active holding type, Inside face and 2700', st);
  const shown = await page.evaluate(() => ({ type: document.querySelector('[data-model-walltype]').value, ref: document.querySelector('[data-model-wallref]').value, top: document.querySelector('[data-model-walltop]').value, h: document.querySelector('[data-model-wallh]').value }));
  ok(shown.type === wtype && shown.ref === 'inside' && shown.top === 'fixed' && /2700|2\.7/.test(shown.h), 'the Wall row shows those values', shown);
  ok(/Create similar/.test(await status()) && /Wall/.test(await status()), 'one status line says what was taken over', await status());
  await planClick(0, 4000); await planClick(6000, 4000); await page.keyboard.press('Enter'); await settled();
  const w1 = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ typeKey: w.typeKey, just: w.justification, fixed: w.fixedHeight, y: w.a[1] })));
  const nw = w1.find((w) => Math.abs(w.y - 4000) < 400 || true && w.y > 1000);
  ok(w1.length === 2 && nw && nw.typeKey === wtype && nw.just === 'interior' && Math.abs(nw.fixed - 2700) < 1, 'the new wall has the same type, height and location line', w1);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(await S(() => window.bimcraftPlan.state.tool) === 'select', 'Esc leaves the tool');
  ok(await S(() => window.bimcraftPlan.state.wall.typeKey) === wtype, 'its settings stay as taken over');
  await undo();
  ok((await walls()).length === 1, 'Undo removes only the new wall');

  console.log('== 2 Door: non-default type, 900 x 2100; the key');
  await page.click('[data-mtool="door"]'); await settled();
  const dt = await opts('[data-model-otype="door"]');
  const dcur = await page.$eval('[data-model-otype="door"]', (s) => s.value);
  const dtype = dt.find((v) => v !== dcur && v !== '__lib') || dt[1];
  await page.selectOption('[data-model-otype="door"]', dtype);
  await setField('[data-model-ow="door"]', '900'); await setField('[data-model-oh="door"]', '2100');
  await planClick(1500, 0); await settled();
  let O = await openings();
  ok(O.length === 1 && O[0].kind === 'door' && O[0].typeKey === dtype && Math.abs(O[0].width - 900) < 1 && Math.abs(O[0].height - 2100) < 1, 'a door of that type, 900 x 2100, is in the wall', O);
  await page.selectOption('[data-model-otype="door"]', dt[0] === dtype ? dt[1] : dt[0]); await setField('[data-model-ow="door"]', '700'); await setField('[data-model-oh="door"]', '2000');
  await pickWall(1500, 0);   // the door
  await page.keyboard.press('Shift+C'); await page.waitForTimeout(400);
  st = await S(() => ({ tool: window.bimcraftPlan.state.tool, d: window.bimcraftPlan.state.open.door }));
  ok(st.tool === 'door' && st.d.typeKey === dtype && st.d.width === 900 && st.d.height === 2100, 'Shift+C: the Door tool holds that type and 900 x 2100', st);
  await planClick(4500, 0); await settled();
  O = await openings();
  ok(O.length === 2 && O.every((o) => o.typeKey === dtype && Math.abs(o.width - 900) < 1 && Math.abs(o.height - 2100) < 1), 'the new door matches', O);
  await page.keyboard.press('Escape');
  await undo();
  ok((await openings()).length === 1, 'Undo removes only the new door');

  console.log('== 3 Window with a sill');
  await page.click('[data-mtool="window"]'); await settled();
  const wnt = await opts('[data-model-otype="window"]');
  const wntype = wnt.find((v) => v !== '__lib' && v !== wnt[0]) || wnt[1];
  await page.selectOption('[data-model-otype="window"]', wntype);
  await setField('[data-model-ow="window"]', '1200'); await setField('[data-model-oh="window"]', '1000'); await setField('[data-model-osill]', '950');
  await planClick(3300, 0); await settled();
  O = await openings();
  const win = O.find((o) => o.kind === 'window');
  ok(win && Math.abs(win.width - 1200) < 1 && Math.abs(win.sill - 950) < 1, 'a window 1200 wide with a 950 sill', O);
  await setField('[data-model-ow="window"]', '600'); await setField('[data-model-osill]', '500');
  await pickWall(3300, 0);
  await similarBtn();
  st = await S(() => ({ tool: window.bimcraftPlan.state.tool, d: window.bimcraftPlan.state.open.window }));
  ok(st.tool === 'window' && st.d.typeKey === wntype && st.d.width === 1200 && st.d.height === 1000 && st.d.sill === 950, 'the Window tool holds type, size and sill', st);
  await page.keyboard.press('Escape');

  console.log('== 4 Refusals in words');
  await pickWall(5800, 3000);   // empty ground
  await page.keyboard.press('Shift+C'); await page.waitForTimeout(300);
  ok(/pick a wall/i.test(await status()) && await S(() => window.bimcraftPlan.state.tool) === 'select', 'nothing picked: a line in words, nothing starts', await status());
  await selectIds(await page.evaluate(() => [window.bimcraftPlan.state.data.walls[0].id, window.bimcraftPlan.state.data.openings[0].id]));
  await page.keyboard.press('Shift+C'); await page.waitForTimeout(300);
  ok(/one kind/i.test(await status()) && await S(() => window.bimcraftPlan.state.tool) === 'select', 'a wall and a door picked together: a line in words', await status());

  console.log('== 5 Column and beam');
  const viaMenu = async (name) => { if (!(await page.isVisible(`[data-mtool="${name}"]`))) await page.click('[data-res-tools] > summary'); await page.click(`[data-mtool="${name}"]`); await settled(); };
  await viaMenu('column');
  await page.selectOption('[data-col-shape]', 'round'); await setField('[data-col-width]', '400');
  await planClick(500, 2000); await settled();
  const cols = () => page.evaluate(() => window.bimcraftGrids.state.cols.map((c) => ({ shape: c.shape, width: c.width, guid: c.guid })));
  let C = await cols();
  ok(C.length === 1 && C[0].shape === 'round' && Math.abs(C[0].width - 400) < 1, 'a round column 400', C);
  await page.selectOption('[data-col-shape]', 'rect'); await setField('[data-col-width]', '250');
  await pickWall(500, 2000);
  await similarBtn();
  st = await S(() => ({ tool: window.bimcraftPlan.state.tool }));
  const cs = await page.evaluate(() => ({ shape: document.querySelector('[data-col-shape]').value, w: document.querySelector('[data-col-width]').value, st: window.bimcraftGrids.state.col }));
  ok(st.tool === 'column' && cs.shape === 'round' && cs.st.width === 400, 'the Column tool holds shape and diameter', { st, cs });
  await planClick(2000, 2000); await settled();
  C = await cols();
  ok(C.length === 2 && C.every((c) => c.shape === 'round' && Math.abs(c.width - 400) < 1), 'the new column matches', C);
  await page.keyboard.press('Escape'); await undo();
  ok((await cols()).length === 1, 'Undo removes only the new column');

  await viaMenu('beam');
  await page.selectOption('[data-beam-kind]', 'concrete'); await setField('[data-beam-width]', '350'); await setField('[data-beam-depth]', '600');
  await planClick(0, 1000); await planClick(6000, 1000); await settled();
  const beams = () => page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => ({ w: b.width, d: b.depth, kind: b.material })));
  let B = await beams();
  ok(B.length === 1 && Math.abs(B[0].w - 350) < 1 && Math.abs(B[0].d - 600) < 1, 'a beam 350 x 600', B);
  await setField('[data-beam-width]', '200'); await setField('[data-beam-depth]', '300');
  await selectIds(await page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => b.id)));
  await similarBtn();
  st = await S(() => ({ tool: window.bimcraftPlan.state.tool, b: window.bimcraftStructure.state.beam }));
  ok(st.tool === 'beam' && st.b.width === 350 && st.b.depth === 600, 'the Beam tool holds 350 x 600', st);
  await planClick(0, 3000); await planClick(6000, 3000); await settled();
  B = await beams();
  ok(B.length === 2 && B.every((b) => Math.abs(b.w - 350) < 1 && Math.abs(b.d - 600) < 1), 'the new beam matches', B);
  await page.keyboard.press('Escape'); await undo();
  ok((await beams()).length === 1, 'Undo removes only the new beam');

  console.log('== 6 Floor');
  await page.click('[data-mtool="select"]'); await page.mouse.move(600, 500); await page.keyboard.press('f'); await settled();
  await page.click('[data-mtool="wall"]'); await settled();
  for (const p of [[1000, 1500], [5000, 1500], [5000, 3500], [1000, 3500], [1000, 1500]]) await planClick(p[0], p[1]);
  await page.keyboard.press('Enter'); await settled();
  await page.click('[data-mtool="floor"]'); await settled();
  const fk = await opts('[data-model-flkind]');
  const fkind = fk[fk.length - 1];
  await page.selectOption('[data-model-flkind]', fkind);
  await setField('[data-model-flthick]', '180');
  await planClick(3000, 2500); await settled();
  const floors = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.floors.map((f) => ({ kind: f.kind, t: f.thickness })));
  let F = await floors();
  ok(F.length >= 1 && F.some((f) => f.kind === fkind && Math.abs(f.t - 180) < 1), 'a floor of that kind and 180 thick', F);
  await page.selectOption('[data-model-flkind]', fk[0]); await setField('[data-model-flthick]', '120');
  await selectIds(await page.evaluate(() => window.bimcraftPlan.state.data.derived.floors.map((f) => f.id)));
  const pk = 0;
  if (await page.$('[data-model-similar-btn]')) {
    await page.click('[data-model-similar-btn]'); await page.waitForTimeout(300);
    st = await S(() => ({ tool: window.bimcraftPlan.state.tool, f: window.bimcraftPlan.state.slab.floor }));
    ok(st.tool === 'floor' && st.f.kind === fkind && Math.abs(st.f.thickness - 180) < 1, 'the Floor tool holds kind and thickness', st);
  } else ok(false, 'picked the floor in the plan');
  void pk;
  await page.keyboard.press('Escape');
  console.log('== 7 An element of an IFC file from another program');
  const FOREIGN = path.join(REPO, '..', 'testfiles/samples/AC20-FZK-Haus.ifc');
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 });
  await page.setInputFiles('[data-file]', FOREIGN);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 240000 });
  await page.click('[data-model-toggle]'); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-mtool="select"]');
  await page.evaluate(() => { const api = window.bimcraftGrids.api, e = api.ed(); let id = null; for (const T of [2391406946, 3512223829]) { const v = e.api.GetLineIDsWithType(e.mid, T); if (!id && v.size() > 0) id = v.get(0); } api.host.select([api.kb() + id]); });
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));   // the earlier run's autosave offer: while a dialog is open the keys are the dialog's
  await page.keyboard.press('Shift+C'); await page.waitForTimeout(400);
  ok(/another program/i.test(await status()) && await S(() => window.bimcraftPlan.state.tool) === 'select', 'a wall of a file from another program: a line in words, nothing starts', await status());
  await shot('create-similar');
  ok(problems.filter((p) => !/429/.test(p)).length === 0, 'no console errors', problems.slice(0, 5));
} catch (e) { fail++; console.log('  FAIL threw ' + e.message); }
await browser.close();
console.log(`browser-create-similar: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
