#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-niche.mjs — wall niches (MW.46) in the lab, headless, real clicks.
 *   nice node tools/bimcraft-test/browser-niche.mjs [--shots <dir>]      (run as root: Playwright Chromium + a minted session)
 * A 150 mm wall, 4 m long, one door. Steps 1 to 8 of the brief's acceptance: place (Niche tool, typed sizes, the left side clicked),
 * plan at cut 1200 and 900, the 3D body cut to the depth (rays through the engine's mesh), depth held, wall volume, move the wall,
 * grip drag stopping at the door, flip, delete, undo / redo, save IFC and reopen, the niche schedule. Then 9 the section of the
 * layered wall in the drawing set, 10 the interior elevations of the rooms either side, 11 a box recess written by IfcOpenShell.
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
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
/** The drawing alone, cropped round its cut faces (the heaviest lines) and enlarged, for a person to look at. */
async function zoomLines(page, sel, name) {
  if (!SHOTS) return;
  const svg = await page.$eval(sel, (x) => x.outerHTML);
  fs.writeFileSync(path.join(SHOTS, name + '.svg'), svg);
}

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimniche'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
const problems = [], tmpDirs = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' @ ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const mv = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 4 }); };
const planClick = async (x, y) => { await page.evaluate(() => window.bimcraftPlan.view.canvas.scrollIntoView({ block: 'center' })); const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 4 }); await page.mouse.click(px, py); };
const niches = () => page.evaluate(async () => {
  const { readNiches } = await import('/assets/apps/bimcraft/dev/model-openings.js');
  const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
  const ed = window.bimcraftPicture.ext.ed();
  return readNiches(new ModelWriter(ed.W, ed.api, ed.mid)).map((n) => ({ guid: n.guid, id: n.id, offset: Math.round(n.offset * 10) / 10, width: Math.round(n.width), height: Math.round(n.height), sill: Math.round(n.sill), depth: Math.round(n.depth), face: n.face, wall: n.wallGuid }));
});
const netVolume = () => page.evaluate(async () => {
  const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
  const { readWalls } = await import('/assets/apps/bimcraft/dev/model-walls.js');
  const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), wall = readWalls(w)[0], d = w.defNamed(wall.id, 'Qto_WallBaseQuantities');
  for (const h of d?.line.Quantities || []) { const q = w.api.GetLine(w.mid, h.value, false); if (q.Name.value === 'NetVolume') return q.VolumeValue.value; }
  return null;
});
/** Material along y at wall-local (x, z): the [y0, y1] spans the engine's mesh of the wall fills (rays through its triangles). */
const spans = (x, z) => page.evaluate(([x, z]) => {
  const ed = window.bimcraftPicture.ext.ed(), api = ed.api, mid = ed.mid;
  const wallIds = [...api.GetLineIDsWithType(mid, api.GetTypeCodeFromName('IFCWALL'))].concat([...api.GetLineIDsWithType(mid, api.GetTypeCodeFromName('IFCWALLSTANDARDCASE'))]);
  const hits = [];
  api.StreamAllMeshes(mid, (mesh) => {
    if (!wallIds.includes(mesh.expressID)) return;
    const pg = mesh.geometries;
    for (let g = 0; g < pg.size(); g++) {
      const p = pg.get(g), geo = api.GetGeometry(mid, p.geometryExpressID), V = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize()), I = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize()), m = p.flatTransformation;
      const T = (i) => [V[i * 6], V[i * 6 + 1], V[i * 6 + 2]];   // the wall's own mesh, mm, x along the wall, y across, z up (the wall is drawn from the origin along x)
      for (let t = 0; t < I.length; t += 3) {
        const A = T(I[t]), B = T(I[t + 1]), C = T(I[t + 2]);   // metres (the mesh's transform scales mm to m), the wall runs along x from 0
        const d = (B[0] - A[0]) * (C[2] - A[2]) - (C[0] - A[0]) * (B[2] - A[2]);
        if (Math.abs(d) < 1e-12) continue;
        const px = x - A[0], pz = z - A[2];
        const u = (px * (C[2] - A[2]) - (C[0] - A[0]) * pz) / d, v = ((B[0] - A[0]) * pz - px * (B[2] - A[2])) / d;
        if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
        hits.push(Math.round((A[1] + u * (B[1] - A[1]) + v * (C[1] - A[1])) * 1e3) / 1e3);   // y in mm
      }
    }
  });
  const ys = [...new Set(hits)].sort((a, b) => a - b), out = [];
  for (let i = 0; i + 1 < ys.length; i += 2) out.push([ys[i], ys[i + 1]]);
  return out;
}, [x, z]);

