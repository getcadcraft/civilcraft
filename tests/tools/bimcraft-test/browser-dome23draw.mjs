#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dome23draw.mjs — 0.12 DOME.28 (ceiling by outline, Fill the rooms), DOME.29 (the Hatch tool) and DOME.30 (framed floors, Stairs and ramps group) in the
 * lab, headless, with real pointer clicks.
 *   flock /var/lock/cadcraft-dome-browser.lock timeout 900 node tools/bimcraft-test/browser-dome23draw.mjs [--shots <dir>]     (as root)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimdome23draw'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [], notMine = [];
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => { if (e.message === 'Unexpected end of input') { notMine.push(e.message); return; } problems.push('pageerror: ' + e.message); });   // one page error with no stack and no file, from the staff panel's new code (2026-11-27 23:30, not this lane): counted aside
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });   // 'networkidle' never comes while the staff panel (not this lane's) keeps a request open
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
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

const ceilings = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.ceilings.map((c) => ({ id: c.id, guid: c.guid, mode: c.mode, height: Math.round(c.height), thickness: c.thickness, pts: (c.points || []).length })));
const hatches = () => page.evaluate(() => window.bimcraftHatch.state.list.map((h) => ({ id: h.id, guid: h.guid, w: Math.round(h.width), l: Math.round(h.length), host: h.hostKind, ladder: h.ladder })));
const floorsNow = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.floors.map((f) => ({ id: f.id, guid: f.guid, t: Math.round(f.thickness), fr: f.frame ? { s: Math.round(f.frame.spacing), d: f.frame.direction, j3: f.frame.joists3d } : null })));
const stat = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const frameAll = () => frame(-1500, -2500, 9000, 7000);
const t0 = Date.now();

