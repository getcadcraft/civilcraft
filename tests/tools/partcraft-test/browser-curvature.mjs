#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-curvature.mjs — 0.14 MW.261 on https://getcadcraft.com/lab/partcraft: curvature at a clicked point and the Gaussian,
 * largest and smallest maps, with real clicks. Default: the mesh kernel on ready shapes; PC_EXACT=1: the exact kernel on
 * drawn and extruded / revolved bodies.
 *   node tools/partcraft-test/browser-curvature.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const EXACT = process.env.PC_EXACT === '1';
const { state } = cliArgs();
const h = await startHarness({ state, out: path.join(REPO, 'tmp/mw261/shots'), exact: EXACT });
const { page, ok, pc, built, shot } = h;
await h.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: h.BASE });
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };

const S = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/sketch.js'));
const P = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/part.js'));
/** The text of a part: a ready shape (mesh kernel) or the same body drawn (exact kernel). */
function partText(kind) {
  const part = P.newPart('Curv');
  if (!EXACT) P.addFeature(part, 'shape', { plane: { kind: 'base', name: 'top' }, ...{ cyl: { kind: 'cylinder', diameter: 20, height: 30 }, sph: { kind: 'sphere', diameter: 10 }, tor: { kind: 'torus', diameter: 30, diameter2: 6 } }[kind] });
  else {
    const sk = S.newSketch();
    if (kind === 'cyl') S.addCircle(sk, [0, 0], 10);
    else { S.addLine(sk, [0, -25], [0, 25], { construction: true }); if (kind === 'sph') { S.addArc(sk, [0, 0], [0, -5], [0, 5]); S.addLine(sk, [0, 5], [0, -5]); } else S.addCircle(sk, [15, 0], 3); }
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: kind === 'cyl' ? 'top' : 'front' }, sketch: sk });
    P.addFeature(part, kind === 'cyl' ? 'extrude' : 'revolve', kind === 'cyl' ? { sketch: f.id, depth: 30 } : { sketch: f.id });
  }
  return JSON.stringify(part);
}
const open = async (kind, view = 'iso') => {
  await pc((t) => window.partcraft.openText(t, 'Curv.partcraft.json'), partText(kind));
  await settle();
  await pc((v) => window.partcraft.view.view(v), view); await page.waitForTimeout(500);
};
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const clickAt = async (w) => { const [x, y] = await toPage(w); await page.mouse.move(x, y); await page.waitForTimeout(120); await page.mouse.click(x, y); await page.waitForTimeout(350); };
const box = () => pc(() => { const b = window.partcraft.regen.stats.bbox; return { min: b.min, max: b.max, mid: b.min.map((x, i) => (x + b.max[i]) / 2) }; });
/** The horizontal direction from the part toward the eye. */
const toward = () => pc(() => { const v = window.partcraft.view, d = new v.camera.position.constructor(); v.camera.getWorldDirection(d); const l = Math.hypot(d.x, d.z); return [-d.x / l, -d.z / l]; });
const menu = async () => { await page.click('.pc-tools [data-cmd="view-curvature"]', { timeout: 1500 }).catch(async () => { await page.locator('.pc-tools details:has([data-cmd="view-curvature"]) > summary').click(); await page.click('.pc-tools [data-cmd="view-curvature"]'); }); await page.waitForTimeout(300); };
const points = () => pc(() => [...document.querySelectorAll('[data-draft] [data-curv-point]')].map((li) => ({ n: li.dataset.curvPoint, source: li.querySelector('[data-curv-source]').textContent, v: [...li.querySelectorAll('dd')].map((d) => d.textContent) })));
const overlay = () => pc(() => window.partcraft.view.overlays.get('curv-points')?.userData.curvPoints || null);
const show = async (mode) => { await page.selectOption('[data-draft] [data-analysis-mode]', mode); await page.waitForTimeout(500); };
const colors = () => pc(() => { const a = window.partcraft.view.mesh.geometry.getAttribute('color'); if (!a) return null; let red = 0, blue = 0, pale = 0; for (let i = 0; i < a.count; i++) { const r = a.getX(i), b = a.getZ(i); if (r - b > 0.15) red++; else if (b - r > 0.15) blue++; else pale++; } return { red, blue, pale, n: a.count }; });
const note = () => pc(() => document.querySelector('[data-draft] [data-curv-limit]')?.textContent || '');

