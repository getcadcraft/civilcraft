#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw108-beam-block.mjs — MW.108 in the real page, /lab, headless: a floor drawn 5.00 x 4.00 m set to Beam and block (counts, direction 90 degrees,
 * a catalogue file with a bad row, beam lines and arrow in the plan, save text), a stair opening that cuts three beams,
 * a floor placed by the Floor tool as beam and block, and sections across and along its beams.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/bimcraft-test/browser-mw108-beam-block.mjs [--shots <dir>]     (as root)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimmw108'], { encoding: 'utf8' }));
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

const num = (s) => Number(String(s).replace(/[^0-9.]/g, ''));
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const t0 = Date.now();
try {
  await fresh();
  await newBuilding('MW108', 1);
  await frame(-1500, -1500, 7000, 5500);

  console.log('== a floor 5.00 x 4.00 m by outline');
  await tool('drawfloor');
  await draw(rect(0, 0, 5000, 4000));
  await tool('select');
  let s = await st();
  ok(s.floors.length === 1 && near(s.floors[0].area, 20e6, 5), 'one drawn floor of 20.00 m2', JSON.stringify(s.floors.map((f) => f.area)));
  const kb = s.kb, fid = s.floors[0].id;
  await pick(kb + fid); await page.waitForTimeout(500);
  const opts = await page.$$eval('[data-mp-flcons] option', (o) => o.map((x) => x.textContent));
  ok(opts.join('|') === 'Concrete slab|Framed: joists|Beam and block', 'Construction offers Beam and block', opts.join('|'));

  console.log('== Step 1: Beam and block with the starting figures');
  await page.selectOption('[data-mp-flcons]', 'beamblock'); await settled(); await page.waitForTimeout(600);
  await pick(kb + fid); await page.waitForTimeout(500);
  await shot('1-beamblock-props');
  const dir0 = await page.inputValue('[data-mp-bbdir]');
  ok(Number(dir0) === 90, 'beams run the 4.00 m way (90 degrees)', dir0);
  const cnt = await txt('[data-mp-bbcount]'), lens = await txt('[data-mp-bblengths]'), blk = await txt('[data-mp-bbblocks]'), top = await txt('[data-mp-bbtopvol]'), wt = await txt('[data-mp-bbweight]');
  console.log('   read-outs:', JSON.stringify({ cnt, lens, blk, top, wt }));
  ok(/^9 beams/.test(cnt), '9 beams (centres 565 apart, first at 62.5 from the edge)', cnt);
  ok(/^9 × 4\.2/.test(lens) || /^9 × 4200/.test(lens), 'each ordered at 4.20 m', lens);
  ok(/144 whole, 27 cut/.test(blk), 'blocks: 144 whole, 27 cut (8 bays of 18 + 1, and the edge strip 19 cut)', blk);
  ok(num(top) === 1, 'topping 1.000 m3', top);
  ok(/ours|maker/i.test(await txt('[data-mp-bbnote]')) && /does not check span, load or deflection/.test(await txt('[data-mp-bbnote]')), 'the window says: ours, not from a maker; no check of span, load or deflection', await txt('[data-mp-bbnote]'));
  const th = await page.evaluate(() => Math.round(window.bimcraftFloors.state.floors[0].thickness));
  ok(th === 200, 'the floor thickness is set from the settings: 200', th);

  console.log('== Step 7: the plan shows beam lines and the span arrow');
  const sym = await page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((x) => x.beamblock).map((x) => ({ thin: x.thin.length, lines: x.lines.length, v: x.thin.every((l) => Math.abs(l[0] - l[2]) < 1 && Math.abs(Math.abs(l[1] - l[3]) - 4000) < 1) })));
  ok(sym.length === 1 && sym[0].thin === 9 && sym[0].lines === 3 && sym[0].v, 'nine beam lines 4000 long, running north-south, and an arrow', JSON.stringify(sym));
  await shot('2-plan-beams');

  console.log('== Step 5: a stair opening across three beams');
  await page.click('[data-mp-fladdhole]').catch(async () => { await page.getByRole('button', { name: /Add an opening/ }).click(); });
  await draw(rect(900, 1500, 2300, 2500));
  await tool('select'); await pick(kb + fid); await page.waitForTimeout(500);
  const hc = await txt('[data-mp-bbcount]'), hl = await txt('[data-mp-bblengths]'), hb = await txt('[data-mp-bbblocks]'), hv = await txt('[data-mp-bbtopvol]');
  console.log('   read-outs:', JSON.stringify({ hc, hl, hb, hv }));
  ok(/^12 beams/.test(hc) && /^6 × [^,]*1[.,]?7/.test(hl) && /6 × [^,]*4[.,]?2/.test(hl), 'three beams are cut in two: 12 pieces, 6 to order at 1.70 m and 6 at 4.20 m', [hc, hl]);
  ok(hb !== blk && num(hv) < 1, 'blocks and topping follow the opening', [hb, hv]);
  ok(await page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((x) => x.beamblock)[0].thin.length) === 12, 'the plan draws the 12 pieces');
  await shot('2b-stair-opening');
  await undo(); await pick(kb + fid); await page.waitForTimeout(400);
  ok(/^9 beams/.test(await txt('[data-mp-bbcount]')), 'undo: 9 beams again', await txt('[data-mp-bbcount]'));

  console.log('== Step 4: direction 0 (the 5.00 m way)');
  await page.fill('[data-mp-bbdir]', '0'); await page.press('[data-mp-bbdir]', 'Enter'); await settled(); await page.waitForTimeout(500);
  await pick(kb + fid); await page.waitForTimeout(400);
  const cnt4 = await txt('[data-mp-bbcount]'), len4 = await txt('[data-mp-bblengths]'), blk4 = await txt('[data-mp-bbblocks]');
  console.log('   read-outs:', JSON.stringify({ cnt4, len4, blk4 }));
  ok(/^7 beams/.test(cnt4) && /7 × 5\.2|7 × 5200/.test(len4), 'beams run the 5.00 m way: 7 beams, ordered at 5.20 m', [cnt4, len4]);
  ok(blk4 !== blk, 'the block counts change', blk4);
  await shot('3-direction-0');
  await page.fill('[data-mp-bbdir]', '90'); await page.press('[data-mp-bbdir]', 'Enter'); await settled(); await page.waitForTimeout(500);
  await pick(kb + fid); await page.waitForTimeout(400);

  console.log('== Step 6: a catalogue of three rows, then one with a bad row');
  const csv3 = 'name,beamWidth,beamDepth,blockLength,blockWidth,blockDepth,maxSpan\nA,100,150,440,215,100,4500\nB,125,175,440,215,140,3500\nC,150,200,500,215,140,6000\n';
  await page.setInputFiles('[data-mp-bbfile]', { name: 'cat.csv', mimeType: 'text/csv', buffer: Buffer.from(csv3) }); await settled(); await page.waitForTimeout(800);
  await pick(kb + fid); await page.waitForTimeout(500);
  const picks = await page.$$eval('[data-mp-bbcat] option', (o) => o.map((x) => x.textContent));
  ok(picks.length === 4 && /^B/.test(picks[2]), 'the catalogue shows 3 rows to pick', picks.join('|'));
  await page.selectOption('[data-mp-bbcat]', '1'); await settled(); await page.waitForTimeout(600);
  await pick(kb + fid); await page.waitForTimeout(500);
  ok(num(await page.inputValue('[data-mp-bb-beamDepth]')) === 175 && num(await page.inputValue('[data-mp-bb-blockDepth]')) === 140, 'row B: beam depth 175, block depth 140', await page.inputValue('[data-mp-bb-beamDepth]'));
  const th2 = await page.evaluate(() => Math.round(window.bimcraftFloors.state.floors[0].thickness));
  ok(th2 === 225, 'the floor thickness follows: 50 + 175 = 225', th2);
  const span = await txt('[data-mp-bbspan]');
  ok(/9 beams are longer than 3\.5|9 beams are longer than 3500/.test(span || ''), 'every beam (4.00 m) is over the 3.50 m span of row B: flagged', span);
  await shot('4-catalogue-row-b');
  const bad = csv3.replace('B,125,175,440,215,140,3500', 'B,125,xx,440,215,140,3500');
  await page.setInputFiles('[data-mp-bbfile]', { name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from(bad) }); await settled(); await page.waitForTimeout(800);
  await pick(kb + fid); await page.waitForTimeout(500);
  const msg = (await txt('[data-mp-bbcatmsg]')) || '';
  ok(/2 rows loaded/.test(msg) && /Line 3 /.test(msg), 'a file with a bad row loads the good rows and names the line', msg);

  console.log('== save: the pset in the file');
  const ifc = await saveText();
  ok(/CadCraft_FloorFrame/.test(ifc) && /beamblock/.test(ifc) && /BlocksWhole/.test(ifc) && /ToppingVolume/.test(ifc), 'the saved file carries Construction beamblock and the counted figures');

  console.log('== a framed floor beside it is unchanged');
  await pick(kb + fid); await page.waitForTimeout(300);
  await page.selectOption('[data-mp-flcons]', 'framed'); await settled(); await page.waitForTimeout(600);
  await pick(kb + fid); await page.waitForTimeout(400);
  ok(/^\d+ joists, /.test(await txt('[data-mp-ffcount]')), 'switching to Framed shows joists as before', await txt('[data-mp-ffcount]'));
  await page.selectOption('[data-mp-flcons]', 'slab'); await settled(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.bimcraftFloors.state.floors[0].frame === null), 'and back to a slab: no frame');
  console.log('== the Floor tool: Construction Beam and block, in a room 5.00 x 4.00 m');
  await fresh();
  await newBuilding('MW108room', 1);
  await frame(-2000, -2000, 8000, 6000);
  await tool('wall');
  await page.selectOption('[data-model-wallref]', 'outside');   // the clicked corners are the room's own faces
  for (const q of [...rect(0, 0, 5000, 4000), [0, 0]]) await planClick(q[0], q[1]);
  await page.keyboard.press('Escape'); await settled(); await page.waitForTimeout(700);
  const walls0 = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => [w.a, w.b].map((p) => p.map(Math.round))));
  console.log('   walls:', JSON.stringify(walls0));
  ok((await st()).rooms === 1, 'four walls: one room');
  await tool('floor');
  const topts = await page.$$eval('[data-model-flcons] option', (o) => o.map((x) => x.textContent));
  ok(topts.join('|') === 'Concrete slab|Framed: joists|Beam and block', 'the Floor tool offers the same three constructions', topts.join('|'));
  await page.selectOption('[data-model-flcons]', 'beamblock'); await page.waitForTimeout(250);
  const tbox = await page.evaluate(() => { const i = document.querySelector('[data-model-flthick]'); return { v: i.value, off: i.disabled }; });
  ok(num(tbox.v) === 200 && tbox.off, 'the thickness box shows 200 and is not typed in', JSON.stringify(tbox));
  await shot('5-floor-tool');
  await planClick(2500, 2000); await settled(); await page.waitForTimeout(800);
  await tool('floor');
  await page.selectOption('[data-model-flcons]', 'slab'); await page.waitForTimeout(250);
  ok(!(await page.isDisabled('[data-model-flthick]')), 'a slab: the thickness is typed again');
  await tool('select');
  const df = await page.evaluate(() => window.bimcraftPlan.state.data.derived.floors.map((f) => ({ id: f.id, t: Math.round(f.thickness), kind: f.kind, c: f.frame?.construction, d: f.frame?.direction })));
  ok(df.length === 1 && df[0].c === 'beamblock' && df[0].t === 200 && df[0].d === 90 && df[0].kind === 'concrete', 'a floor drawn as beam and block from the start', JSON.stringify(df));
  const s2 = await st();
  await pick(s2.kb + df[0].id); await page.waitForTimeout(600);
  const rc = await txt('[data-mp-bbcount]'), rl = await txt('[data-mp-bblengths]'), rb = await txt('[data-mp-bbblocks]'), rv = await txt('[data-mp-bbtopvol]');
  console.log('   read-outs:', JSON.stringify({ rc, rl, rb, rv }));
  ok(/^9 beams/.test(rc) && /^9 × (4\.2|4200)/.test(rl) && /144 whole, 27 cut/.test(rb) && num(rv) === 1, 'the same 9 beams and counts', [rc, rl, rb, rv]);

  console.log('== sections across and along the beams');
  await tool('section'); await planClick(-1200, 2000); await planClick(6200, 2000); await settled(); await page.waitForTimeout(800);
  await tool('section'); await planClick(2200, -1200); await planClick(2200, 5200); await settled(); await page.waitForTimeout(800);
  await tool('select');
  const views = await page.evaluate(() => { const l0 = (c) => [c.loops[0][0][1], c.loops[0][2][1]]; return window.bimcraftRes.api.ask('sheetInput').sections.map((s) => ({ title: s.title, parts: (s.view.cuts || []).filter((c) => c.part).map((c) => ({ part: c.part, n: c.loops.length, w: c.loops.map((l) => Math.round(l[1][0] - l[0][0])), mid: c.loops.map((l) => Math.round((l[0][0] + l[1][0]) / 2)), y: [Math.round(l0(c)[0]), Math.round(l0(c)[1])], hatch: c.layers[0].hatch.length })) })); });
  console.log('   section cut parts:', JSON.stringify(views));
  ok(views.length === 2, 'two section views', views.length);
  const by = (v, n) => v.parts.find((p) => p.part === n);
  const A1 = views[0], B1 = views[1];
  const gaps = (by(A1, 'beam')?.mid || []).slice().sort((a, b) => a - b).map((m, i, a) => (i ? m - a[i - 1] : null)).slice(1);
  ok(by(A1, 'beam')?.n === 9 && by(A1, 'beam').w.every((w) => w === 125) && gaps.every((g) => Math.abs(g - 565) <= 1), 'across: 9 beam outlines, 125 wide, at 565 centres', JSON.stringify([by(A1, 'beam'), gaps]));
  ok(by(A1, 'block')?.n === 9 && by(A1, 'block').w.filter((w) => w === 440).length === 8, 'across: blocks between them (8 of 440 and the cut one at the edge)', JSON.stringify(by(A1, 'block')?.w));
  ok(by(A1, 'topping')?.n === 1 && by(A1, 'topping').w[0] === 5000 && by(A1, 'topping').y[0] === by(A1, 'beam').y[1] && by(A1, 'topping').y[1] - by(A1, 'topping').y[0] === 50, 'across: the topping above, 50 deep', JSON.stringify(by(A1, 'topping')));
  const band = B1.parts.filter((p) => p.part === 'beam' || p.part === 'block');
  ok(band.length === 1 && band[0].n === 1 && band[0].w[0] === 4000, 'along: the topping and one band', JSON.stringify(band));
  await page.click('[data-res-sheetsopen]').catch(async () => { await openTools(); await page.click('[data-res-sheetsopen]'); });
  await page.waitForSelector('[data-res-sheets-dlg][open] [data-res-shview] svg', { timeout: 60000 });
  const tabs = await page.$$eval('[data-res-shlist] button', (b) => b.map((x) => x.textContent));
  const si2 = tabs.findIndex((x) => /section/i.test(x));
  ok(si2 >= 0, 'the set has a sections sheet', tabs.join('|'));
  if (si2 >= 0) {
    await page.locator('[data-res-shlist] button').nth(si2).click(); await page.waitForTimeout(600);
    await shot('6-sections-sheet');
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'sections-sheet.svg'), await page.$eval('[data-res-shview]', (e) => e.innerHTML));
  }
  await page.click('[data-res-shclose]').catch(() => {});

  const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|429)/.test(p));
  ok(real.length === 0, 'no console errors', real.slice(0, 4).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e)); await shot('error');
}
await browser.close();
console.log(`${pass} ok, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(fail ? 1 : 0);
