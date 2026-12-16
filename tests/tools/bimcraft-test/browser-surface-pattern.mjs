#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-surface-pattern.mjs — MW.706 on the real /lab/bimcraft page: a material's Surface pattern drawn on the faces an elevation sees;
 * Align pattern (start point and an edge) in the elevation; typed start point and angle; Reset; Properties of the wall; kept in the saved
 * IFC; the elevation on a sheet and its PDF; DXF hatch with the base point and angle; and a hatch region on a plan turned on a sheet.
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 900 node tools/bimcraft-test/browser-surface-pattern.mjs [--shots <dir>] [--url /lab/bimcraft?workspace=pro-cad1]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { openLab } from './bk-page.mjs';

const ui = process.argv.indexOf('--url');
const L = await openLab({ tag: 'bimmw706s', units: 'mm', viewport: { width: 1600, height: 1100 }, ...(ui > 0 ? { url: process.argv[ui + 1] } : {}) });
const { page, ok, inPage } = L;
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mw706s-'));
const APP = '/assets/apps/bimcraft/dev/';
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;
const commit = async (mod, fn, spec) => { await inPage(async ([u, f, s]) => { const m = await import(u); window.bimcraftRes.api.commit(m[f](s), { label: 'Test', verb: 'Placed' }); }, [APP + mod, fn, spec]); await L.settled(); };
const download = async (act) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), act()]); const p = path.join(OUT, dl.suggestedFilename().replace(/[^\w.-]/g, '_')); await dl.saveAs(p); return fs.readFileSync(p); };
/** The straight strokes of a PDF that run at `deg` degrees (either way up). */
const pdfAt = (buf, ...degs) => {
  const s = buf.toString('latin1'); const n = degs.map(() => 0); let all = 0;
  for (const m of s.matchAll(/<<([^>]*(?:>(?!>)[^>]*)*)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let body = Buffer.from(m[2], 'latin1');
    if (/FlateDecode/.test(m[1])) { try { body = zlib.inflateSync(body); } catch (e) { continue; } }
    for (const l of body.toString('latin1').matchAll(/(-?[\d.]+) (-?[\d.]+) m\s+(-?[\d.]+) (-?[\d.]+) l\b/g)) {
      const dx = l[3] - l[1], dy = l[4] - l[2];
      if (Math.hypot(dx, dy) < 2) continue;
      all++;
      degs.forEach((deg, i) => { if (Math.abs(((Math.atan2(dy, dx) * 180 / Math.PI - deg) % 180 + 270) % 180 - 90) < 0.6) n[i]++; });
    }
  }
  return { n, all };
};
const faces = () => inPage(() => (window.bimcraftElevSurface?.faces() || []).map((f) => ({ guid: f.guid, side: f.side, at: f.at, segs: f.segs.length / 4, loops: f.loops.length, place: !!f.place, color: f.color })));
const viewScreen = ([x, y]) => inPage(([x, y]) => { const svg = document.querySelector('[data-ev-svg]'), m = svg.getScreenCTM(), p = new DOMPoint(x, -y).matrixTransform(m); return [p.x, p.y]; }, [x, y]);
const viewClick = async (pt) => { const [sx, sy] = await viewScreen(pt); await page.mouse.move(sx, sy, { steps: 2 }); await page.mouse.click(sx, sy); await page.waitForTimeout(250); };
const settle2 = async () => { await page.waitForTimeout(900); await L.settled(); };

let code = 1;
try {
  console.log('== 1 a building, a material with a surface pattern');
  await L.newBuilding({ name: 'Surface', levels: 1, height: '3000 mm' });
  const level = await inPage(() => { const S = window.bimcraftPlan.state; return S.data.levels.find((l) => l.id === S.level).guid; });
  await commit('model-ops.js', 'drawWalls', { storey: level, typeKey: 'concrete-200', extSide: 'right', segs: [[[0, 0], [8000, 0]], [[8000, 0], [8000, 5000]], [[8000, 5000], [0, 5000]], [[0, 5000], [0, 0]]].map(([a, b]) => ({ a, b })), height: 3000 });
  const info = await inPage(() => { const w = window.bimcraftPlan.state.data.walls[0]; return { id: w.id, guid: w.guid, layers: w.assembly.layers.map((l) => [l.materialId, l.t]) }; });
  console.log('   wall layers', JSON.stringify(info.layers));
  const mats = [...new Set([info.layers[0][0], info.layers[info.layers.length - 1][0]])];
  for (const id of mats) {
    await inPage(() => document.querySelector('[data-materials-menu]').click());
    await page.waitForSelector('[data-material-library]', { state: 'attached' });
    await inPage((mid) => { const d = document.querySelector('[data-material-library]'), s = d.querySelector('select'); s.value = mid; s.dispatchEvent(new Event('change', { bubbles: true })); }, id);
    await page.waitForTimeout(300);
    ok(await page.isVisible('[data-material-surface-pattern]'), 'the material library has Surface pattern');
    await inPage(() => { const s = document.querySelector('[data-material-surface-pattern]'); s.value = 'cross'; s.dispatchEvent(new Event('input', { bubbles: true })); const c = document.querySelector('[data-material-surface-color]'); c.value = '#b03000'; c.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.click('[data-material-save]');
    await page.waitForSelector('[data-material-library]', { state: 'detached', timeout: 20000 });
    await L.settled();
  }
  const saved1 = await inPage(async (ids) => { const R = await import('/assets/apps/bimcraft/dev/project-materials.js'), MW = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftRes.api.ed(); return R.readMaterials(new MW.ModelWriter(e.W, e.api, e.mid)).filter((m) => ids.includes(m.id)).map((m) => [m.surfacePattern, m.surfaceColor]); }, mats);
  ok(saved1.length === mats.length && saved1.every((m) => m[0] === 'cross' && m[1] === '#b03000'), 'saved in the project materials', saved1);

  console.log('== 2 the south elevation shows it');
  await inPage(() => window.bimcraftElevEdit.open('elevation:south'));
  await page.waitForSelector('[data-ev-dialog]', { timeout: 20000 });
  await page.waitForSelector('[data-ev-surface]', { state: 'attached', timeout: 30000 });
  let F = await faces();
  ok(F.length >= 1 && F[0].segs > 20 && F[0].place && F[0].color === '#b03000', 'a face seen has strokes and a hatch place', F);
  ok(await page.isVisible('[data-evsf-row]') && await page.isVisible('[data-ev-tool="sface"]'), 'the Align pattern row shows');
  await L.shot('mw706-1-elevation');
  const stroke = await inPage(() => getComputedStyle(document.querySelector('[data-ev-surface]')).stroke);
  ok(/176, 48, 0/.test(stroke), 'drawn in the pattern color', stroke);

  console.log('== 3 Align pattern: a start point, then an edge (20 degrees)');
  await page.click('[data-ev-tool="sface"]');
  const c0 = await inPage(() => { const f = window.bimcraftElevSurface.faces()[0], l = f.loops[Math.floor(f.loops.length / 2)]; return [(l[0][0] + l[1][0] + l[2][0]) / 3, (l[0][1] + l[1][1] + l[2][1]) / 3]; });
  await viewClick(c0);
  ok(/edge/i.test(await page.textContent('[data-ev-hint]')), 'it asks for an edge next', await page.textContent('[data-ev-hint]'));
  ok(await page.locator('[data-evsf-start]').count() === 1, 'the start point is marked');
  await viewClick([c0[0] + 1000, c0[1] + 1000 * Math.tan(20 * Math.PI / 180)]);
  await settle2();
  F = await faces();
  ok(near(F[0].at.angle, 20, 0.5), 'the angle is 20', F[0].at);
  ok(Math.abs(F[0].at.origin[0]) > 0 || Math.abs(F[0].at.origin[1]) > 0, 'the start point is kept', F[0].at);
  await L.shot('mw706-2-aligned');
  const placed = F[0].at;

  console.log('== 4 typed values and Reset');
  await page.fill('[data-evsf-angle]', '15'); await page.press('[data-evsf-angle]', 'Enter'); await settle2();
  F = await faces();
  ok(near(F[0].at.angle, 15, 1e-6), 'typed angle 15', F[0].at);
  await page.fill('[data-evsf-x]', '250'); await page.press('[data-evsf-x]', 'Enter'); await settle2();
  F = await faces();
  ok(near(F[0].at.origin[0], 250, 1e-3) && near(F[0].at.angle, 15, 1e-6), 'typed start X 250, angle stays', F[0].at);
  await page.fill('[data-evsf-angle]', '40'); await page.press('[data-evsf-angle]', 'Enter'); await settle2();
  const s40 = (await faces())[0];
  ok(near(s40.at.angle, 40, 1e-6), 'angle 40 for the rest');

  console.log('== 5 kept in the file');
  const txt = await inPage(() => new TextDecoder('latin1').decode(window.bimcraftRes.api.ed().save()));
  ok(/CadCraft_SurfacePattern/.test(txt) && /'(Left|Right)Angle'/.test(txt) && /'(Left|Right)X'/.test(txt), 'the saved IFC holds CadCraft_SurfacePattern with X, Y and Angle for the face');

  console.log('== 6 the elevation on a sheet, its PDF, DXF and DWG');
  const sheetBytes = await (async () => {
    await page.click('[data-ev-close]').catch(() => {});
    await inPage(() => window.bimcraftViews.api.openSheet(null));
    await page.waitForSelector('[data-sh-dialog][open]');
    await page.fill('[data-sh-dialog] [data-sh-number]', 'A-706');
    await page.click('[data-sh-dialog] [data-sh-add="elevation:south"]'); await page.waitForTimeout(900);
    await page.fill('[data-sh-dialog] [data-sh-scale-typed]', '1:50'); await page.press('[data-sh-dialog] [data-sh-scale-typed]', 'Enter'); await page.waitForTimeout(900);
    await L.shot('mw706-3-sheet');
    return download(() => page.click('[data-sh-dialog] [data-sh-pdf]'));
  })();
  const pa = pdfAt(sheetBytes, 85, 95);
  ok(pa.n[0] + pa.n[1] > 20, 'the sheet PDF draws strokes at 45 + 40 = 85 degrees', pa);
  await page.click('[data-sh-dialog] button[value="cancel"]').catch(() => {});
  await page.waitForSelector('[data-sh-dialog]', { state: 'detached' }).catch(() => {});
  const cad = await inPage(async () => {
    const PC = await import('/assets/apps/bimcraft/dev/plan-cad.js'), A = window.bimcraftRes.api, input = A.ask ? A.ask('sheetInput') : A.sheetInput();
    const model = PC.setCad(input, { units: 'mm' });
    const hatches = model.blocks.flatMap((b) => b.entities).filter((e) => e.type === 'HATCH' && !e.solid && e.layer === 'A-ELEV-PATT');
    const dxf = new TextDecoder('latin1').decode(PC.cadFile(model, 'dxf').bytes), dwg = PC.cadFile(model, 'dwg').bytes.length;
    const deg = (a) => Math.round(a * 180 / Math.PI * 1000) / 1000, h = hatches.find((x) => Math.abs(deg(x.angle) - 40) < 0.01) || hatches[0];   // the aligned face (the other faces keep angle 0)
    return { n: hatches.length, all: hatches.map((x) => deg(x.angle)), angle: h ? deg(h.angle) : null, lines: h?.lines?.map((l) => deg(l.angle)), dxf: /A-ELEV-PATT/.test(dxf), dwg };
  });
  ok(cad.n >= 1 && near(cad.angle, 40, 0.01) && near(cad.lines[0], 85, 0.01) && cad.dxf && cad.dwg > 1000, 'DXF and DWG: a pattern hatch with base point and angle 40 (family 85)', JSON.stringify(cad));

  console.log('== 7 Properties of the wall');
  await L.tool('select'); await L.settled();
  await inPage(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(400);
  await L.frame(-2000, -2000, 12000, 9000);
  await L.mouseClick(4000, 0);
  await page.waitForSelector('[data-model-surface]', { state: 'attached', timeout: 20000 });
  ok(await page.isVisible('[data-surf-angle]'), 'a picked wall shows Surface pattern in Properties');
  const sides = await page.$$eval('[data-surf-side]', (n) => n.map((x) => x.dataset.surfSide));
  console.log('   sides', sides.join());
  const fld = '[data-surf-side="' + (sides.includes('Right') ? 'Right' : sides[0]) + '"] [data-surf-angle]';
  await page.fill(fld, '25'); await page.press(fld, 'Enter'); await settle2();
  await L.mouseClick(4000, 0); await page.waitForSelector(fld, { state: 'visible' });
  ok(await page.inputValue(fld) === '25', 'a typed angle 25 is kept for that face', await page.inputValue(fld));
  await L.shot('mw706-4-properties');
  await page.click('[data-surf-side="' + (sides.includes('Right') ? 'Right' : sides[0]) + '"] [data-surf-reset]'); await settle2();
  await L.mouseClick(4000, 0); await page.waitForSelector(fld, { state: 'visible' });
  ok(await page.inputValue(fld) === '0', 'Reset gives 0 again');

  console.log('== 8 a hatch region on a plan turned on a sheet');
  await L.tool('dhatch'); await L.frame(-2000, -2000, 12000, 9000);
  for (const [x, y] of [[1000, 1000], [4000, 1000], [4000, 3000], [1000, 3000]]) await L.mouseClick(x, y);
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Enter'); await L.settled();
  await L.tool('select');
  const sheetPdf = async (turn) => {
    await inPage(() => window.bimcraftViews.api.openSheet(null));
    await page.waitForSelector('[data-sh-dialog][open]');
    await page.fill('[data-sh-dialog] [data-sh-number]', 'A-70' + (turn || 7));
    await page.click('[data-sh-dialog] [data-sh-add^="plan:"]'); await page.waitForTimeout(700);
    if (turn) { await page.click('[data-sh-dialog] [data-sh-turn-step="' + turn + '"]'); await page.waitForTimeout(800); }
    const b = await download(() => page.click('[data-sh-dialog] [data-sh-pdf]'));
    await page.click('[data-sh-dialog] button[value="cancel"]'); await page.waitForSelector('[data-sh-dialog]', { state: 'detached' });
    return b;
  };
  const p0 = pdfAt(await sheetPdf(0), 45, 135), p90 = pdfAt(await sheetPdf(90), 45, 135);
  ok(p0.n[0] > 10 && p90.n[1] > 10 && p90.n[1] >= p0.n[0] - 2, 'the hatch region on a plan turned 90 on a sheet: strokes at 135 where there were 45', { p0: p0.n, p90: p90.n });
  code = L.done();
} catch (e) { console.log('ERROR', e.stack || e.message); await L.shot('mw706-error').catch(() => {}); }
finally { await L.close(); }
process.exit(code);