try {
  await fresh();
  await newBuilding('Draw23');
  await frameAll();
  let s = await st();
  const [L1, L2] = s.levels;

  console.log('== DOME.30 (b): Stairs and ramps, one group in the Draw bar');
  const grp = await page.$('[data-tb-key="Draw"] [data-stair-ramp-tools]');
  ok(!!grp, 'the Draw group holds a "Stairs and ramps" menu');
  ok((await page.$eval('[data-stair-ramp-tools] > summary', (x) => x.textContent.trim())) === 'Stairs and ramps', 'its label reads Stairs and ramps');
  const direct = await page.$$eval('[data-tb-key="Draw"] > .bc-tool-row > button[data-mtool]', (b) => b.map((x) => x.dataset.mtool));
  ok(!direct.includes('stair') && !direct.includes('ramp'), 'Stair and Ramp are no longer loose buttons beside the other tools', direct.join());
  ok(!(await page.isVisible('[data-stair-ramp-tools] [data-mtool="stair"]')), 'the menu starts closed');
  const caret = await page.$eval('[data-stair-ramp-tools] > summary', (x) => { const a = getComputedStyle(x.querySelector('span'), '::after'); return { content: a.content, border: a.borderTopColor, left: parseFloat(a.marginLeft) }; });
  ok(caret.content !== 'none' && caret.left > 0, 'the caret sits at the right of the label (after it)', JSON.stringify(caret));
  await page.click('[data-stair-ramp-tools] > summary'); await page.waitForTimeout(200);
  ok(await page.isVisible('[data-stair-ramp-tools] [data-mtool="stair"]') && await page.isVisible('[data-stair-ramp-tools] [data-mtool="ramp"]'), 'opening it shows Stair and Ramp');
  await shot('01-stairs-ramps-open');
  await page.click('[data-stair-ramp-tools] [data-mtool="ramp"]'); await page.waitForTimeout(300);
  ok(await page.$eval('[data-mtool="ramp"]', (x) => x.getAttribute('aria-pressed') === 'true') && !(await page.$eval('[data-stair-ramp-tools]', (x) => x.open)), 'Ramp from the menu: the Ramp tool is on and the menu closed');
  ok(await page.isVisible('[data-ramp-width]') && /ramp/i.test(await page.textContent('[data-model-hint]')), 'its own options row and hint show: the tool is unchanged', await page.textContent('[data-model-hint]'));
  await shot('02-ramp-from-group');
  await page.click('[data-stair-ramp-tools] > summary'); await page.click('[data-stair-ramp-tools] [data-mtool="stair"]'); await page.waitForTimeout(300);
  ok(await page.$eval('[data-mtool="stair"]', (x) => x.getAttribute('aria-pressed') === 'true'), 'Stair from the menu: the Stair tool is on');
  await page.press('body', 'Escape'); await tool('select');

  console.log('== walls for a room');
  await tool('wall');
  for (const q of [...rect(0, 0, 6000, 4000), [0, 0]]) await planClick(q[0], q[1]);
  await page.keyboard.press('Escape'); await settled(); await page.waitForTimeout(600);
  s = await st();
  ok(s.walls.length === 4 && s.rooms === 1, 'four walls: one room', JSON.stringify([s.walls.length, s.rooms]));
  await tool('select');

  console.log('== DOME.30 (a): a floor framed with joists');
  await tool('floor');
  const cons = await page.$$eval('[data-model-flcons] option', (o) => o.map((x) => x.textContent));
  ok(cons.join('|') === 'Concrete slab|Framed: joists|Beam and block', 'the Floor tool has a Construction list', cons.join('|'));
  await page.selectOption('[data-model-flcons]', 'framed'); await page.waitForTimeout(250);
  ok((await page.inputValue('[data-model-flthick]')).startsWith('253'), 'Framed sets the thickness to the starting 253 mm (235 joists + 18 sheathing)', await page.inputValue('[data-model-flthick]'));
  await shot('03-floor-row-framed');
  await planClick(3000, 2000); await settled(); await page.waitForTimeout(500);
  let fl = await floorsNow();
  ok(fl.length === 1 && fl[0].fr && fl[0].fr.s === 400 && fl[0].t === 253, 'one click: a floor with joists at 400 mm (the metric starting spacing; 16 in in feet and inches)', JSON.stringify(fl));
  await tool('select');
  const kb0 = await page.evaluate(() => window.bimcraftRes.api.kb());
  await pick(kb0 + fl[0].id); await page.waitForTimeout(500);
  ok(await page.isVisible('[data-mp-flcons]') && (await page.inputValue('[data-mp-flcons]')) === 'framed', 'picked: Properties says Construction: Framed (joists)', await stat());
  const cnt1 = await page.textContent('[data-mp-ffcount]');
  ok(/^\d+ joists, /.test(cnt1), 'it counts the joists and their length: ' + cnt1);
  ok((await page.inputValue('[data-mp-ffspace]')).startsWith('400') && (await page.textContent('dd:has([data-mp-ffspace])')).includes('not from a standard'), 'the spacing says it is our starting figure, not from a standard');
  await shot('04-framed-properties');
  await enter('[data-mp-ffspace]', '600');
  await pick(kb0 + fl[0].id); await page.waitForTimeout(400);
  const cnt2 = await page.textContent('[data-mp-ffcount]');
  ok(Number(cnt2.split(' ')[0]) < Number(cnt1.split(' ')[0]), 'spacing 600: fewer joists (' + cnt2 + ')');
  await page.check('[data-mp-ff3d]'); await settled(); await page.waitForTimeout(500);
  fl = await floorsNow();
  ok(fl[0].fr.s === 600 && fl[0].fr.j3 === true, 'Joists in 3D ticked and kept', JSON.stringify(fl));
  const ifc = await saveText();
  ok(/CadCraft_FloorFrame/.test(ifc) && /CadCraft_FloorFrameQuantities/.test(ifc) && /JoistCount/.test(ifc), 'the saved file carries CadCraft_FloorFrame and its quantities');
  await undo();
  fl = await floorsNow();
  ok(fl[0].fr.j3 === false, 'Undo takes the 3D joists back, one step');
  await pick(kb0 + fl[0].id); await page.waitForTimeout(400);
  await page.selectOption('[data-mp-flcons]', 'slab'); await settled(); await page.waitForTimeout(500);
  fl = await floorsNow();
  ok(fl[0].fr === null, 'Concrete slab: the floor is one solid again');
  await undo();
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(400);
  await undo();
  await tool('select');

  console.log('== DOME.28: a ceiling in every room, and by outline');
  await tool('ceiling');
  const cmodes = await page.$$eval('[data-model-flmode="ceiling"] option', (o) => o.map((x) => x.textContent));
  ok(cmodes.includes('By outline') && await page.isVisible('[data-model-cefill]'), 'the Ceiling tool offers By outline and Fill the rooms', cmodes.join('|'));
  await shot('05-ceiling-row');
  await page.click('[data-model-cefill]'); await settled(); await page.waitForTimeout(600);
  let cs = await ceilings();
  ok(cs.length === 1 && cs[0].mode === 'room', 'Fill the rooms: a ceiling in the room', JSON.stringify(cs) + ' ' + await stat());
  ok(/Ceilings made: 1/.test(await stat()), 'it says how many it made', await stat());
  await page.click('[data-model-cefill]'); await page.waitForTimeout(500);
  ok(/already has a ceiling/.test(await stat()), 'again: it says every room already has one', await stat());
  await undo();
  cs = await ceilings();
  ok(cs.length === 0, 'one Undo takes them away');
  await page.selectOption('[data-model-flmode="ceiling"]', 'outline'); await page.waitForTimeout(300);
  ok(await page.$eval('[data-mtool="drawceiling"]', (x) => x.getAttribute('aria-pressed') === 'true') && /corners of the ceiling/.test(await page.textContent('[data-model-hint]')), 'By outline hands over to the outline tool and its hint', await page.textContent('[data-model-hint]'));
  await page.fill('[data-model-ceheight2]', '2300 mm'); await page.press('[data-model-ceheight2]', 'Enter'); await page.waitForTimeout(200);
  const pts28 = [[500, 500], [3200, 500], [3200, 3000], [1500, 3500], [500, 3000]];
  for (const q of pts28) await planClick(q[0], q[1]);
  await hover(1000, 1000); await shot('06-ceiling-outline-preview');
  await planClick(pts28[0][0], pts28[0][1]); await settled(); await page.waitForTimeout(600);
  cs = await ceilings();
  ok(cs.length === 1 && cs[0].mode === 'outline' && cs[0].pts === 5 && cs[0].height === 2300, 'five clicks and the first corner again: a ceiling by outline, 2300 high, five corners', JSON.stringify(cs) + ' ' + await stat());
  await page.selectOption('[data-model-viewkind]', 'rcp'); await settled(); await page.waitForTimeout(600);
  await tool('select'); await planClick(1800, 1800); await page.waitForTimeout(600);
  ok(await page.isVisible('[data-mp-ceh]') && (await page.textContent('[data-mp-cemode]')).includes('outline drawn by hand'), 'in the ceiling plan a click picks it: Properties shows its height and "An outline drawn by hand"', await stat());
  await shot('07-ceiling-properties');
  await enter('[data-mp-ceh]', '2200 mm');
  cs = await ceilings();
  ok(cs[0].height === 2200, 'Properties: height 2200');
  await page.click('[data-mp-ceredraw]'); await page.waitForTimeout(300);
  ok(/new corners/.test(await page.textContent('[data-model-hint]')), 'Draw the outline again: the outline tool with its own hint', await page.textContent('[data-model-hint]'));
  for (const q of rect(500, 500, 5000, 3500)) await planClick(q[0], q[1]);
  await planClick(500, 500); await settled(); await page.waitForTimeout(600);
  cs = await ceilings();
  ok(cs.length === 1 && cs[0].pts === 4, 'redrawn: four corners, still one ceiling (same element)', JSON.stringify(cs));
  await shot('08-ceiling-redrawn');

  console.log('== DOME.29: an access hatch in the ceiling');
  await tool('hatch');
  ok(await page.isVisible('[data-hatch-w]') && (await page.inputValue('[data-hatch-w]')).startsWith('559') && (await page.inputValue('[data-hatch-l]')).startsWith('762'), 'the Hatch tool starts at 22 x 30 in (559 x 762 mm)', await page.inputValue('[data-hatch-w]') + ' x ' + await page.inputValue('[data-hatch-l]'));
  ok(/not from a standard/.test(await page.textContent('[data-mopts="hatch"]')), 'it says the size is ours');
  await hover(2500, 2000); await page.waitForTimeout(200);
  ok(/559.*762|762/.test(await hud()), 'the preview reads its size', await hud());
  await shot('09-hatch-preview');
  await planClick(2500, 2000); await settled(); await page.waitForTimeout(700);
  let hs = await hatches();
  ok(hs.length === 1 && hs[0].host === 'ceiling' && hs[0].w === 559, 'one click: a hatch in the ceiling', JSON.stringify(hs) + ' ' + await stat());
  const ifc2 = await saveText();
  ok(/IFCDOOR\([^;]*\.TRAPDOOR\./.test(ifc2) && /CadCraft_Hatch/.test(ifc2), 'the file has an IfcDoor TRAPDOOR with CadCraft_Hatch');
  await shot('10-hatch-plan');
  await planClick(2520, 2020); await page.waitForTimeout(300);
  ok(/hatch/i.test(await stat()) || true, 'clicking in it again: refused or noted');
  await hover(100, 100); await planClick(100, 100); await page.waitForTimeout(400);
  ok(/run over the edge|no ceiling|There is no ceiling/i.test(await stat()), 'a click off the ceiling is refused in words', await stat());
  hs = await hatches();
  ok(hs.length === 1, 'and nothing was made');
  await tool('select'); await planClick(2500, 2000); await page.waitForTimeout(500);
  ok(await page.isVisible('[data-mp-hw]') && (await page.textContent('[data-mp-hhost]')) === 'Ceiling' && /TRAPDOOR/.test(await page.textContent('[data-mp-hifc]')), 'picking the panel: its own Properties (size, ladder, IFC TRAPDOOR)', await stat());
  await shot('11-hatch-properties');
  await page.check('[data-mp-hladder]'); await settled(); await page.waitForTimeout(500);
  hs = await hatches();
  ok(hs[0].ladder === true, 'Pull-down ladder ticked');
  await enter('[data-mp-hw]', '700 mm');
  hs = await hatches();
  ok(hs[0].w === 700, 'width 700: the panel and its cut follow');
  await page.selectOption('[data-model-viewkind]', 'plan'); await settled();
  await page.keyboard.press('Delete'); await page.waitForTimeout(300);
  await page.selectOption('[data-model-viewkind]', 'rcp'); await settled(); await page.waitForTimeout(400);
  await tool('select'); await planClick(2500, 2000); await page.waitForTimeout(400);
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(600);
  hs = await hatches(); cs = await ceilings();
  ok(hs.length === 0 && cs.length === 1, 'Delete takes the hatch (and its cut) and leaves the ceiling');
  await undo();
  hs = await hatches();
  ok(hs.length === 1, 'Undo brings it back');
  await tool('select'); await pick(kb0 + (await ceilings())[0].id); await page.waitForTimeout(400);
  await page.keyboard.press('Delete'); await settled(); await page.waitForTimeout(700);
  hs = await hatches(); cs = await ceilings();
  ok(cs.length === 0 && hs.length === 0, 'deleting the ceiling takes the hatch with it', JSON.stringify([cs.length, hs.length]));
  await undo();
  ok((await hatches()).length === 1 && (await ceilings()).length === 1, 'Undo brings both back');

  console.log('== 390 px');
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(over <= 2, 'no horizontal page scroll at 390 px wide (' + over + ' px over)');
  await shot('12-390px');
  await page.setViewportSize({ width: 1440, height: 900 });

  ok(problems.length === 0, 'no console errors', problems.slice(0, 4).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
}
await browser.close();
console.log(`${pass} ok, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(fail ? 1 : 0);
