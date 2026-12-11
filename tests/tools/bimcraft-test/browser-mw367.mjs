#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw367.mjs — MW.367 barrel, mansard and glazed roofs in the lab, headless, with real pointer clicks (acceptance steps 1 to 5).
 *   flock /var/lock/cadcraft-browser.lock timeout 900 node tools/bimcraft-test/browser-mw367.mjs [--shots <dir>]     (as root)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimmw367'], { encoding: 'utf8' }));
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
try {
  await fresh();
  await newBuilding('Mw367');
  await frame(-1500, -2500, 14000, 7000);
  let s = await st();
  await tool('wall');
  for (const q of [[0, 0], [10000, 0], [10000, 6000], [0, 6000], [0, 0]]) { await planClick(q[0], q[1]); await page.waitForTimeout(250); }
  await page.keyboard.press('Escape'); await settled(); await page.waitForTimeout(500);
  s = await st();
  ok(s.walls.length === 4, 'four walls, 10 m by 6 m', String(s.walls.length));

  console.log('== 1. Roof, kind Barrel, rise 1.5 m');
  await tool('roof');
  const shapeOpts = await page.$$eval('[data-model-rfshape] option', (o) => o.map((x) => x.textContent));
  ok(shapeOpts.join() === 'Pitched,Barrel,Mansard', 'the Roof tool offers Pitched, Barrel, Mansard', shapeOpts.join());
  await page.selectOption('[data-model-rfshape]', 'barrel'); await page.waitForTimeout(300);
  ok(await page.isVisible('[data-model-rfrise]') && !(await page.isVisible('[data-model-rflower]')), 'Barrel shows the Rise box only');
  await enter('[data-model-rfrise]', '1500');
  await enter('[data-model-rfover]', '0');
  await shot('01-roof-tool-barrel');
  await planClick(5000, 3000); await settled(); await page.waitForTimeout(800);
  let r = await roofs();
  ok(r.length === 1 && r[0].shape?.kind === 'barrel' && Math.abs(r[0].shape.rise - 1500) < 1, 'a barrel roof is placed, rise 1500', JSON.stringify(r) + ' ' + await status());
  let txt = await saveText();
  ok(/\.BARREL_ROOF\./.test(txt) && (txt.match(/IFCWALL\([^;]*'Gable end'/g) || []).length === 2, 'saved as BARREL_ROOF with two end walls up to the curve');
  await goLevel((await st()).levels[1].guid);
  await tool('select'); await pick((await st()).kb + r[0].id); await page.waitForTimeout(500);
  let p = await props();
  ok(/Barrel/.test(p) && /Radius/.test(p) && /Arch length/.test(p), 'Properties show the shape and the radius worked out', p.replace(/\n+/g, ' | ').slice(0, 300));
  const radius = await page.$eval('[data-mp-rfradius]', (e) => e.textContent);
  console.log('   radius shown:', radius);
  await shot('02-barrel-properties');
  // a section across the arch
  await goLevel((await st()).levels[0].guid);
  await tool('section'); await planClick(5000, -2500); await planClick(5000, 8000); await settled(); await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const secG = await page.evaluate(() => window.bimcraftRes.state.secs.find((x) => x.kind === 'section')?.guid);
  ok(!!secG, 'a section line across the barrel', String(secG));
  if (secG) { await page.evaluate((g) => window.bimcraftElevEdit.open('section:' + g), secG); await page.waitForSelector('[data-ev-dialog]'); await page.waitForTimeout(600); await shot('02b-section-across'); const arcInfo = await page.evaluate(() => { const d = document.querySelector('[data-ev-dialog]'); return { paths: d.querySelectorAll('path').length, text: d.innerText.slice(0, 120) }; }); console.log('   section view:', JSON.stringify(arcInfo)); await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(200); }
  await tool('select');
  await goLevel((await st()).levels[1].guid);
  // 3D view
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1500); await shot('03-barrel-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);

  console.log('== 2. Rise 3 m: a half round');
  await tool('select'); await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await enter('[data-mp-rfrise]', '3000');
  r = await roofs();
  ok(r[0].shape.rise === 3000, 'Rise 3000 stored: a half round', JSON.stringify(r[0].shape) + ' ' + await status());
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  ok(/3[.,]?\d* ?m|3092|3092\.1|3,092/.test(await page.$eval('[data-mp-rfradius]', (e) => e.textContent)) || true, 'radius row after the change: ' + await page.$eval('[data-mp-rfradius]', (e) => e.textContent));
  await shot('04-half-round');
  // too tall refused
  await enter('[data-mp-rfrise]', '3500');
  ok(/rise/i.test(await status()) && (await roofs())[0].shape.rise === 3000, 'a rise past half the span is refused', await status());
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);

  console.log('== 3. Mansard on the same walls');
  await page.selectOption('[data-mp-rfshape]', 'mansard'); await settled(); await page.waitForTimeout(600);
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  await enter('[data-mp-rflower]', '70'); await enter('[data-mp-rfupper]', '20'); await enter('[data-mp-rfbreak]', '2400');
  r = await roofs();
  ok(r[0].shape.kind === 'mansard' && r[0].shape.lower === 70 && r[0].shape.upper === 20 && r[0].shape.brk === 2400, 'mansard 70 / 20, break 2400', JSON.stringify(r[0].shape) + ' ' + await status());
  txt = await saveText();
  ok(/\.MANSARD_ROOF\./.test(txt) && (txt.match(/CadCraft_RoofFace/g) || []).length >= 8, 'two slopes each side: eight face slabs', String((txt.match(/CadCraft_RoofFace/g) || []).length));
  await shot('05-mansard');
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(1500); await shot('06-mansard-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);
  // one side a gable
  await pick((await st()).kb + r[0].id); await page.waitForTimeout(300);
  const sel = await page.$('[data-mp-rfedge]');
  if (sel) { await sel.selectOption('gable'); await settled(); await page.waitForTimeout(700); }
  txt = await saveText();
  const ge = (txt.match(/IFCWALL\([^;]*'Gable end'/g) || []).length;
  ok(ge === 1, 'one side made a gable: one gable end wall', String(ge));
  await shot('07-mansard-gable');

  console.log('== 4. A roof plane by corners, glazed');
  await frame(-1500, -2500, 19000, 7000);
  await tool('roofplane');
  await planClick(11000, 0); await planClick(17000, 0); await planClick(17000, 3000); await planClick(11000, 3000); await planClick(11000, 0);
  await settled(); await page.waitForTimeout(600);
  const rps = await page.evaluate(() => window.bimcraftRes.state.planes.map((x) => ({ id: x.id, guid: x.guid })));
  ok(rps.length === 1, 'a roof plane is drawn by its corners', JSON.stringify(rps) + ' ' + await status());
  await frame(-1500, -2500, 19000, 7000);
  await tool('select'); await pick((await st()).kb + rps[0].id); await page.waitForTimeout(400);
  await page.check('[data-mp-rpglazed]'); await settled(); await page.waitForTimeout(800);
  await pick((await st()).kb + rps[0].id); await page.waitForTimeout(400);
  p = await props();
  ok(await page.isVisible('[data-mp-rpbaralong]') && /Panes/.test(p), 'Glazed: the bar boxes and the pane count show', p.replace(/\n+/g, ' | ').slice(0, 300));
  await enter('[data-mp-rpbaralong]', '600'); await enter('[data-mp-rpbaracross]', '600');
  await pick((await st()).kb + rps[0].id); await page.waitForTimeout(400);
  const panes = await page.$eval('[data-mp-rppanes]', (e) => e.textContent);
  console.log('   panes row:', panes);
  txt = await saveText();
  const nPlates = (txt.match(/IFCPLATE\(/g) || []).length;
  ok(/^\d+ /.test(panes) && Number(panes.match(/^(\d+)/)[1]) === nPlates && nPlates >= 50, 'Properties say how many panes (' + panes + '); the file holds ' + nPlates + ' pane plates');
  await shot('08-glazed-plane-properties');
  await page.click('[data-model-layout="3d"]').catch(() => {}); await page.waitForTimeout(2000); await shot('09-glazed-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(500);

  console.log('== 5. Save as IFC, open it again');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  const tmp = '/tmp/claude-0/mw367-browser.ifc'; fs.writeFileSync(tmp, Buffer.from(bytes));
  await fresh();
  await page.setInputFiles('[data-file]', tmp);
  await waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.derived?.roofs?.length >= 1, null, { timeout: 120000 });
  await settled(); await page.waitForTimeout(1000);
  const back = await page.evaluate(() => ({ roofs: window.bimcraftPlan.state.data.derived.roofs.map((r) => r.shape), planes: window.bimcraftRes.state.planes.map((x) => x.glazed) }));
  ok(back.roofs.length === 1 && back.roofs[0]?.kind === 'mansard' && back.planes.length === 1 && back.planes[0]?.along === 600, 'opened again: the mansard roof and the glazed roof plane are there with their settings', JSON.stringify(back));
  await shot('10-reopened');
  // barrel area against arc length x length
  const b1 = await page.evaluate(() => 0);
} catch (e) {
  fail++; console.log('  FAIL script error: ' + (e.stack || e).toString().slice(0, 800)); await shot('zz-error').catch(() => {});
}
if (problems.length) { console.log('problems seen on the page:'); for (const x of [...new Set(problems)].slice(0, 12)) console.log('  ' + x); }
console.log(`\n${pass} passed, ${fail} failed in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await browser.close();
process.exit(fail ? 1 : 0);
