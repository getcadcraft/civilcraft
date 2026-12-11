#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-beam-arc.mjs — MW.419 curved beams in the real page, /lab, headless: the Beam tool's Arc choice (start, end, a point on the arc),
 * the plan outline, the 3D body, Properties (radius), the beams schedule (length along the arc), undo, the saved IFC and its reopening.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 280 node tools/bimcraft-test/browser-beam-arc.mjs [--shots <dir>]      run as root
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
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimbeamarc'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const frame = async (x0, y0, x1, y1) => { await page.evaluate((b) => { const pv = window.bimcraftPlan.view; pv.fit(b); pv.render(); }, { x0, y0, x1, y1 }); await page.waitForTimeout(200); };
const tool = async (name, menu = 'data-res-tools') => { if (!(await page.isVisible(`[data-mtool="${name}"]`))) await page.click(`[${menu}] > summary`); await page.click(`[data-mtool="${name}"]`); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };
const st = () => page.evaluate(() => { const R = window.bimcraftStructure.state; const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k]])); return {
  beams: R.beams.map((b) => pick(b, ['id', 'guid', 'a', 'b', 'len', 'shape', 'section', 'material', 'top', 'typeName', 'width', 'depth'])),
  foots: R.foots.map((f) => pick(f, ['id', 'guid', 'at', 'kind', 'width', 'length', 'thickness', 'top', 'piles', 'typeName'])),
  piles: R.piles.map((p) => pick(p, ['id', 'guid', 'at', 'diameter', 'length', 'top', 'kind', 'cap'])),
  cols: R.cols.map((c) => pick(c, ['id', 'guid', 'at', 'shape', 'section', 'material', 'baseOffset', 'h', 'typeName'])) }; });
const select = async (ids) => { await page.click('[data-mtool="select"]'); await settled(); await page.evaluate((ids) => { const api = window.bimcraftStructure.api; api.host.select(ids.map((id) => api.kb() + id)); }, ids); await page.waitForTimeout(250); };
const ifcText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftStructure.api.ed().save()));
const sched = async (kind) => { await page.selectOption('[data-msched-kind]', kind); await page.waitForTimeout(200); return page.$$eval('[data-msched] tbody tr', (trs) => trs.map((tr) => [...tr.children].map((td) => td.textContent))); };
const drawnKeys = () => page.evaluate(() => { const api = window.bimcraftStructure.api, v = api.host.viewer(); return [...(v?.allKeys?.() || [])].map((k) => k - api.kb()); });
const undo = async () => { await page.evaluate(() => window.bimcraftStructure.api.ed().undo && document.querySelector('[data-edit-undo], [data-undo]')?.click()); await settled(); };