try {
  console.log(`\n== MW.261 curvature at a point (${EXACT ? 'exact' : 'mesh'} kernel)`);
  ok(await pc((e) => window.partcraft.useExact === e, EXACT), 'the page runs the ' + (EXACT ? 'exact' : 'mesh') + ' kernel');

  // 1. a cylinder 20 across
  await open('cyl');
  await menu();
  ok(await page.isVisible('[data-draft] [data-curv-hint]'), 'Views > Curvature: the card says to click the part');
  const opts = await page.$$eval('[data-draft] [data-analysis-mode] option', (o) => o.map((x) => x.textContent));
  ok(opts.join('|') === 'Draft angle|Zebra stripes|Mean curvature|Gaussian curvature|Largest curvature|Smallest curvature', 'Show lists: ' + opts.join(', '));
  let b = await box(), t = await toward();
  await clickAt([b.mid[0] + 10 * t[0], b.mid[1], b.mid[2] + 10 * t[1]]);
  let p = await points();
  ok(p.length === 1 && p[0].source === 'exact face', 'a click on the wall adds point 1, marked "' + p[0]?.source + '"');
  ok(p[0]?.v.join(' | ') === '0.1 1/mm (radius 10 mm) | 0 1/mm (straight) | 0.05 1/mm | 0 1/mm²', 'largest, smallest, mean, Gaussian: ' + p[0]?.v.join(' | '));
  let o = await overlay();
  ok(o?.length === 1 && Math.abs(o[0].dir1[1]) < 1e-6 && Math.abs(Math.abs(o[0].dir2[1]) - 1) < 1e-6, 'two direction lines at the mark: round ' + JSON.stringify(o?.[0].dir1?.map((x) => +x.toFixed(3))) + ' and along ' + JSON.stringify(o?.[0].dir2?.map((x) => +x.toFixed(3))));
  ok(await pc(() => !window.partcraft.pick), 'the click read the face and did not select it');
  await shot(`${EXACT ? 'x' : 'm'}1-cylinder-wall`);

  // 2. its end face
  await clickAt([b.mid[0] + 3, b.max[1], b.mid[2] + 2]);
  p = await points();
  ok(p.length === 2 && p[1].v.join(' | ') === '0 1/mm (straight) | 0 1/mm (straight) | 0 1/mm | 0 1/mm²' && p[1].source === 'exact face', 'the end face reads all zero: ' + p[1]?.v.join(' | '));

  // 4. Save CSV, Copy, and the diameter changed
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-curv-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').trim().split('\r\n');
  ok(/-curvature\.csv$/.test(dl.suggestedFilename()) && csv.length === 3 && csv[0].startsWith('Point,X (mm),Y (mm),Z (mm),Largest (1/mm)') && csv[1].split(',')[4] === '0.1' && csv[1].split(',')[5] === '10' && csv[1].endsWith('exact face'), `Save CSV: ${dl.suggestedFilename()} holds ${csv.length - 1} lines: ${csv[1]}`);
  await page.click('[data-curv-copy]'); await page.waitForTimeout(300);
  const clip = await pc(() => navigator.clipboard.readText());
  ok(/^1: Largest 0\.1 1\/mm \(radius 10 mm\); Smallest 0/.test(clip) && clip.split('\n').length === 2, 'Copy: ' + clip.split('\n')[0]);
  if (!EXACT) {
    await page.click('.pc-node[data-id]'); await page.waitForTimeout(300);   // the Cylinder in the tree
    const field = page.getByRole('textbox', { name: /^Diameter/ }).or(page.getByRole('spinbutton', { name: /^Diameter/ })).or(page.locator('[data-props] label:has-text("Diameter (mm)") input')).or(page.locator('label:has-text("Diameter (mm)") + input')).first();
    await field.fill('30'); await field.press('Enter'); await settle();
    if (!(await page.isVisible('[data-draft]'))) await menu();
    p = await points();
    ok(p.length === 2 && p[0].v[0] === '0.06667 1/mm (radius 15 mm)', 'diameter 30: the kept point follows: ' + p[0]?.v.join(' | '));
    o = await overlay();
    const r = Math.hypot(o[0].point[0] - b.mid[0], o[0].point[2] - b.mid[2]);
    ok(Math.abs(r - 15) < 0.02, `and its mark sits on the new wall (radius ${r.toFixed(3)})`);
    await shot('m4-diameter-30');
  }
  await page.click('[data-curv-remove="2"]'); await page.waitForTimeout(200);
  ok((await points()).length === 1 && (await overlay()).length === 1, 'the small x removes one point and its mark');
  await menu();
  ok(!(await page.isVisible('[data-draft]')) && !(await overlay()), 'Views > Curvature again closes the card and takes the marks away');
  await clickAt([b.mid[0], b.max[1], b.mid[2] + 4]);
  ok(await pc(() => window.partcraft.pick?.kind === 'face'), 'with the card closed a click selects the face as before');
  await menu();
  ok((await points()).length === 1, 'opened again: the kept point is still there');
  await page.click('[data-curv-clear]'); await page.waitForTimeout(200);
  ok((await points()).length === 0 && !(await overlay()), 'Clear removes every point');
  await clickAt([b.mid[0] + 2, b.max[1], b.mid[2] + 2]);

  // a sphere 10 across (another part: the points of the last one go)
  await open('sph');
  if (!(await page.isVisible('[data-draft]'))) await menu();
  ok((await points()).length === 0, 'another part: no points carried over');
  b = await box(); t = await toward();
  await clickAt([b.mid[0] + 5 * Math.SQRT1_2 * t[0], b.mid[1] + 5 * Math.SQRT1_2, b.mid[2] + 5 * Math.SQRT1_2 * t[1]]);
  p = await points();
  ok(p[0]?.v.join(' | ') === '0.2 1/mm (radius 5 mm) | 0.2 1/mm (radius 5 mm) | 0.2 1/mm | 0.04 1/mm²' && p[0].source === 'exact face', 'a sphere 10 across: ' + p[0]?.v.join(' | '));

  // 3. a torus, seen from the top
  await open('tor', 'top');
  if (!(await page.isVisible('[data-draft]'))) await menu();
  b = await box();
  await clickAt([b.mid[0] + 17, b.max[1], b.mid[2]]);
  await clickAt([b.mid[0] + 13, b.max[1], b.mid[2]]);
  p = await points();
  ok(p.length === 2 && parseFloat(p[0].v[3]) > 0 && parseFloat(p[1].v[3]) < 0, `a torus: Gaussian ${p[0]?.v[3]} on the outer side, ${p[1]?.v[3]} on the inner side`);
  await show('gauss');
  let c = await colors();
  ok(c && c.red > 0 && c.blue > 0, `the Gaussian map shows both colors (${c?.red} red, ${c?.blue} blue of ${c?.n} corners): ${await note()}`);
  ok((await points()).length === 2 && (await overlay()).length === 2, 'the points stay when the map changes');
  const [ox, oy] = await toPage([b.mid[0] + 15, b.max[1], b.mid[2] - 6]);
  await page.mouse.move(ox, oy); await page.waitForTimeout(400);
  ok(await pc(() => !window.partcraft.view.hover), 'the pointer over the part does not tint the map');
  await shot(`${EXACT ? 'x' : 'm'}3-torus-gauss`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(500);
  await shot(`${EXACT ? 'x' : 'm'}3-torus-gauss-iso`);
  await show('kmax'); c = await colors();
  ok(c && c.red > 0 && c.blue === 0, 'Largest curvature: red everywhere on a torus: ' + await note());
  await show('kmin'); c = await colors();
  ok(c && c.red > 0 && c.blue > 0, 'Smallest curvature: both colors: ' + await note());

  // 5. the older maps
  await show('curvature'); c = await colors();
  ok(c && c.red > 0 && /^Mean curvature at each point of the mesh/.test(await note()), 'the mean map works as before: ' + await note());
  await show('zebra'); c = await colors();
  ok(c && c.n > 0 && !(await overlay()) && (await points()).length === 0 && await page.isVisible('[data-zebra-stripes]'), 'zebra stripes work as before, without the points list or marks');
  await show('draft');
  ok(await page.isVisible('[data-draft-pull]'), 'the draft analysis card is unchanged');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  ok(!(await page.isVisible('[data-draft]')) && !(await colors()), 'Esc closes the card and the colors go');
  // a part that measures in inches, and a point whose face goes away (the rollback bar)
  const inch = JSON.parse(partText('cyl')); inch.measureUnits = { unit: 'in' };
  await pc((t) => window.partcraft.openText(t, 'Curv.partcraft.json'), JSON.stringify(inch)); await settle();
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(500);
  await menu();
  b = await box(); t = await toward();
  await clickAt([b.mid[0] + 10 * t[0], b.mid[1], b.mid[2] + 10 * t[1]]);
  p = await points();
  ok(p[0]?.v[0] === '2.54 1/in (radius 0.3937 in)', 'an inch part reads in inches: ' + p[0]?.v.join(' | '));
  if (!EXACT) {
    const two = P.newPart('Two');
    P.addFeature(two, 'shape', { plane: { kind: 'base', name: 'top' }, kind: 'box', length: 40, width: 30, height: 10 });
    P.addFeature(two, 'shape', { plane: { kind: 'base', name: 'top' }, kind: 'cylinder', diameter: 10, height: 30 });
    await pc((t) => window.partcraft.openText(t, 'Two.partcraft.json'), JSON.stringify(two)); await settle();
    await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(500);
    if (!(await page.isVisible('[data-draft]'))) await menu();
    t = await toward();
    await clickAt([5 * t[0], 24, 5 * t[1]]);
    ok((await points())[0]?.v[0] === '0.2 1/mm (radius 5 mm)', 'a point on a boss: ' + (await points())[0]?.v[0]);
    await page.locator('.pc-node[data-id]').first().focus(); await page.keyboard.press('['); await settle();
    const said = await pc(() => document.querySelector('[data-curv-dropped]')?.textContent || '');
    ok((await points()).length === 0 && !(await overlay()) && /Curvature point 1 was removed: its face is gone/.test(said), 'rolled back past the boss: the point goes, and the card says so: ' + said);
  }

  // ---------------------------------------------------------------- 0.14 MW.528 curvature hairs (exact kernel: fillets)
  if (EXACT) {
    console.log('\n== MW.528 curvature hairs');
    if (await page.isVisible('[data-draft]')) { await page.click('[data-draft-close]'); await page.waitForTimeout(300); }   // the analysis card of the section above would read a click as a point
    const hairsBtn = async () => { await page.click('.pc-tools [data-cmd="view-hairs"]', { timeout: 1500 }).catch(async () => { await page.locator('.pc-tools details:has([data-cmd="view-hairs"]) > summary').click(); await page.click('.pc-tools [data-cmd="view-hairs"]'); }); await page.waitForTimeout(500); };
    const hairs = () => pc(() => { const g = window.partcraft.view.overlays.get('curv-hairs'); const d = g?.userData.curvHairs; return d ? { ...d, feet: Array.from(d.feet), ends: Array.from(d.ends) } : null; });
    const hnote = () => pc(() => { const n = document.querySelector('[data-hairs] [data-hairs-note]'); return n ? { text: n.textContent, ...n.dataset } : null; });
    const boxPart = (r10) => { const part = P.newPart('Hairs'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [60, 40]);
      const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); const ex = P.addFeature(part, 'extrude', { sketch: f.id, depth: 20 }); return { part, ex }; };
    const edgesOf = async (part) => { await pc((t) => window.partcraft.openText(t, 'Hairs.partcraft.json'), JSON.stringify(part)); await settle(); return pc(() => window.partcraft.regen.edges.map((e) => ({ faces: e.faces, at: e.at }))); };
    const { part: A, ex } = boxPart();
    const E0 = await edgesOf(A);
    const topLong = E0.filter((e) => e.faces.includes(ex.id + '.end') && Math.abs(e.at[1] - 20) < 1e-6 && Math.abs(e.at[0] - 30) < 1e-6);   // the two long top edges
    const front = topLong.find((e) => Math.abs(e.at[2]) < 1e-6), back = topLong.find((e) => Math.abs(e.at[2] + 40) < 1e-6);
    ok(!!front && !!back, 'a box 60 × 40 × 20 has two long top edges');
    const f10 = P.addFeature(A, 'fillet', { edges: [front], r: 10 });
    P.addFeature(A, 'fillet', { edges: [back], r: 3 });
    await pc((t) => window.partcraft.openText(t, 'Hairs.partcraft.json'), JSON.stringify(A)); await settle();
    await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(500);
    ok(await pc(() => [...window.partcraft.regen.results.values()].every((r) => r.status === 'ok')), 'the box with a 10 mm and a 3 mm fillet builds');
    await hairsBtn();
    ok(await page.isVisible('[data-hairs]'), 'Views > Curvature hairs opens the card');
    let d = await hairs();
    ok(d && d.count > 50, 'hairs are drawn: ' + d?.count);
    const lenOf = (d, i) => Math.hypot(d.ends[i * 3] - d.feet[i * 3], d.ends[i * 3 + 1] - d.feet[i * 3 + 1], d.ends[i * 3 + 2] - d.feet[i * 3 + 2]);
    const region = (d, f) => { const out = []; for (let i = 0; i < d.count; i++) if (f(d.feet[i * 3], d.feet[i * 3 + 1], d.feet[i * 3 + 2])) out.push(i); return out; };
    const near10 = (x, y, z) => y > 10.05 && z > -9.95 && Math.hypot(y - 10, z + 10) > 9.9 && Math.hypot(y - 10, z + 10) < 10.1;   // on the 10 mm fillet
    const near3 = (x, y, z) => y > 17.05 && z < -37.05 && Math.hypot(y - 17, z + 37) > 2.9 && Math.hypot(y - 17, z + 37) < 3.1;
    const i10 = region(d, near10), i3 = region(d, near3), flatTop = region(d, (x, y, z) => Math.abs(y - 20) < 1e-6 && z < -10.5 && z > -36.5);
    const avg = (ix) => ix.reduce((s, i) => s + lenOf(d, i), 0) / Math.max(1, ix.length);
    ok(i10.length > 2 && i3.length > 2 && avg(i3) > avg(i10) * 2, `the 3 mm fillet has longer hairs than the 10 mm one (${i3.length} hairs ${avg(i3).toFixed(2)} vs ${i10.length} hairs ${avg(i10).toFixed(2)})`);
    ok(flatTop.length > 3 && flatTop.every((i) => lenOf(d, i) < 1e-6), `the flat top face has dots only (${flatTop.length} dots)`);
    const out = (ix, cy, cz) => ix.filter((i) => lenOf(d, i) > 1e-6).length > ix.length * 0.6 && ix.filter((i) => lenOf(d, i) > 1e-6).every((i) => { const dy = d.ends[i * 3 + 1] - d.feet[i * 3 + 1], dz = d.ends[i * 3 + 2] - d.feet[i * 3 + 2]; return dy * (d.feet[i * 3 + 1] - cy) + dz * (d.feet[i * 3 + 2] - cz) > 0; });
    ok(out(i10, 10, -10) && out(i3, 17, -37), 'on both fillets every hair points out');
    const n1 = await hnote();
    ok(n1 && Math.abs(Number(n1.hairsRadius) - 3) < 0.35, 'the card says the smallest radius is about 3 mm: ' + n1?.text);
    await shot('m528-1-fillets');
    // 4. the 10 mm fillet to 5: the hairs there get longer, the view is not chosen again
    const before = avg(i10);
    f10.r = 5;
    await pc((t) => window.partcraft.openText(t, 'Hairs.partcraft.json'), JSON.stringify(A)); await settle(); await page.waitForTimeout(500);
    d = await hairs();
    ok(!!d && await page.isVisible('[data-hairs]'), 'after the change the hairs and the card are still there');
    const near5 = (x, y, z) => y > 15.05 && z > -4.95 && Math.hypot(y - 15, z + 5) > 4.9 && Math.hypot(y - 15, z + 5) < 5.1;
    const i5 = region(d, near5), after = i5.reduce((s, i) => s + lenOf(d, i), 0) / Math.max(1, i5.length);
    ok(i5.length > 2 && after > before * 1.4 && out(i5, 15, -5), `the fillet changed to 5 mm: hairs ${before.toFixed(2)} → ${after.toFixed(2)} (scale ${d.scale.toFixed(2)}), still pointing out`);
    // 5. density and scale; one selected face
    const total = d.count;
    await page.selectOption('[data-hairs-density]', 'fine'); await page.waitForTimeout(500);
    const fine = await hairs();
    ok(fine.count > total * 1.5, `Density fine: more hairs (${total} → ${fine.count})`);
    await page.selectOption('[data-hairs-density]', 'medium'); await page.waitForTimeout(400);
    d = await hairs();
    const sc = d.scale, longest = (x) => { let m = 0; for (let i = 0; i < x.count; i++) m = Math.max(m, lenOf(x, i)); return m; }, l1 = longest(d);
    await page.selectOption('[data-hairs-scale-mode]', 'number'); await page.waitForTimeout(300);
    await page.fill('[data-hairs-scale]', String(sc / 2)); await page.press('[data-hairs-scale]', 'Enter'); await page.locator('[data-hairs-scale]').blur().catch(() => {}); await page.waitForTimeout(500);
    const half = await hairs();
    ok(Math.abs(longest(half) / l1 - 0.5) < 0.03, `Scale halved: the longest hair goes ${l1.toFixed(2)} → ${longest(half).toFixed(2)}`);
    await page.selectOption('[data-hairs-scale-mode]', 'auto'); await page.waitForTimeout(300);
    const face = await pc(() => window.partcraft.regen.faces.findIndex((f) => f.type === 'plane' && f.n && Math.abs(f.n[1] - 1) < 1e-6 && Math.abs(f.o[1] - 20) < 1e-6));
    const bb = await box();
    await clickAt([bb.mid[0], bb.max[1], bb.mid[2]]); await page.waitForTimeout(700);
    const one = await hairs();
    ok(face >= 0 && one.selection && one.count > 0 && one.count < total, `one face selected: hairs on that face only (${one.count} of ${total}); all flat: ${Array.from({ length: one.count }, (_, i) => lenOf(one, i)).every((x) => x < 1e-6)}`);
    await shot('m528-2-one-face');
    // 6. off
    await hairsBtn();
    ok(!(await hairs()) && !(await page.isVisible('[data-hairs]')), 'turned off: the hairs and the card are gone');
    // 3. a round pocket with a filleted floor: the hairs in the hollow fillet point into the part
    const { part: Q, ex: qx } = boxPart();
    const sk2 = S.newSketch(); S.addCircle(sk2, [30, 20], 10);
    const s2 = P.addFeature(Q, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk2 });
    const cut = P.addFeature(Q, 'extrude', { sketch: s2.id, op: 'cut', depth: 10, reverse: true });
    const E1 = await edgesOf(Q);
    const floor = E1.filter((e) => e.faces.some((n) => n.startsWith(cut.id + '.end')) && e.faces.some((n) => n.startsWith(cut.id + '.side')));
    ok(floor.length === 1, 'the pocket has one floor edge: ' + floor.length);
    P.addFeature(Q, 'fillet', { edges: floor, r: 3 });
    await pc((t) => window.partcraft.openText(t, 'Hairs.partcraft.json'), JSON.stringify(Q)); await settle();
    await hairsBtn();
    d = await hairs();
    // the floor fillet (r 3) is a ring: its centre line is 7 from the pocket axis and 7 up (the pocket is cut from the bottom face, 10 deep: its floor is at 10, so the fillet's centre line is at height 7)
    const rad = (i) => Math.hypot(d.feet[i * 3] - 30, d.feet[i * 3 + 2] + 20);
    const ring = region(d, (x, y, z) => { const r = Math.hypot(x - 30, z + 20), q = Math.hypot(r - 7, y - 7); return r > 7.05 && y > 7.05 && q > 2.6 && q < 3.1; });
    const into = ring.every((i) => { const r = rad(i), vr = r - 7, vy = d.feet[i * 3 + 1] - 7, hr = ((d.ends[i * 3] - d.feet[i * 3]) * (d.feet[i * 3] - 30) + (d.ends[i * 3 + 2] - d.feet[i * 3 + 2]) * (d.feet[i * 3 + 2] + 20)) / r, hy = d.ends[i * 3 + 1] - d.feet[i * 3 + 1]; return hr * vr + hy * vy > 0 && lenOf(d, i) > 1e-6; });
    ok(ring.length > 2 && into, `the hairs in the hollow floor fillet point into the part (${ring.length} hairs, away from the fillet's centre line)`);
    await shot('m528-3-pocket');
    await pc(() => window.partcraft.view.view('iso'));
    await hairsBtn();
  }
  const bad = h.problems.filter((x) => !/429/.test(x));
  ok(!bad.length, 'no console or page errors' + (bad.length ? ': ' + bad.slice(0, 4).join(' / ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