try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Niches'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Niches/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  const wallGuid = await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const MW = await import('/assets/apps/bimcraft/dev/model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: MW.typeAt('int-2x4', 150), height: 3000 }), { label: 'Walls', verb: 'Drew' });
    return null;
  });
  await settled();
  const wall = await page.evaluate(() => window.bimcraftPicture.ext.S.data.walls[0]);
  ok(near(wall.t, 150) && near(wall.len, 4000), 'a 150 mm wall, 4 m long (t ' + wall.t + ')');
  await page.evaluate(async (g) => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    window.bimcraftPicture.ext.commit(OPS.placeOpening({ wall: g, typeKey: 'door-single', offset: 2800, width: 900, height: 2100, sill: 0 }), { label: 'Door', verb: 'Placed' });
  }, wall.guid);
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  const v0 = await netVolume();

  console.log('== 1. The Niche tool: 600 x 300, sill 1200, depth 90, the left side clicked');
  ok((await page.locator('[data-mtool="niche"]').count()) >= 1, 'a Niche button is in the toolbar / ribbon');
  await page.evaluate(() => { for (const d of document.querySelectorAll('details')) { if (d.querySelector('[data-mtool="niche"]')) d.open = true; } });
  const btn = page.locator('[data-mtool="niche"]').first();
  await btn.click({ force: true });
  await page.waitForSelector('[data-mopts="niche"]:not([hidden])', { timeout: 10000 });
  ok(await page.evaluate(() => window.bimcraftPlan.state.tool) === 'niche', 'the Niche tool is on and its options row shows');
  await page.fill('[data-niche-width]', '600 mm'); await page.press('[data-niche-width]', 'Tab');
  await page.fill('[data-niche-height]', '300 mm'); await page.press('[data-niche-height]', 'Tab');
  await page.fill('[data-niche-sill]', '1200 mm'); await page.press('[data-niche-sill]', 'Tab');
  await page.fill('[data-niche-depth]', '90 mm'); await page.press('[data-niche-depth]', 'Tab');
  await shot(page, '00-tool');
  await mv(1300, 60);
  const hud = await page.evaluate(() => window.bimcraftNiche.state.hover);
  ok(hud && hud.face === 'left' && hud.ok, 'the preview follows the pointer on the left side (' + JSON.stringify({ face: hud?.face, offset: hud?.offset }) + ')');
  await shot(page, '01-preview');
  await planClick(1300, 60);
  await settled();
  let list = await niches();
  ok(list.length === 1 && list[0].face === 'left' && near(list[0].width, 600) && near(list[0].height, 300) && near(list[0].sill, 1200) && near(list[0].depth, 90), 'one niche, left face, 600 x 300, sill 1200, depth 90 (' + JSON.stringify(list[0]) + ')');
  const n1 = list[0];
  const mid = n1.offset + 300;
  const leftSide = await spans(mid, 1350), whole = await spans(mid, 800);
  ok(leftSide.length === 1 && near(leftSide[0][0], -75, 1.5) && near(leftSide[0][1], -15, 1.5), '3D: through the niche the wall is 60 thick, on the right face only (' + JSON.stringify(leftSide) + ')');
  ok(whole.length === 1 && near(whole[0][0], -75, 1.5) && near(whole[0][1], 75, 1.5), '3D: below the niche the wall is whole, 150 thick (' + JSON.stringify(whole) + ')');
  await shot(page, '02-placed');

  console.log('== 2. Plan at cut height 1200 and 900');
  const piecesAt = () => page.evaluate(() => { const w = window.bimcraftPlan.view.scene.walls[0]; return { n: w.pieces.length, key: w.key, sym: window.bimcraftPlan.view.scene.symbols.filter((s) => s.dashed?.length).length, cut: window.bimcraftPlan.view.scene.cutZ }; });
  const stepAt = async () => page.evaluate((m) => {
    const w = window.bimcraftPlan.view.scene.walls[0], ys = [];
    for (const p of w.pieces) if (p.every(([x]) => x >= m - 301 && x <= m + 301)) for (const [x, y] of p) ys.push(y);
    return ys.length ? Math.round((Math.max(...ys) - Math.min(...ys)) * 10) / 10 : null;
  }, mid);
  let pa = await piecesAt();
  ok(pa.cut === 1200 && pa.n === 4, 'cut height 1200: the wall outline is in four pieces (left, the step over the niche, the stretch up to the door, beyond the door) (' + JSON.stringify(pa) + ')');
  ok(near(await stepAt(), 60, 0.6), 'at the niche the cut outline is 60 deep: it steps in 90 of 150');
  await shot(page, '03-plan-1200');
  const rangeTo = async (cut) => {
    await page.evaluate(() => document.querySelector('[data-pb-range]').click());
    await page.waitForSelector('[data-pv-dialog][open]');
    await page.fill('[data-pv-cut]', cut + ' mm');
    await page.click('[data-pv-ok]');
    await settled();
  };
  await rangeTo(900);
  pa = await piecesAt();
  ok(pa.cut === 900 && pa.n === 2 && pa.sym >= 1, 'cut height 900: the wall outline is whole (cut in two only by the door) and the niche is dashed on the wall face (' + JSON.stringify(pa) + ')');
  await shot(page, '04-plan-900');
  await rangeTo(1200);

  console.log('== 3. A section through the niche (the 3D body cut at its middle)');
  ok(leftSide.length === 1 && near(leftSide[0][1] - leftSide[0][0], 60, 2) && whole.length === 1 && near(whole[0][1] - whole[0][0], 150, 2), 'the cut shows a 90 mm step and a 60 mm back (60 behind the niche, 150 elsewhere)');
  const top = await spans(mid, 1520), under = await spans(mid, 1180);
  ok(top.length === 1 && near(top[0][1] - top[0][0], 150, 2) && under.length === 1 && near(under[0][1] - under[0][0], 150, 2), 'above and under the niche (1520, 1180) the wall is 150 again');

  console.log('== 4. Depth 140 typed: held at 110');
  await page.evaluate(() => window.bimcraftPlan.view.canvas.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => window.bimcraftNiche.api.setTool('select'));
  const pick = async () => { await planClick(n1.offset + 300, 75 - 90 + 5 + 0); await settled(); };
  await planClick(mid, 70);   // on the niche's pick area (inside the recess)
  await page.waitForSelector('[data-mp-ndepth]', { timeout: 10000 });
  await page.fill('[data-mp-ndepth]', '140 mm'); await page.press('[data-mp-ndepth]', 'Tab');
  await settled();
  list = await niches();
  const st = await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  ok(list.length === 1 && near(list[0].depth, 110) && /110/.test(st) && /40/.test(st), 'held at 110 with a line in words: "' + st + '"');
  await shot(page, '05-depth-held');
  const stillPicked = await page.evaluate(() => !!document.querySelector('[data-mp-ndepth]'));
  if (!stillPicked) { await planClick(mid, 70); await page.waitForSelector('[data-mp-ndepth]', { timeout: 10000 }); }
  await page.fill('[data-mp-ndepth]', '90 mm'); await page.press('[data-mp-ndepth]', 'Tab'); await settled();

  console.log('== 5. Wall volume in Quantities');
  const v1 = await netVolume();
  ok(near(v0 - v1, 0.0162, 1e-6), 'net volume drops by 0.6 x 0.3 x 0.09 = 0.0162 m3 (' + v0 + ' to ' + v1 + ')');

  console.log('== 6. Move the wall, drag the grip (it stops at the door), flip, delete, undo, redo');
  await page.evaluate(async (g) => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    window.bimcraftPicture.ext.commit(OPS.changeWall(g, { a: [0, 1000], b: [4000, 1000] }), { label: 'Wall', verb: 'Moved' });
  }, wall.guid);
  await settled();
  list = await niches();
  ok(list.length === 1 && near(list[0].offset, n1.offset, 0.6), 'the wall moved 1000: the niche follows (offset along the wall still ' + list[0]?.offset + ')');
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  await planClick(mid, 1070);
  await settled();
  const grip = await page.evaluate(async () => { const n = window.bimcraftPicture.ext.S.data.niches[0]; const w = window.bimcraftPicture.ext.S.data.walls[0]; return [w.a[0] + n.offset + n.width / 2, w.a[1] + (w.t / 2 - n.depth)]; });
  const [gx, gy] = await at(grip[0], grip[1]), [tx, ty] = await at(3600, 1070);
  await page.mouse.move(gx, gy, { steps: 3 }); await page.mouse.down(); await page.mouse.move((gx + tx) / 2, gy, { steps: 6 }); await page.mouse.move(tx, ty, { steps: 6 }); await page.mouse.up();
  await settled();
  list = await niches();
  ok(list.length === 1 && near(list[0].offset, 2200, 6), 'the grip drags it along the wall and it stops at the door (offset ' + list[0]?.offset + ', its end at 2800)');
  await shot(page, '06-dragged');
  await page.keyboard.press('Control+z'); await settled();
  ok(near((await niches())[0].offset, n1.offset, 0.6), 'undo puts it back where it was');
  await page.keyboard.press('Control+y'); await settled();
  ok(near((await niches())[0].offset, 2200, 6), 'redo moves it again');
  await planClick(2200 + 300, 1070); await settled();
  await page.waitForSelector('[data-mp-nflip]', { timeout: 10000 });
  await page.click('[data-mp-nflip]'); await settled();
  list = await niches();
  ok(list[0].face === 'right', 'Flip side: the niche is on the right face');
  await page.keyboard.press('Control+z'); await settled();
  ok((await niches())[0].face === 'left', 'undo: back on the left face');
  await page.keyboard.press('Control+y'); await settled();
  ok((await niches())[0].face === 'right', 'redo: right face again');
  await planClick(2200 + 300, 1000 - 75 + 5); await settled();
  await page.keyboard.press('Delete'); await settled();
  ok((await niches()).length === 0 && near(await netVolume(), v0, 1e-6), 'Delete: the niche is gone and the wall volume is whole');
  await page.keyboard.press('Control+z'); await settled();
  ok((await niches()).length === 1, 'undo brings it back');
  await page.keyboard.press('Control+y'); await settled();
  ok((await niches()).length === 0, 'redo deletes it again');
  await page.keyboard.press('Control+z'); await settled();
  await shot(page, '07-restored');

  console.log('== 8. The niche schedule');
  const hasOpt = await page.evaluate(() => !!document.querySelector('[data-msched-kind] option[value="niches"]'));
  ok(hasOpt, 'the Schedules list has Niches');
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); s.value = 'niches'; s.dispatchEvent(new Event('change')); });
  await settled();
  const sched = await page.evaluate(() => [...document.querySelectorAll('[data-msched] tbody tr')].map((r) => [...r.children].map((c) => c.textContent)));
  ok(sched.length === 1 && sched[0].includes('Niche') && sched[0].some((c) => /600/.test(c)) && sched[0].some((c) => /90/.test(c)), 'the schedule lists it: ' + JSON.stringify(sched[0]));
  await shot(page, '08-schedule');

  console.log('== 7. Save IFC and reopen');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join('/tmp', 'niche-' + process.pid + '.ifc');
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'latin1');
  ok(/IFCOPENINGELEMENT\([^;]*\.RECESS\.\);/.test(text) && /CadCraft_Niche/.test(text), 'the saved file has the IfcOpeningElement .RECESS. and CadCraft_Niche');
  const py = [path.join(REPO, 'tools/detailcraft-test/venv/bin/python'), path.join(REPO, 'tools/bimcraft-test/venv/bin/python')].find((p) => fs.existsSync(p));
  if (py) {
    let out = ''; try { out = execFileSync(py, ['-I', path.join(REPO, 'tools/bimcraft-test/ifc_validate.py'), file], { encoding: 'utf8' }); } catch (e) { out = String(e.stdout || ''); }
    const r = out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
    ok(r && r.errors === 0, 'the checker the model tests use finds no errors in it (' + r?.errors + ')');
  } else console.log('  --   no checker venv here');
  await page.setInputFiles('[data-file]', file);
  await waitStatus(/./, 5000).catch(() => {});
  await page.waitForFunction(() => window.bimcraftPicture?.ext?.S?.data?.niches?.length === 1, null, { timeout: 60000 }).catch(() => {});
  await settled();
  list = await niches();
  ok(list.length === 1 && near(list[0].width, 600) && near(list[0].height, 300) && near(list[0].depth, 90) && near(list[0].sill, 1200), 'reopened: the niche is back with its sizes (' + JSON.stringify(list[0]) + ')');
  fs.rmSync(file, { force: true });
  await shot(page, '09-reopened');

  console.log('== 9. A section through the niche of the layered wall, in the drawing set');
  const M = (f) => '/assets/apps/bimcraft/dev/' + f;
  await page.evaluate(async ([uRS, uP]) => {
    const RS = await import(uRS), PV = await import(uP);
    const A = window.bimcraftRes.api, S = window.bimcraftPlan.state, lv = S.data.levels[0], n = S.data.niches[0], w = S.data.walls[0];
    const x = w.a[0] + n.offset + n.width / 2;
    A.commit(RS.placeSectionLine({ level: lv.guid, a: [x, w.a[1] - 1000], b: [x, w.a[1] + 1000], name: 'N' }), { label: 'Section', verb: 'Placed' });
  }, [M('res-sheets.js'), M('projected-views.js')]);
  await settled();
  await page.evaluate(async (uP) => {
    const PV = await import(uP), sl = window.bimcraftRes.state.secs[0];
    window.bimcraftRes.api.commit(PV.setProjectedView('section:' + sl.guid, { detail: 'fine', scale: 20, crop: null }), { label: 'Section', verb: 'Changed' });
  }, M('projected-views.js'));
  await settled();
  const sec = await page.evaluate(() => {
    const A = window.bimcraftRes.api, n = window.bimcraftPlan.state.data.niches[0], input = A.ask('sheetInput');
    const v = input.sections[0].view, cut = v.cuts.find((c) => c.layers);
    if (!cut) return { cuts: v.cuts.length, warnings: v.warnings };
    const xs = cut.loops.flat().map((q) => q[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const across = (ys) => { const hit = []; for (const l of cut.loops) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; if ((a[1] - ys) * (b[1] - ys) < 0) hit.push(a[0] + (b[0] - a[0]) * (ys - a[1]) / (b[1] - a[1])); } return hit.length === 2 ? Math.abs(hit[1] - hit[0]) : null; };
    const spans = (layer) => layer.polys.map((p) => [Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))].map(Math.round)).sort((a, b) => a[0] - b[0]);
    return { face: n.face, t: x1 - x0, at: across(n.sill + n.height / 2), above: across(n.sill + n.height + 50), below: across(n.sill - 50), layers: cut.layers.map((l) => ({ mid: Math.round(((l.from + l.to) / 2 - (x0 + x1) / 2) * 10) / 10, spans: spans(l) })) };
  });
  ok(sec.layers?.length >= 2, 'the section draws the wall in layers (' + JSON.stringify(sec.layers || sec) + ')');
  ok(near(sec.at, 60, 0.6) && near(sec.above, 150, 0.6) && near(sec.below, 150, 0.6), 'through the niche 60 is left; above and below the wall is 150 (' + [sec.at, sec.above, sec.below].join(', ') + ')');
  const finishes = [...(sec.layers || [])].sort((a, b) => a.mid - b.mid);
  ok(finishes.length >= 2 && [finishes[0], finishes[finishes.length - 1]].map((l) => l.spans.length).sort().join() === '1,2', 'the finish on the niche side stops at the recess (below and above), the far finish is whole');
  await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('[data-res-sheets-dlg][open]');
  await page.waitForFunction(() => document.querySelectorAll('[data-res-shlist] button').length > 1, null, { timeout: 60000 });
  const labels = await page.$$eval('[data-res-shlist] button', (b) => b.map((x) => x.textContent.trim()));
  const si9 = labels.findIndex((x) => /section/i.test(x));
  ok(si9 >= 0, 'the drawing set has a section sheet (' + labels.join(' | ') + ')');
  if (si9 >= 0) { await (await page.$$('[data-res-shlist] button'))[si9].click(); await shot(page, '10-section-sheet'); await zoomLines(page, '[data-res-shview] svg', '10b-section-zoom'); }
  await page.click('[data-res-shclose]');

  console.log('== 10. Interior elevations: the niche on this room\'s face, none in the room behind it');
  const fresh = async (name) => {
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await page.click('[data-empty] [data-new]');
    await page.waitForSelector('dialog.bc-new');
    await page.fill('[data-new-name]', name); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
    await page.click('[data-new-ok]');
    await waitStatus(new RegExp('^New building ' + name));
    await page.waitForSelector('[data-plan-wrap]:not([hidden])');
    await settled();
  };
  const draw = async (segs) => {
    await page.evaluate(async (segs) => {
      const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), MW = await import('/assets/apps/bimcraft/dev/model-walls.js');
      const A = window.bimcraftPicture.ext;
      A.commit(OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs, typeKey: MW.typeAt('int-2x4', 150), height: 3000 }), { label: 'Walls', verb: 'Drew' });
    }, segs);
    await settled();
  };
  await fresh('Rooms');
  const seg = (a, b) => ({ a, b });
  await draw([seg([0, 0], [4000, 0]), seg([4000, 0], [4000, 3000]), seg([4000, 3000], [0, 3000]), seg([0, 3000], [0, 0])]);
  await draw([seg([0, 3000], [0, 6000]), seg([0, 6000], [4000, 6000]), seg([4000, 6000], [4000, 3000])]);
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftPicture.ext, mid = A.S.data.walls.find((w) => Math.abs(w.a[1] - 3000) < 1 && Math.abs(w.b[1] - 3000) < 1);
    // the shared wall runs toward −x: its left face looks −y, into the first room
    A.commit(OPS.placeNiche({ wall: mid.guid, offset: 1700, width: 600, height: 300, sill: 1200, depth: 90, face: mid.b[0] < mid.a[0] ? 'left' : 'right' }), { label: 'Niche', verb: 'Placed' });
  });
  await settled();
  const rooms = await page.evaluate(() => window.bimcraftPlan.state.data.derived.spaces.map((s) => ({ id: s.id, y: s.seed[1] })).sort((a, b) => a.y - b.y));
  ok(rooms.length === 2, 'two rooms either side of one wall (' + rooms.length + ')');
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  const kb = await page.evaluate(() => window.bimcraftComforts.api.kb());
  const outlines = [];
  for (const [i, room] of rooms.entries()) {
    await page.evaluate((key) => window.bimcraftComforts.api.host.select([key]), kb + room.id);
    await page.waitForSelector('[data-mp-intel]');
    await page.click('[data-mp-intel]');
    await page.waitForSelector('dialog[data-cf-ie][open]');
    // a niche is two closed rectangles drawn together: the outline (0.25) and the thin line inside it
    outlines.push(await page.$eval('[data-cf-iestage]', (stage) => {
      const rects = [];
      for (const e of stage.querySelectorAll('polyline, path, polygon')) {
        const nums = (e.getAttribute('points') || e.getAttribute('d') || '').match(/-?[\d.]+/g)?.map(Number) || [];
        if (nums.length !== 10) continue;
        const xs = nums.filter((v, i) => i % 2 === 0), ys = nums.filter((v, i) => i % 2 === 1);
        rects.push({ w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), x: Math.min(...xs), y: Math.min(...ys) });
      }
      return rects.filter((a) => Math.abs(a.w / a.h - 2) < 0.02 && rects.some((b) => b !== a && a.w > b.w && Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < 0.1 && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < 0.1)).length;
    }));
    await shot(page, '11-interior-' + i);
    await page.click('[data-cf-ieclose]');
  }
  ok(outlines[0] === 1, 'the room on the niche side: one niche outline with its inner line on the interior elevations (' + outlines[0] + ')');
  ok(outlines[1] === 0, 'the room on the other side of that wall shows none (' + outlines[1] + ')');

  console.log('== 11. A box recess from another program');
  const pyf = path.join(REPO, 'tools/detailcraft-test/venv/bin/python');
  if (!fs.existsSync(pyf)) ok(false, 'no venv with ifcopenshell to write the other program\'s file');
  else {
    await fresh('Elsewhere');
    await draw([seg([0, 0], [4000, 0])]);
    const dir = fs.mkdtempSync('/tmp/niche-foreign-'), inF = path.join(dir, 'wall.ifc'), outF = path.join(dir, 'foreign.ifc');
    const [d2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
    await d2.saveAs(inF);
    execFileSync(pyf, ['-I', path.join(REPO, 'tools/bimcraft-test/niche_foreign.py'), inF, outF]);
    await page.setInputFiles('[data-file]', outF);
    await page.waitForFunction(() => window.bimcraftPicture?.ext?.S?.data?.niches?.length === 2, null, { timeout: 60000 }).catch(() => {});
    await settled();
    const f = (await niches()).sort((a, b) => a.offset - b.offset);
    ok(f.length === 2 && near(f[0].width, 500) && near(f[0].height, 250) && near(f[0].sill, 900) && near(f[0].depth, 70) && f[0].face === 'left'
      && near(f[1].width, 400) && near(f[1].height, 600) && near(f[1].sill, 300) && near(f[1].depth, 50) && f[1].face === 'right',
    'opened: the two box recesses are niches with their sizes; the other two shapes are left (' + JSON.stringify(f.map((n) => [n.offset, n.width, n.height, n.sill, n.depth, n.face])) + ')');
    // a file opened from disk: Draw is pressed for the plan and the schedules
    await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); });
    await page.waitForSelector('[data-plan-wrap]:not([hidden])');
    await settled();
    await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
    const notNow = page.getByRole('button', { name: 'Not now' });
    if (await notNow.isVisible().catch(() => false)) await notNow.click();
    const hasRow = await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); if (!s) return 0; s.value = 'niches'; s.dispatchEvent(new Event('change')); return 1; });
    await settled();
    const rows = hasRow ? await page.$$eval('[data-msched] tbody tr', (r) => r.length) : 0;
    ok(rows === 2, 'the Niches schedule lists both (' + rows + ')');
    await shot(page, '12-foreign');
    tmpDirs.push(dir);   // removed after the browser has closed: the page still holds the opened file
  }
} catch (e) {
  fail++; console.log('  FAIL script: ' + (e.stack || e));
  await shot(page, 'zz-error').catch(() => {});
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
await browser.close();
for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