try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Curved beam'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await frame(-2000, -2000, 10000, 4000);
  console.log('== the Arc choice');
  await tool('beam');
  ok((await page.$eval('[data-beam-shape]', (s) => [...s.options].map((o) => o.value).join())) === 'line,arc', 'the Beam tool has a Straight / Arc choice');
  await setField('[data-beam-width]', '300 mm'); await setField('[data-beam-depth]', '500 mm');
  await page.selectOption('[data-beam-shape]', 'arc'); await page.waitForTimeout(150);
  await planClick(0, 0); await planClick(6000, 0);
  ok(/passes through/.test(await page.textContent('[data-model-hint]')), 'after the end the hint asks for a point the beam passes through');
  const [hx, hy] = await at(3000, 1000); await page.mouse.move(hx, hy, { steps: 3 }); await page.waitForTimeout(200);
  const ov = await page.evaluate(() => window.bimcraftStructure.state.hover);
  ok(ov && Math.abs(ov[1] - 1000) < 60, 'the preview follows the pointer', ov);
  await shot('01-preview');
  await page.mouse.click(hx, hy); await settled();
  let S = await st();
  const bu = await page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => ({ id: b.id, guid: b.guid, bulge: b.bulge, len: b.len, chord: b.chord })));
  ok(bu.length === 1 && Math.abs(bu[0].bulge) > 0.1 && Math.abs(bu[0].len - 6430) < 30 && Math.abs(bu[0].chord - 6000) < 1, 'one curved beam, length along the arc about 6430 mm', bu);
  const sym = await page.evaluate(() => { const api = window.bimcraftStructure.api; return window.bimcraftPlan.view.scene.symbols.filter((s) => s.dashed?.length).map((s) => ({ key: s.key - api.kb(), n: s.dashed.length, ys: s.poly.map((p) => p[1]) })); });
  ok(sym.length === 1 && sym[0].key === bu[0].id && sym[0].n > 30 && Math.max(...sym[0].ys) > 700 || Math.min(...sym[0].ys) < -700, 'the plan draws the beam as a curved outline of many segments', sym.map((x) => [x.n, Math.min(...x.ys), Math.max(...x.ys)]));
  const keys3d = await drawnKeys();
  ok(keys3d.includes(bu[0].id), 'the 3D view has the beam');
  await shot('02-placed');
  console.log('== a beam on the line is refused; Esc');
  await planClick(0, 2500); await planClick(4000, 2500); await planClick(2000, 2500); await settled();
  const n2 = await page.evaluate(() => window.bimcraftStructure.state.beams.length);
  ok(n2 === 1, 'a third point on the line between the ends makes no beam');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok(/Click where the beam starts/.test(await page.textContent('[data-model-hint]')), 'Esc goes back to the start');
  console.log('== Properties, schedule, undo, file');
  await select([bu[0].id]);
  await page.waitForSelector('[data-mp-beamradius]');
  const r0 = await page.$eval('[data-mp-beamradius]', (i) => i.value);
  ok(/5000/.test(r0), 'Properties shows the radius 5000', r0);
  await setField('[data-mp-beamradius]', '4000 mm');
  const b2 = await page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => ({ bulge: b.bulge, len: b.len })));
  const want = 2 * 4000 * Math.asin(3000 / 4000);
  ok(b2.length === 1 && Math.abs(b2[0].len - want) < 2, 'radius typed 4000: the arc length follows (' + want.toFixed(0) + ')', b2);
  const rows = await sched('beams');
  ok(rows.length >= 1 && rows.some((r) => r.some((c) => /^\s*(\d[\d,. ]*)/.test(c) && Math.abs(parseFloat(String(c).replace(/[^\d.]/g, '')) - want) < 20 || Math.abs(parseFloat(String(c).replace(/[^\d.]/g, '')) / 1000 - want / 1000) < 0.02)), 'the Beams schedule counts the length along the arc', rows);
  const txt = await ifcText();
  ok(/IFCBEAM\([^;]*\.BEAM\.\)/.test(txt) && /'Bulge'/.test(txt) && (txt.match(/IFCEXTRUDEDAREASOLID/g) || []).length >= 20, 'IFC: a beam swept along its arc, the Bulge kept');
  await undo();
  const b3 = await page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => b.len));
  ok(b3.length === 1 && Math.abs(b3[0] - 6430) < 30, 'Undo walks the radius back', b3);
  console.log('== a section across the beam, the saved file reopened, the frame check');
  await tool('section'); await planClick(3000, -1500); await planClick(3000, 2500); await settled(); await page.waitForTimeout(800);
  const secs = await page.evaluate(() => window.bimcraftRes.api.ask('sheetInput').sections.map((s) => ({ title: s.title, cuts: (s.view.cuts || []).length })));
  ok(secs.length >= 1 && secs.some((x) => x.cuts > 0), 'a section plane across the curved beam shows a cut', secs);
  const bytes = await page.evaluate(() => Array.from(window.bimcraftStructure.api.ed().save()));
  const fileOut = path.join(process.env.TMPDIR || '/tmp', 'mw419-curved.ifc'); fs.writeFileSync(fileOut, Buffer.from(bytes));
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => problems.push('pageerror2: ' + e.message));
  await p2.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await p2.setInputFiles('[data-file]', fileOut);
  await p2.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await p2.click('[data-model-toggle]'); await p2.waitForSelector('[data-plan-wrap]:not([hidden])'); await p2.waitForTimeout(2500);
  const re = await p2.evaluate(() => (window.bimcraftStructure?.state?.beams || []).map((b) => ({ bulge: b.bulge, len: b.len })));
  ok(re.length === 1 && Math.abs(re[0].bulge) > 0.1 && Math.abs(re[0].len - 6430) < 30, 'the saved file opened again: still one curved beam, same length', re);
  await p2.click('[data-rtab="analysis"]'); await p2.waitForSelector('[data-fa-am]', { timeout: 20000 }); await p2.waitForTimeout(1500);
  await p2.click('[data-fa-run]'); await p2.waitForTimeout(2500);
  const fr = await p2.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/analysis-bim.js'); const e = window.bimcraftStructure.api.ed();
    const r = M.readFrameElements(e.W, e.api, e.mid);
    const lang = await (await fetch('/assets/apps/bimcraft/dev/lang/en.json')).json();
    return { skipped: r.skipped.map((x) => x.why), text: lang['frame.note.ifc-curved'] };
  }).catch((e) => ({ err: String(e) }));
  console.log('   frame read:', JSON.stringify(fr));
  ok(fr.skipped && fr.skipped.filter((w) => w === 'curved').length === 1 && /1 curved beam is left out of the frame/.test(fr.text?.one || ''), 'the frame check reads the reopened file: one curved beam left out, said in words', fr);
  await p2.click('[data-fa-run]'); await p2.waitForTimeout(2500);
  ok(!problems.some((x) => /pageerror2/.test(x)), 'Run on a model with only a curved beam does not fail the page');
  await p2.close(); await page.bringToFront();
  console.log('== grips');
  await select([bu[0].id]); await page.waitForTimeout(300);
  const gr = await page.evaluate(() => window.bimcraftBeamGrips.gripsOf().map((g) => [g.kind, Math.round(g.p[0]), Math.round(g.p[1])]));
  ok(gr.length === 3 && gr.map((g) => g[0]).join() === 'a,b,mid', 'a picked beam shows three grips: start, end, middle', gr);
  const midG = gr.find((g) => g[0] === 'mid');
  const dragFrom = async (x, y, x2, y2) => { const [px, py] = await at(x, y), [qx, qy] = await at(x2, y2); await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.move((px + qx) / 2, (py + qy) / 2, { steps: 4 }); await page.mouse.move(qx, qy, { steps: 4 }); await page.waitForTimeout(200); };
  await dragFrom(midG[1], midG[2], 3000, 1500);
  const ghost = await page.evaluate(() => window.bimcraftBeamGrips.state.drag?.at?.bulge);
  ok(Math.abs(ghost) > 0.2, 'dragging the middle grip bends the beam: the preview has a bigger bulge', ghost);
  await page.mouse.up(); await settled();
  const g1 = await page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => ({ a: b.a, b: b.b, len: b.len, bulge: b.bulge })));
  ok(g1.length === 1 && g1[0].len > 6700 && Math.abs(Math.abs(g1[0].bulge) - Math.tan(Math.atan2(1500, 3000) * 2 / 2 * 1)) < 0.3, 'let go: the beam follows the pointer, longer arc', g1);
  await select([bu[0].id]); await page.waitForTimeout(300);
  const endG = await page.evaluate(() => window.bimcraftBeamGrips.gripsOf().find((g) => g.kind === 'b').p);
  await dragFrom(endG[0], endG[1], 8000, 0);
  await page.mouse.up(); await settled();
  const g2 = await page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => ({ a: b.a, b: b.b, bulge: b.bulge })));
  ok(g2.length === 1 && Math.abs(g2[0].b[0] - 8000) < 5 && Math.abs(g2[0].a[0]) < 1 && Math.abs(g2[0].bulge - g1[0].bulge) < 1e-6, 'the end grip moves the end to 8000 and the arc keeps its bulge', g2);
  await undo(); await undo();
  const g3 = await page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => b.len));
  ok(g3.length === 1 && Math.abs(g3[0] - 6430) < 30, 'two Undo steps give the first beam back', g3);
  await select([bu[0].id]); await page.waitForTimeout(300);
  const mid2 = await page.evaluate(() => window.bimcraftBeamGrips.gripsOf().find((g) => g.kind === 'mid').p);
  await dragFrom(mid2[0], mid2[1], 3000, 0);
  await page.mouse.up(); await settled();
  const g4 = await page.evaluate(() => window.bimcraftStructure.state.beams.map((b) => ({ bulge: b.bulge, len: b.len })));
  ok(g4.length === 1 && g4[0].bulge === 0 && Math.abs(g4[0].len - 6000) < 1, 'the middle grip dragged onto the line makes the beam straight again', g4);
  await shot('04-grips');
  await shot('03-radius');
} catch (e) { fail++; console.log('  FAIL exception: ' + (e.stack || e)); await shot('99-error'); }
const real = problems.filter((p) => !/favicon|Failed to load resource|WebGL|GPU/i.test(p));
ok(!real.length, 'no console errors', real.slice(0, 5));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
