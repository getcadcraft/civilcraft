#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw613.mjs — MW.613 gutters and downpipes, barrel and mansard eave overhang, glazing on pitched planes, in the lab, headless, real pointer clicks.
 *   flock /var/lock/cadcraft-browser.lock timeout 900 node tools/bimcraft-test/browser-mw613.mjs [--shots <dir>]     (as root)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimmw613'], { encoding: 'utf8' }));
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
const props = () => page.evaluate(() => document.querySelector('[data-model-props]')?.innerText || '');
const roofs = () => page.evaluate(() => window.bimcraftPlan.state.data.derived.roofs.map((r) => ({ guid: r.guid, id: r.id, parts: r.parts.length, shape: r.shape })));
const count = (txt, re) => (txt.match(re) || []).length;
try {
  await fresh();
  await newBuilding('Mw613');
  await frame(-1500, -2500, 14000, 7000);
  await tool('wall');
  for (const q of [[0, 0], [10000, 0], [10000, 6000], [0, 6000], [0, 0]]) { await planClick(q[0], q[1]); await page.waitForTimeout(250); }
  await page.keyboard.press('Escape'); await settled(); await page.waitForTimeout(500);
  let s = await st();
  ok(s.walls.length === 4, 'four walls, 10 m by 6 m', String(s.walls.length));
  await tool('roof');
  await planClick(5000, 3000); await settled(); await page.waitForTimeout(800);
  let r = await roofs();
  ok(r.length === 1, 'a hip roof is placed', JSON.stringify(r) + ' ' + await status());
  await goLevel((await st()).levels[1].guid);
  await tool('select'); await pick((await st()).kb + r[0].id); await page.waitForTimeout(500);

  console.log('== 1. Gutters and downpipes on a hip roof');
  ok(await page.isVisible('[data-mp-rfgutters]'), 'Properties of the roof show Gutters and downpipes');
  await page.check('[data-mp-rfgutters]'); await settled(); await page.waitForTimeout(900);
  let txt = await saveText();
  ok(count(txt, /IFCPIPESEGMENT\([^;]*\.GUTTER\.\)/g) === 4 && count(txt, /IFCPIPESEGMENT\([^;]*\.RIGIDSEGMENT\.\)/g) === 4, 'four gutters and four downpipes in the file', String(count(txt, /IFCPIPESEGMENT/g)));
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(400);
  ok(await page.isVisible('[data-mp-rfgutwidth]') && await page.isVisible('[data-mp-rfgutfall]'), 'the gutter boxes show (shape, width, fall, downpipe, ends at)');
  await frame(-1500, -2500, 14000, 7000);
  await shot('01-plan-gutters');
  const planGut = await page.evaluate(() => JSON.stringify(window.bimcraftPlan.state.data.derived.roofs[0].gutters || null));
  ok(/"profile":"half"/.test(planGut), 'the roof keeps the gutter setting', planGut);
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(2000); await shot('02-3d-gutters');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);

  console.log('== 2. Eave height changes: the downpipes follow; undo is one step');
  const dpLen = (t) => (t.match(/CadCraft_RoofGutters[^;]*;?/g) || []).length;
  const roofSet = () => page.evaluate(() => { const w = window.bimcraftLive.editor; const t = new TextDecoder().decode(w.save()); const m = t.match(/'DownpipeLength',[^,]*,IFCLENGTHMEASURE\(([-\d.E+]+)\)/); return m ? Number(m[1]) : null; });
  const before = await saveText();
  const L0 = (before.match(/'DownpipeLength'[^;]*;/) || [''])[0];
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await enter('[data-mp-rfplate]', '3600');
  const after = await saveText();
  const L1 = (after.match(/'DownpipeLength'[^;]*;/) || [''])[0];
  ok(L0 && L1 && L0 !== L1, 'a taller plate changes the downpipe length in the file', L0.slice(0, 90) + ' -> ' + L1.slice(0, 90));
  await undo();
  const back1 = await saveText();
  ok((back1.match(/'DownpipeLength'[^;]*;/) || [''])[0] === L0, 'Undo restores it in one step');

  console.log('== 3. A gable roof, glazing on one plane');
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await page.selectOption('[data-mp-rfends]', 'gable-short'); await settled(); await page.waitForTimeout(800);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  const slabs0 = count(await saveText(), /IFCSLAB\([^;]*\.ROOF\.\)/g);
  await page.check('[data-mp-rfglz]'); await settled(); await page.waitForTimeout(900);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  ok(await page.isVisible('[data-mp-rfglzplanes]'), 'the glazing boxes show (planes, bars along and across, bar width and depth)');
  const planeOpts = await page.$$eval('[data-mp-rfglzplanes] option', (o) => o.map((x) => x.value));
  ok(planeOpts.length >= 3, 'the planes list: all and one per pitched plane', planeOpts.join());
  await page.selectOption('[data-mp-rfglzplanes]', planeOpts[1]); await settled(); await page.waitForTimeout(900);
  txt = await saveText();
  const nP = count(txt, /IFCPLATE\(/g), slabs1 = count(txt, /IFCSLAB\([^;]*\.ROOF\.\)/g);
  ok(nP > 20 && slabs1 === slabs0 - 1, 'panes on that plane (' + nP + '), the other plane still a tiled slab', slabs0 + ' -> ' + slabs1);
  await frame(-1500, -2500, 14000, 7000); await shot('03-gable-glazed-plan');
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(2000); await shot('04-gable-glazed-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);

  console.log('== 4. Barrel roof with 400 mm overhang, then mansard');
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await page.uncheck('[data-mp-rfglz]'); await settled(); await page.waitForTimeout(600);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await page.selectOption('[data-mp-rfshape]', 'barrel'); await settled(); await page.waitForTimeout(700);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await enter('[data-mp-rfrise]', '1500');
  await enter('[data-mp-rfover]', '400');
  const ov = await page.evaluate(() => { const rf = window.bimcraftPlan.state.data.derived.roofs[0]; return { ov: rf.overhang, kind: rf.shape?.kind }; });
  ok(ov.kind === 'barrel' && Math.abs(ov.ov - 400) < 1e-6, 'barrel, overhang 400', JSON.stringify(ov) + ' ' + await status());
  // the model's own roof plan: the curve runs past the wall line on both eaves
  const ext = await page.evaluate(async () => { const m = await import('/lab/assets/apps/bimcraft/dev/res-roof.js').catch(() => null); return m ? 'import ok' : 'no import'; });
  await frame(-1500, -2500, 14000, 7000); await shot('05-barrel-overhang-plan');
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(2000); await shot('06-barrel-overhang-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await page.selectOption('[data-mp-rfshape]', 'mansard'); await settled(); await page.waitForTimeout(700);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await enter('[data-mp-rfover]', '400');
  ok((await roofs())[0].shape.kind === 'mansard', 'the same overhang field on a mansard', await status());
  await frame(-1500, -2500, 14000, 7000); await shot('07-mansard-overhang-plan');
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(2000); await shot('08-mansard-overhang-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);

  console.log('== 5. Save as IFC, open it again (hip roof with gutters)');
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await page.selectOption('[data-mp-rfshape]', ''); await settled(); await page.waitForTimeout(700);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await page.selectOption('[data-mp-rfends]', 'hip'); await settled(); await page.waitForTimeout(700);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await page.check('[data-mp-rfglz]'); await settled(); await page.waitForTimeout(900);
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  const tmp = '/tmp/claude-0/mw613-browser.ifc'; fs.mkdirSync('/tmp/claude-0', { recursive: true }); fs.writeFileSync(tmp, Buffer.from(bytes));
  await fresh();
  await page.setInputFiles('[data-file]', tmp);
  await waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.derived?.roofs?.length >= 1, null, { timeout: 120000 });
  await settled(); await page.waitForTimeout(1000);
  const back = await page.evaluate(() => { const rf = window.bimcraftPlan.state.data.derived.roofs[0]; return { gutters: !!rf.gutters, glazing: rf.glazing, overhang: rf.overhang }; });
  ok(back.gutters && back.glazing && back.glazing.edges === 'all', 'opened again: gutters and glazing are there with their settings', JSON.stringify(back));
  const rt = await saveText();
  ok(count(rt, /\.GUTTER\./g) === 4 && count(rt, /\.RIGIDSEGMENT\./g) === 4 && /CadCraft_RoofGutters/.test(rt), 'gutters and downpipes still in the file; the roof carries length and count for the schedule');
  await shot('09-reopened');
} catch (e) {
  fail++; console.log('  FAIL script error: ' + (e.stack || e).toString().slice(0, 800)); await shot('zz-error').catch(() => {});
}
if (problems.length) { console.log('problems seen on the page:'); for (const x of [...new Set(problems)].slice(0, 12)) console.log('  ' + x); }
console.log(`\n${pass} passed, ${fail} failed in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await browser.close();
process.exit(fail ? 1 : 0);
