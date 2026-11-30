#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dome20.mjs — 0.12.1 DOME.20 (raised and sunk floor areas from the Floor tool; stair and ramp cuts) and DOME.21 (Half wall
 * in the "Rail or half wall" tool) in the lab, headless, with real pointer clicks.
 *   flock /var/lock/cadcraft-dome-browser.lock timeout 900 node tools/bimcraft-test/browser-dome20.mjs [--shots <dir>]     (as root)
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimdome20'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
async function newBuilding(name, n = 2, h = 3000) {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  await page.fill('[data-new-levels]', String(n));
  await page.fill('[data-new-height]', h + ' mm');
  await page.click('[data-new-ok]');
  await waitStatus(new RegExp('^New building ' + name));
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-model-layout="plan"]');
  await page.waitForTimeout(300);
}
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); };
const hud = () => page.evaluate(() => window.bimcraftPlan.view.overlay?.hud?.text || '');
const frame = (x0, y0, x1, y1) => page.evaluate((b) => {
  const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect();
  pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render();
}, { x0, y0, x1, y1 });
const pick = async (key) => { await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), key); await page.waitForTimeout(200); };
const openTools = () => page.click('[data-res-tools] summary').catch(() => {});

const saveText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
const st = () => page.evaluate(() => {
  const F = window.bimcraftFloors.state, S = window.bimcraftRes.state, D = window.bimcraftPlan.state.data;
  return {
    floors: F.floors.map((f) => ({ id: f.id, guid: f.guid, storey: f.storey, area: Math.round(f.area), offset: Math.round(f.offset), thickness: Math.round(f.thickness), points: f.points.map((p) => p.map(Math.round)), fa: f.fa ? { host: f.fa.host, step: Math.round(f.fa.step) } : null })),
    ramps: F.ramps.map((r) => ({ id: r.id, guid: r.guid, cut: r.cut, headroom: Math.round(r.headroom), width: Math.round(r.width) })),
    cuts: F.cuts.map((c) => ({ owner: c.owner, storey: c.storey, xs: [Math.round(Math.min(...c.points.map((p) => p[0]))), Math.round(Math.max(...c.points.map((p) => p[0])))] })),
    stairs: S.stairs.map((s) => ({ id: s.id, guid: s.guid, parts: s.parts.length, well: s.well })),
    rails: S.rails.length, caps: S.caps.length,
    walls: D.walls.map((w) => ({ id: w.id, guid: w.guid, height: Math.round(w.height), t: Math.round(w.t), half: w.half ? { bounds: w.half.bounds, cap: w.half.cap } : null })),
    rooms: D.derived.spaces.length, derivedFloors: D.derived.floors.map((f) => ({ id: f.id, guid: f.guid })),
    levels: D.levels.map((l) => ({ id: l.id, guid: l.guid })), level: window.bimcraftPlan.state.level, kb: window.bimcraftRes.api.kb(),
  };
});
/** The cuts' openings in the saved file, by property set. */
const ifcCount = (set) => page.evaluate((set) => (new TextDecoder().decode(window.bimcraftLive.editor.save()).match(new RegExp("IFCPROPERTYSET\\('[^']*',[^,]*,'" + set + "'", 'g')) || []).length, set);
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); await page.waitForTimeout(700); };
const enter = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); await page.waitForTimeout(250); };
const tool = async (name) => { const b = await page.$('[data-mtool="' + name + '"]'); if (!(await b.isVisible())) await openTools(); await page.click('[data-mtool="' + name + '"]'); await page.waitForTimeout(150); };
const draw = async (pts) => { for (const q of pts) await planClick(q[0], q[1]); await planClick(pts[0][0], pts[0][1]); await settled(); await page.waitForTimeout(500); };
const goLevel = async (guid) => { await page.click('[data-level="' + guid + '"] .bc-level-pick input'); await settled(); await page.waitForTimeout(700); await frame(-1500, -2500, 14000, 7000); await page.waitForTimeout(200); };
const selectAt = async (x, y) => { await tool('select'); await planClick(x, y); await page.waitForTimeout(500); };
const drag = async (from, to) => { const a = await at(...from), b = await at(...to); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 }); await page.mouse.move(...b, { steps: 6 }); await page.mouse.up(); await settled(); await page.waitForTimeout(500); };
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const t0 = Date.now();

