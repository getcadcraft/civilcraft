#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-structure.mjs — 0.12 FX.478 / FX.479 (suggestions #1982 and #1983) in the real page, /lab, headless: a small framed
 * structure drawn with the tools themselves. A grid, columns at its crossings (concrete, then one made a steel section, with a
 * base offset), beams between them (concrete and steel), pad footings under every column with the columns taken down to them,
 * a pile cap, a single pile, a wall foundation whose strip stops at a pad; Properties, the schedules, undo, the saved IFC and
 * its reopening.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-structure.mjs [--shots <dir>]      run as root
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimstructure'], { encoding: 'utf8' }));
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
  await page.fill('[data-new-name]', 'Framed structure'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== the tools are in the Build menu');
  if (!(await page.isVisible('[data-mtool="beam"]'))) await page.click('[data-res-tools] > summary');
  ok(await page.isVisible('[data-mtool="beam"]') && await page.isVisible('[data-mtool="footing"]'), 'Build has Beam and Footing');
  ok((await page.textContent('[data-mtool="beam"]')).trim() === 'Beam' && (await page.textContent('[data-mtool="footing"]')).trim() === 'Footing', 'named Beam and Footing');

  console.log('== a grid and columns at its crossings');
  await page.click('[data-mtool="grid"]'); await settled();
  await page.click('[data-grid-place]'); await page.waitForSelector('[data-grid-dialog]');
  await page.fill('[data-gp-nu]', '3'); await page.fill('[data-gp-su]', '6000 mm'); await page.fill('[data-gp-nv]', '2'); await page.fill('[data-gp-sv]', '5000 mm');
  await page.click('[data-gp-ok]'); await planClick(0, 0); await settled();
  await page.evaluate(() => window.bimcraftPlan.view && window.bimcraftStructure.api.fitPlan()); await page.waitForTimeout(300);
  await tool('column');
  ok(await page.$eval('[data-col-shape]', (s) => [...s.options].map((o) => o.value).join()) === 'rect,round,steel', 'the Column tool offers rectangular, round and steel section');
  ok(await page.isVisible('[data-col-base]') && await page.isVisible('[data-col-material]'), 'with a Base offset field and a material');
  await setField('[data-col-width]', '300 mm'); await setField('[data-col-depth]', '300 mm');
  await page.click('[data-col-grid]'); await settled();
  let S = await st();
  ok(S.cols.length === 6 && S.cols.every((c) => c.shape === 'rect' && c.baseOffset === 0 && c.typeName === 'Concrete 300 x 300'), 'six concrete columns at the crossings, type "Concrete 300 x 300"', S.cols.map((c) => c.typeName));
  // one more, a steel section with a base offset, placed by click
  await page.selectOption('[data-col-shape]', 'steel'); await page.waitForTimeout(150);
  ok(await page.isVisible('[data-col-family]') && await page.isVisible('[data-col-section]') && !(await page.isVisible('[data-col-width]')), 'steel: family and size lists replace the width and depth');
  const fams = await page.$eval('[data-col-family]', (s) => [...s.options].map((o) => o.value));
  ok(['W', 'HSS', 'IPE', 'HEA', 'HEB', 'UB', 'UC'].every((f) => fams.includes(f)), 'families from the catalogue (W, HSS, IPE, HEA, HEB, UB, UC…)', fams);
  await page.selectOption('[data-col-family]', 'HEB'); await page.waitForTimeout(150);
  await page.selectOption('[data-col-section]', { label: 'HEB200' });
  await setField('[data-col-base]', '-300 mm');
  await planClick(6000, 9000); await settled();
  S = await st();
  const sc = S.cols.find((c) => c.shape === 'steel');
  ok(S.cols.length === 7 && sc && sc.section === 'HEB200' && sc.material === 'steel' && near(sc.baseOffset, -300) && sc.typeName === 'HEB200', 'a HEB200 steel column placed, its base 300 below the level', sc);
  await shot('01-columns');

  console.log('== a column in Properties');
  const c00 = S.cols.find((c) => near(c.at[0], 0) && near(c.at[1], 0));
  await select([c00.id]);
  await page.waitForSelector('[data-mp-colbase]');
  ok(await page.isVisible('[data-mp-colmaterial]') && await page.isVisible('[data-mp-coltopoffset]') && (await page.textContent('[data-mp-coltype]')) === 'Concrete 300 x 300', 'Properties: material, base offset, top offset and the type');
  await setField('[data-mp-colbase]', '-450 mm');
  S = await st();
  ok(near(S.cols.find((c) => c.guid === c00.guid).baseOffset, -450) && near(S.cols.find((c) => c.guid === c00.guid).h, 3000), 'base offset typed −450: the column starts 450 below its level, top unchanged');
  await select([c00.id]);
  await page.waitForSelector('[data-mp-colshape]');
  await page.selectOption('[data-mp-colshape]', 'steel'); await settled();
  await select([c00.id]); await page.waitForSelector('[data-mp-colsection]');
  await page.selectOption('[data-mp-colfamily]', 'W'); await settled();
  await select([c00.id]); await page.waitForSelector('[data-mp-colsection]');
  await page.selectOption('[data-mp-colsection]', { label: 'W10x49' }); await settled();
  S = await st();
  ok(S.cols.find((c) => c.guid === c00.guid).section === 'W10x49' || S.cols.find((c) => c.guid === c00.guid).section === 'W10X49', 'made a W10x49 in Properties', S.cols.find((c) => c.guid === c00.guid));

  console.log('== beams');
  await tool('beam');
  ok(await page.isVisible('[data-beam-width]') && await page.isVisible('[data-beam-depth]') && await page.isVisible('[data-beam-offset]') && !(await page.isVisible('[data-beam-family]')), 'the Beam tool: concrete with width, depth and a top offset');
  await setField('[data-beam-width]', '300 mm'); await setField('[data-beam-depth]', '500 mm');
  await planClick(0, 0); await planClick(6000, 0); await settled();
  await planClick(6000, 0); await planClick(12000, 0); await settled();
  S = await st();
  ok(S.beams.length === 2 && S.beams.every((b) => near(b.len, 6000, 1) && near(b.top, 3000) && b.typeName === 'Concrete 300 x 500'), 'two concrete beams 300 × 500 along grid line A, snapped to the columns, top at Level 2', S.beams);
  await page.selectOption('[data-beam-kind]', 'steel'); await page.waitForTimeout(150);
  await page.selectOption('[data-beam-family]', 'IPE'); await page.waitForTimeout(150);
  await page.selectOption('[data-beam-section]', { label: 'IPE300' });
  await setField('[data-beam-offset]', '-150 mm');
  for (const x of [0, 6000, 12000]) { await planClick(x, 0); await planClick(x, 5000); await settled(); }
  S = await st();
  const steelBeams = S.beams.filter((b) => b.shape === 'steel');
  ok(steelBeams.length === 3 && steelBeams.every((b) => b.section === 'IPE300' && near(b.len, 5000, 1) && near(b.top, 2850)), 'three IPE300 steel beams across, top 150 under Level 2', steelBeams);
  const keys3d = await drawnKeys();
  ok(S.beams.every((b) => keys3d.includes(b.id)) && S.cols.every((c) => keys3d.includes(c.id)), 'the 3D view has every beam and column');
  const symKeys = await page.evaluate(() => { const api = window.bimcraftStructure.api; return window.bimcraftPlan.view.scene.symbols.filter((s) => s.dashed?.length).map((s) => s.key - api.kb()); });
  ok(S.beams.every((b) => symKeys.includes(b.id)), 'the plan draws every beam dashed (overhead)');
  await shot('02-beams-plan');
  // pick a beam on the plan with the Beam tool's own Select
  await select([steelBeams[0].id]);
  await page.waitForSelector('[data-mp-beamkind]');
  ok((await page.$eval('[data-mp-beamkind]', (s) => s.value)) === 'steel' && (await page.textContent('[data-mp-beamtype]')) === 'IPE300' && /5000/.test(await page.textContent('[data-mp-beamlen]')), 'a steel beam in Properties: kind, section, length 5000, type IPE300');
  await page.selectOption('[data-mp-beamsection]', { label: 'IPE360' }); await settled();
  S = await st();
  ok(S.beams.find((b) => b.guid === steelBeams[0].guid).section === 'IPE360', 'its section changed to IPE360 in Properties');
  const nBefore = S.beams.length;
  await select([steelBeams[1].id]); await page.keyboard.press('Delete'); await settled();
  S = await st();
  ok(S.beams.length === nBefore - 1, 'Delete removes a picked beam');
  await page.keyboard.press('Control+z'); await settled();
  S = await st();
  ok(S.beams.length === nBefore, 'Ctrl+Z brings it back');

  console.log('== pad footings under every column; the columns finish on them');
  await tool('footing');
  ok(await page.$eval('[data-ft-kind]', (s) => [...s.options].map((o) => o.value).join()) === 'pad,pilecap,pile', 'the Footing tool offers pad footing, pile cap and pile');
  await setField('[data-ft-width]', '1200 mm'); await setField('[data-ft-length]', '1200 mm'); await setField('[data-ft-thick]', '400 mm'); await setField('[data-ft-top]', '-300 mm');
  ok(await page.$eval('[data-ft-lower]', (c) => c.checked), '"Columns down to it" is ticked');
  await page.click('[data-ft-cols]'); await settled();
  S = await st();
  ok(S.foots.length === 7 && S.foots.every((f) => f.kind === 'pad' && near(f.top, -300) && f.typeName === 'Pad footing 1200 x 1200 x 400'), 'a pad under each of the seven columns, top at −300', S.foots.length);
  ok(S.cols.every((c) => near(c.baseOffset, -300)), 'every column now starts at −300, on its pad', S.cols.map((c) => c.baseOffset));
  await page.click('[data-ft-cols]'); await page.waitForTimeout(300);
  ok((await st()).foots.length === 7, 'again: nothing added (every column has one)');
  const k2 = await drawnKeys();
  ok(S.foots.every((f) => k2.includes(f.id)), 'the 3D view has the pads');
  await shot('03-pads-plan');

  console.log('== a pad in Properties: top, pile cap');
  const f0 = S.foots.find((f) => near(f.at[0], 12000) && near(f.at[1], 5000));
  await select([f0.id]);
  await page.waitForSelector('[data-mp-fttop]');
  ok((await page.textContent('[data-mp-fttype]')) === 'Pad footing 1200 x 1200 x 400', 'Properties shows its type');
  await setField('[data-mp-fttop]', '-600 mm');
  await select([f0.id]); await page.waitForSelector('[data-mp-ftonto]');
  await page.click('[data-mp-ftonto]'); await settled();
  S = await st();
  ok(near(S.foots.find((f) => f.guid === f0.guid).top, -600) && near(S.cols.find((c) => near(c.at[0], 12000) && near(c.at[1], 5000)).baseOffset, -600), 'top set to −600, then "Columns onto footings": its column goes down to −600');
  await select([f0.id]); await page.waitForSelector('[data-mp-ftkind]');
  await page.selectOption('[data-mp-ftkind]', 'pilecap'); await settled();
  S = await st();
  const cap = S.foots.find((f) => f.guid === f0.guid);
  ok(cap.kind === 'pilecap' && near(cap.width, 2100) && near(cap.length, 2100) && near(cap.thickness, 900) && S.piles.filter((p) => p.cap === cap.guid).length === 4 && S.piles.every((p) => near(p.top, cap.top - cap.thickness)), 'made a pile cap: it grew to 2100 × 2100 × 900 to cover four piles, their tops at its underside', { cap, piles: S.piles.length });
  await select([S.piles[0].id]);
  await page.waitForSelector('[data-mp-pilecapnote]');
  ok(true, 'one of its piles picked: Properties says it belongs to the cap');
  // a single pile with the tool
  await tool('footing');
  await page.selectOption('[data-ft-kind]', 'pile'); await page.waitForTimeout(150);
  ok(!(await page.isVisible('[data-ft-width]')) && await page.isVisible('[data-ft-piledia]') && await page.isVisible('[data-ft-pilelen]'), 'Pile: diameter and length instead of the pad sizes');
  await frame(-3000, -4000, 31000, 12000);
  await planClick(15000, 9000); await settled();
  S = await st();
  ok(S.piles.filter((p) => !p.cap).length === 1, 'a single pile placed');
  await page.selectOption('[data-ft-kind]', 'pad'); await page.waitForTimeout(150);

  console.log('== a wall foundation whose strip stops at a pad');
  await tool('wrect', 'data-wall-shapes');
  await planClick(20000, 0); await planClick(28000, 6000); await settled();
  await tool('foundation');
  await page.selectOption('[data-res-fdkind]', 'stemslab');
  await planClick(24000, 3000); await settled();
  const stripVol = () => page.evaluate(async () => {
    const api = window.bimcraftStructure.api, ed = api.ed(), u = (m) => new URL('./' + m, [...document.scripts].map((s) => s.src).find((s) => /\/bimcraft\.js/.test(s)) || location.href).href;
    const RF = await import(u('res-foundation.js')), { ModelWriter } = await import(u('model-write.js'));
    const w = new ModelWriter(ed.W, ed.api, ed.mid), f = RF.readFoundations(w)[0];
    if (!f) return null;
    const id = f.parts.find((p) => /Footing/i.test(w.api.GetLine(w.mid, p, false).constructor.name));
    const q = w.defNamed(id, 'Qto_FootingBaseQuantities');
    let vol = null; for (const h of q?.line.Quantities || []) { const l = w.api.GetLine(w.mid, h.value, false); if ((l.Name?.value ?? l.Name) === 'NetVolume') vol = l.VolumeValue?.value ?? l.VolumeValue; }
    return { vol, stop: f.stop, guid: f.guid, parts: f.parts, ref: w.readPset(id, 'Pset_FootingCommon')?.Reference };
  });
  const v0 = await stripVol();
  ok(v0 && v0.vol > 0 && /^Strip footing /.test(v0.ref || ''), 'the foundation\'s strip footing has Pset_FootingCommon.Reference "' + v0?.ref + '"', v0);
  await tool('footing');
  await setField('[data-ft-width]', '1500 mm'); await setField('[data-ft-length]', '1500 mm');
  await planClick(24000, 0); await settled();
  const v1 = await stripVol();
  ok(v1.vol < v0.vol - 0.01, 'a 1500 pad placed on the strip: the strip is shorter (' + v0.vol.toFixed(3) + ' → ' + v1.vol.toFixed(3) + ' m³)');
  await select([v1.parts[0]]);
  await page.waitForSelector('[data-mp-fdstop]');
  ok(await page.isVisible('[data-mp-fdtop]'), 'the foundation\'s Properties: Footing top below floor, Strip stops at pad footings');
  await page.selectOption('[data-mp-fdstop]', 'no'); await settled();
  const v2 = await stripVol();
  ok(near(v2.vol, v0.vol, 0.001) && v2.stop === false, 'set to No: the strip is continuous again (' + v2.vol.toFixed(3) + ' m³)');
  await page.keyboard.press('Control+z'); await settled();
  ok(near((await stripVol()).vol, v1.vol, 0.001), 'Ctrl+Z: it stops at the pad again');
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(1500);
  await shot('04-split-3d');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== schedules');
  const colRows = await sched('columns');
  ok(colRows.some((r) => r[0] === 'Concrete 300 x 300' && r[2] === '5') && colRows.some((r) => r[0] === 'HEB200' && r[1] === 'Steel' && / kg/.test(r[5])) && colRows.some((r) => r[0] === 'W10x49'), 'Columns: by type with count, length, volume and steel weight', colRows);
  const beamRows = await sched('beams');
  ok(beamRows.some((r) => r[0] === 'Concrete 300 x 500' && r[2] === '2') && beamRows.some((r) => r[0] === 'IPE300' && r[2] === '2') && beamRows.some((r) => r[0] === 'IPE360'), 'Beams: by type', beamRows);
  const ftRows = await sched('footings');
  ok(ftRows.some((r) => r[1] === 'Pad footing' && r[0] === 'Pad footing 1200 x 1200 x 400' && r[4] === '6') && ftRows.some((r) => r[1] === 'Pile cap' && r[0] === 'Pile cap 2100 x 2100 x 900' && r[3] === '-600') && ftRows.some((r) => r[1] === 'Pile' && r[0] === 'Bored pile D450' && r[4] === '5' && r[3] === 'Mixed'), 'Footings and piles: six pads of one type, the 1500 pad, the pile cap, and five piles of one type (the cap\'s four and the single one; their tops differ: Mixed)', ftRows);
  await page.click('[data-msched] tbody tr'); await page.waitForTimeout(250);
  ok(await page.evaluate(() => window.bimcraftStructure.api.selectedKeys().length > 0), 'clicking a schedule row picks its elements');
  await shot('05-schedule');

  console.log('== the IFC file');
  const txt = await ifcText();
  const n = (re) => (txt.match(re) || []).length;
  S = await st();
  ok(n(/IFCBEAM\([^;]*\.BEAM\.\)/g) === S.beams.length && n(/IFCBEAMTYPE\(/g) === 3, S.beams.length + ' IfcBeam .BEAM. of three IfcBeamType', { beams: n(/IFCBEAM\(/g), types: n(/IFCBEAMTYPE\(/g) });
  ok(n(/IFCCOLUMN\(/g) === 7 && n(/IFCCOLUMNTYPE\(/g) >= 3 && /IFCCOLUMNTYPE\([^;]*'HEB200'/.test(txt) && /IFCCOLUMNTYPE\([^;]*'W10x49'/.test(txt), 'seven IfcColumn with IfcColumnType "Concrete 300 x 300", "HEB200", "W10x49"');
  ok(/IFCISHAPEPROFILEDEF\(\.AREA\.,'HEB200',#\d+,200\.?,200\.?,9\.?,15\.?,18\.?/.test(txt) && n(/IFCMATERIALPROFILESET\(/g) >= 6 && /IFCMATERIAL\('Steel'/.test(txt), 'profiles and materials: IfcIShapeProfileDef HEB200 200 × 200 × 9 × 15, r 18; IfcMaterialProfileSet per type; Steel');
  ok(n(/IFCMATERIALPROFILESETUSAGE\(/g) === 7 + S.beams.length, 'every column and beam has its material profile usage', n(/IFCMATERIALPROFILESETUSAGE\(/g));
  ok(n(/IFCFOOTING\([^;]*\.PAD_FOOTING\.\)/g) === 7 && n(/IFCFOOTING\([^;]*\.PILE_CAP\.\)/g) === 1 && n(/IFCFOOTING\([^;]*\.STRIP_FOOTING\.\)/g) === 1, 'IfcFooting: 7 PAD_FOOTING, 1 PILE_CAP, 1 STRIP_FOOTING', [n(/\.PAD_FOOTING\.\)/g), n(/\.PILE_CAP\.\)/g), n(/\.STRIP_FOOTING\.\)/g)]);
  ok(n(/IFCPILE\(/g) === 5 && n(/IFCPILETYPE\(/g) >= 1 && n(/IFCFOOTINGTYPE\(/g) >= 4 && /'Pset_FootingCommon'/.test(txt) && /'Pset_PileCommon'/.test(txt), 'five IfcPile with IfcPileType; IfcFootingType for pads, cap and strip; Pset_FootingCommon and Pset_PileCommon');

  console.log('== saved and opened again (the same file through the page\'s own open)');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftStructure.api.ed().save()));
  const tmp = path.join(REPO, 'tmp', 'structure-browser-' + process.pid + '.ifc');
  fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.writeFileSync(tmp, Buffer.from(bytes));
  const before = await st();
  const page2 = await ctx.newPage();
  page2.on('pageerror', (e) => problems.push('pageerror(2): ' + e.message));
  await page2.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page2.setInputFiles('input[type="file"]', tmp);
  await page2.waitForFunction(() => window.bimcraftStructure?.api?.ed?.() && window.bimcraftStructure.api.ed().mid != null, null, { timeout: 90000 });
  await page2.waitForTimeout(2500);
  const after = await page2.evaluate(async () => {
    const api = window.bimcraftStructure.api, ed = api.ed(), u = (m) => new URL('./' + m, [...document.scripts].map((s) => s.src).find((s) => /\/bimcraft\.js/.test(s)) || location.href).href;
    const { ModelWriter } = await import(u('model-write.js')), MB = await import(u('model-beams.js')), MF = await import(u('model-footings.js')), MC = await import(u('model-columns.js'));
    const w = new ModelWriter(ed.W, ed.api, ed.mid);
    return { beams: MB.readBeams(w).length, foots: MF.readFootings(w).length, piles: MF.readPiles(w).length, cols: MC.readColumns(w).map((c) => [c.shape, c.section, c.baseOffset].join()).sort(), drawn: api.host.viewer()?.allKeys?.().size || 0 };
  });
  ok(after.beams === before.beams.length && after.foots === before.foots.length && after.piles === before.piles.length && after.cols.join('|') === before.cols.map((c) => [c.shape, c.section, c.baseOffset].join()).sort().join('|'), 'reopened: the same beams, footings, piles and columns (sections and base offsets kept)', after);
  ok(after.drawn > 20, 'and the 3D view draws them (' + after.drawn + ' elements)');
  if (SHOTS) await page2.screenshot({ path: path.join(SHOTS, '06-reopened-3d.png') });
  fs.unlinkSync(tmp);

  ok(!problems.length, 'no page errors', problems.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
  try { await shot('zz-failed'); } catch (e2) { /* none */ }
  if (problems.length) console.log('  page problems: ' + JSON.stringify(problems.slice(0, 6)));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