try {
  await fresh();
  await newBuilding('Dome20');
  await frame(-1500, -2500, 14000, 7000);
  let s = await st();
  const [L1, L2] = s.levels;
  const drawGroup = await page.$$eval('[data-tb-key="Draw"] > .bc-tool-row > button[data-mtool]', (b) => b.map((x) => x.dataset.mtool));
  ok(drawGroup.includes('floor') && drawGroup.includes('stair') && drawGroup.includes('ramp'), 'Floor, Stair and Ramp are buttons in the Draw group', drawGroup.join());

  console.log('== a sunk area from the Floor tool, on a floor by outline');
  await tool('drawfloor');
  await draw(rect(0, 0, 6000, 5000));
  s = await st();
  const host = s.floors[0];
  ok(s.floors.length === 1 && host.area === 30000000, 'the floor under it: 6 x 5 m by outline', JSON.stringify(s.floors));
  await tool('floor');
  const modes = await page.$$eval('[data-model-flmode="floor"] option', (o) => o.map((x) => x.textContent));
  ok(modes.includes('Raised or sunk area'), 'the Floor tool offers Raised or sunk area', modes.join('|'));
  await page.selectOption('[data-model-flmode="floor"]', 'area');
  await page.waitForTimeout(300);
  ok(await page.$eval('[data-fl-use]', (x) => x.value === 'area') && await page.isVisible('[data-fa-by]') && !(await page.isVisible('[data-fl-top]')) && /Raised or sunk area: click/.test(await page.textContent('[data-model-hint]')), 'choosing it: the outline row with Sunk/Raised and By, and its hint', await page.textContent('[data-model-hint]'));
  await enter('[data-fa-by]', '300');
  await shot('01-area-row');
  await draw(rect(1000, 1000, 3500, 3000));
  s = await st();
  let a = s.floors.find((f) => f.fa);
  ok(a && a.fa.host === host.guid && a.fa.step === -300 && a.offset === -300 && a.area === 5000000, 'four clicks and the closing one: a sunk area of 5 m², 300 down', JSON.stringify(a) + ' ' + await status());
  ok(await ifcCount('CadCraft_SlabOpening') === 1, 'the floor around it has one cut');
  await shot('02-sunk-plan');
  await selectAt(2000, 2000);
  ok(await page.isVisible('[data-mp-faby]') && (await page.inputValue('[data-mp-fadir]')) === 'sunk' && (await page.inputValue('[data-mp-faby]')).startsWith('300'), 'a click inside picks the area (not the floor under it): Sunk, By 300', await status());
  await shot('03-sunk-properties');
  await drag([3500, 3000], [4500, 4000]);
  s = await st(); a = s.floors.find((f) => f.fa);
  ok(a.points.some((p) => Math.abs(p[0] - 4500) < 120 && Math.abs(p[1] - 4000) < 120), 'its corner grip dragged: reshaped', JSON.stringify(a.points));
  const netCut = () => page.evaluate(() => { const t = new TextDecoder().decode(window.bimcraftLive.editor.save()); const m = [...t.matchAll(/IFCPROPERTYSINGLEVALUE\('Area',\$,IFCAREAMEASURE\(([\d.]+)\)/g)]; return m.map((x) => Number(x[1])); });
  const cutArea = (await netCut()).pop();
  ok(Math.abs(cutArea - a.area / 1e6) < 0.01, 'the cut followed: ' + cutArea + ' m² = the area\'s ' + (a.area / 1e6).toFixed(3));
  await selectAt(2000, 2000);
  await page.selectOption('[data-mp-fadir]', 'raised'); await settled(); await page.waitForTimeout(400);
  s = await st(); a = s.floors.find((f) => f.fa);
  ok(a.fa.step === 300 && a.offset === 300, 'Properties: Raised, 300 up');
  await selectAt(2000, 2000);
  await page.click('[data-mp-farail]'); await settled(); await page.waitForTimeout(500);
  ok((await st()).rails === 1, 'Guard the edge: Add a rail makes one railing');
  await undo();
  await selectAt(2000, 2000);
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(500);
  s = await st();
  ok(s.floors.length === 1 && await ifcCount('CadCraft_SlabOpening') === 0, 'Delete: the area goes and the floor is whole again', JSON.stringify(s.floors.length));
  await undo();
  s = await st();
  ok(s.floors.length === 2 && await ifcCount('CadCraft_SlabOpening') === 1, 'Undo: the area and its cut are back');

  console.log('== half walls, and an area on a floor that follows a room');
  await tool('wall');
  for (const q of [...rect(8000, 0, 13000, 5000), [8000, 0]]) await planClick(q[0], q[1]);
  await page.keyboard.press('Escape'); await settled(); await page.waitForTimeout(600);
  s = await st();
  ok(s.walls.length === 4 && s.rooms === 1, 'four walls: one room', JSON.stringify([s.walls.length, s.rooms]));
  const rlTitle = await page.$eval('[data-mtool="railing"]', (x) => x.textContent.trim());
  ok(rlTitle === 'Rail or half wall' && (await page.$$('[data-mtool="railing"]')).length === 1, 'one button, "Rail or half wall"', rlTitle);
  await tool('railing');
  await page.selectOption('[data-res-rlkind]', 'halfwall');
  ok(await page.isVisible('[data-res-hwthick]') && await page.isChecked('[data-res-hwcap]') && !(await page.isChecked('[data-res-hwbounds]')), 'Half wall: Thickness, Cap (on), Bounds rooms (off)');
  await enter('[data-res-rlheight]', '1000');
  await enter('[data-res-hwthick]', '150');
  await planClick(10500, 80); await hover(10500, 4920);
  await shot('04-halfwall-preview');
  await planClick(10500, 4920);
  await page.keyboard.press('Enter'); await settled(); await page.waitForTimeout(800);
  s = await st();
  let hw = s.walls.filter((w) => w.half);
  ok(hw.length === 1 && hw[0].height === 1000 && hw[0].t === 150 && s.caps === 1, 'a half wall 1000 x 150 with its cap', JSON.stringify([hw, s.caps]) + ' ' + await status());
  ok(s.rooms === 1, 'it does not split the room', s.rooms);
  await shot('05-halfwall-plan');
  await selectAt(10500, 2500);
  ok(await page.isVisible('[data-mp-hwbounds]') && await page.isVisible('[data-mp-height]'), 'picked: the wall\'s boxes and the half wall\'s own', await status());
  await shot('06-halfwall-properties');
  await page.click('[data-mp-hwbounds]'); await settled(); await page.waitForTimeout(700);
  ok((await st()).rooms === 2, '"Bounds rooms" ticked: two rooms', (await st()).rooms);
  await selectAt(10500, 2500);
  await page.click('[data-mp-hwbounds]'); await settled(); await page.waitForTimeout(700);
  ok((await st()).rooms === 1, 'unticked: one room');
  await selectAt(10500, 2500);
  await enter('[data-mp-height]', '1200');
  s = await st();
  ok(s.walls.find((w) => w.half).height === 1200 && s.caps === 1, 'its height edited in Properties');
  await page.click('[data-model-sched], [data-msched-open]').catch(() => {});
  const sched = await page.evaluate(() => { const D = window.bimcraftPlan.state.data; return D.walls.length; });
  ok(sched === 5, 'five walls in the model the schedules read');

  await tool('floor');
  await page.selectOption('[data-model-flmode="floor"]', 'room');
  await planClick(9200, 2500); await settled(); await page.waitForTimeout(500);
  s = await st();
  ok(s.derivedFloors.length === 1, 'a floor that follows the room', await status());
  await tool('floor');
  await page.selectOption('[data-model-flmode="floor"]', 'area');
  await page.selectOption('[data-fa-dir]', 'raised');
  await enter('[data-fa-by]', '150');
  await draw(rect(11000, 1000, 12500, 3000));
  s = await st();
  const a2 = s.floors.find((f) => f.fa && f.fa.host === s.derivedFloors[0].guid);
  ok(a2 && a2.fa.step === 150 && await ifcCount('CadCraft_SlabOpening') === 2, 'a raised area on the room\'s floor: cut too', JSON.stringify(a2) + ' ' + await status());
  await selectAt(11700, 2000);
  ok(await page.isVisible('[data-mp-faby]'), 'and a click picks it, not the room');
  await shot('07-raised-in-room');

  console.log('== a stair cuts a floor by outline above it; a ramp too');
  await goLevel(L2.guid);
  await tool('drawfloor');
  await page.selectOption('[data-fl-use]', 'floor');
  await enter('[data-fl-thick]', '200');
  await draw(rect(-500, -2200, 13500, -200));
  await draw(rect(-500, 5200, 13500, 6800));
  s = await st();
  const upper = s.floors.filter((f) => f.storey === L2.id);
  ok(upper.length === 2, 'two floors by outline on Level 2', JSON.stringify(upper.length) + ' ' + await status());
  await goLevel(L1.guid);
  await tool('stair');
  await planClick(500, -1200); await hover(3000, -1200); await planClick(3000, -1200); await settled(); await page.waitForTimeout(800);
  s = await st();
  ok(s.stairs.length === 1 && await ifcCount('CadCraft_StairWell') === 1, 'a stair drawn under it: the floor by outline is cut', JSON.stringify(s.stairs) + ' ' + await status());
  await shot('08-stair-plan');
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(3000);
  await shot('08b-3d');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(800);
  await tool('ramp');
  ok(await page.isChecked('[data-ramp-cut]') && await page.isVisible('[data-ramp-headroom]'), 'the Ramp row: "Cut the floor above" ticked, with a Headroom box');
  await enter('[data-ramp-width]', '1000');
  await enter('[data-ramp-headroom]', '2100');
  await shot('09-ramp-row');
  await planClick(500, 6000); await hover(4000, 6000); await planClick(4000, 6000); await settled(); await page.waitForTimeout(800);
  s = await st();
  const ramp = s.ramps[0];
  ok(ramp && ramp.cut && ramp.headroom === 2100 && s.cuts.length === 1 && Math.abs(s.cuts[0].xs[0] - 8900) < 60, 'a ramp placed under the upper floor: cut from 8900 (underside 2800 less 2100 = 700 of rise, 8.4 m along at 1:12 from x = 500)', JSON.stringify([s.ramps, s.cuts]) + ' ' + await status());
  await selectAt(2000, 6000);
  await page.waitForSelector('[data-mp-rpheadroom]');
  await enter('[data-mp-rpheadroom]', '2600');
  s = await st();
  ok(s.cuts.length === 1 && s.cuts[0].xs[0] < 7000, 'Headroom 2600 in Properties: the floor is cut from where the ramp comes that close', JSON.stringify(s.cuts));
  const x0 = s.cuts[0]?.xs[0];
  await selectAt(2000, 6000);
  ok(/Floors cut: 1/.test(await page.textContent('[data-mp-rpcuts]')), 'Properties say one floor is cut');
  await shot('10-ramp-properties');
  await selectAt(2000, 6000);
  await enter('[data-mp-rpheadroom]', '2700');
  s = await st();
  ok(s.cuts.length === 1 && s.cuts[0].xs[0] < x0 - 500, 'more headroom: the cut starts sooner (' + x0 + ' to ' + s.cuts[0]?.xs[0] + ')');
  await selectAt(2000, 6000);
  await page.click('[data-mp-rpcut]'); await settled(); await page.waitForTimeout(600);
  ok((await st()).cuts.length === 0, '"Cut the floor above" unticked: whole again');
  await selectAt(2000, 6000);
  await page.click('[data-mp-rpcut]'); await settled(); await page.waitForTimeout(600);
  ok((await st()).cuts.length === 1, 'ticked: cut again');
  await goLevel(L2.guid);
  await shot('11-level2-cuts');
  await goLevel(L1.guid);
  await selectAt(2000, 6000);
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(600);
  s = await st();
  ok(!s.ramps.length && await ifcCount('CadCraft_RampCut') === 0, 'the ramp deleted: no cut left');
  await undo();
  ok(await ifcCount('CadCraft_RampCut') === 1, 'Undo: ramp and cut back');

  console.log('== 3D, save and reopen');
  await page.click('[data-model-layout="both"], [data-model-layout="split"]').catch(() => {});
  await page.waitForTimeout(2500);
  await shot('12-both');
  const bytes = await saveText();
  await fresh();   // a new browser context: nothing of the first one is left to pass for the file
  await page.setInputFiles('[data-file]', { name: 'dome20-saved.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => /^Opened dome20-saved/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  if (!(await page.isVisible('[data-plan-wrap]'))) await page.click('[data-model-toggle]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 30000 });
  await settled(); await page.waitForTimeout(1500);
  s = await st();
  ok(s.floors.filter((f) => f.fa).length === 2 && s.walls.filter((w) => w.half).length === 1 && s.stairs.length === 1 && s.ramps.length === 1, 'saved and opened again: both areas, the half wall, the stair, the ramp', JSON.stringify([s.floors.length, s.walls.length, s.stairs.length, s.ramps.length]) + ' ' + await status());

  console.log('== feet and inches');
  await page.selectOption('[data-model-units]', 'ftin'); await page.waitForTimeout(700);
  const val = async (name, sel, pre) => { await tool(name); if (pre) await pre(); await page.waitForTimeout(250); return page.inputValue(sel); };
  const fBy = await val('floor', '[data-fa-by]', () => page.selectOption('[data-model-flmode="floor"]', 'area'));
  const fHead = await val('ramp', '[data-ramp-headroom]');
  const fThk = await val('railing', '[data-res-hwthick]', () => page.selectOption('[data-res-rlkind]', 'halfwall'));
  ok(/['"]/.test(fBy) && /['"]/.test(fHead) && /"/.test(fThk), 'the new boxes read in feet and inches: By ' + fBy + ', Headroom ' + fHead + ', half wall thickness ' + fThk);

  console.log('== 390 px');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1200);
  for (const [n, sels, pre] of [['floor', ['[data-fa-dir]', '[data-fa-by]'], () => page.selectOption('[data-model-flmode="floor"]', 'area')], ['ramp', ['[data-ramp-cut]', '[data-ramp-headroom]'], null], ['railing', ['[data-res-rlkind]', '[data-res-hwthick]', '[data-res-hwbounds]'], () => page.selectOption('[data-res-rlkind]', 'halfwall')]]) {
    await page.evaluate((n) => document.querySelector('[data-mtool="' + n + '"]').click(), n);
    await page.waitForTimeout(300);
    if (pre) await pre().catch((e) => ok(false, n + ' row at 390: ' + e.message));
    await page.waitForTimeout(300);
    const boxes = await page.evaluate((sels) => sels.map((q) => { const e = document.querySelector(q); e.scrollIntoView({ block: 'center', inline: 'nearest' }); const r = e.getBoundingClientRect(); return [q, Math.round(r.left), Math.round(r.right), Math.round(r.width)]; }), sels);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(over <= 1 && boxes.every((b) => b[3] > 0 && b[1] >= -1 && b[2] <= 391), '390 px, ' + n + ' row: its boxes are on screen, no sideways page scroll', JSON.stringify([over, boxes]));
    await shot('13-390-' + n);
  }
  ok(!/null|undefined|NaN|model\.|res\./.test(await page.evaluate(() => document.querySelector('[data-modelbar]')?.innerText || '')), 'no raw keys or "null" in the options bar');
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.message);
  await shot('99-stopped').catch(() => {});
}
const real = problems.filter((p) => !/429|library\/connect|v1\/hardware/.test(p));
ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(fail ? 1 : 0);
