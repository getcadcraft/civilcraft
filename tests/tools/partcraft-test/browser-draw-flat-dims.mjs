#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-draw-flat-dims.mjs — 0.16 MW.1109 in the lab page https://getcadcraft.com/lab/partcraft (headless Chromium, mesh kernel):
 * an Angle dimension to the axis of a slanted hole, and dimensions on a flat pattern view of a two-bend bracket (a hole, a slot,
 * a notch with a slanted edge).
 * gpu-run: --with public_html/assets/apps/partcraft/dev
 *   gpu-run: --with public_html/assets/apps/partcraft/dev
 * Run ONLY as:  flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1109 --lab --with public_html/assets/apps/partcraft/dev --timeout 600 -- tools/partcraft-test/browser-draw-flat-dims.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/mw1109/browser');
fs.mkdirSync(TMP, { recursive: true });

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const appProblems = () => h.problems.filter((p) => !/status of 429 \((Too Many Requests)?\)/.test(p));
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const settled = async () => { await wait(150); await built(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 20000 }); await wait(80); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const sheetOf = (id, u, v) => pc(([id, u, v]) => { const m = window.partcraft.drawing.sheet.maps[id]; return m ? m.toSheet(u, v) : null; }, [id, u, v]);
  const clickSheet = async (x, y) => { const p = await toScreen(x, y); await page.mouse.click(p[0], p[1]); await wait(130); };
  const at = async (id, u, v) => { const s = await sheetOf(id, u, v); if (!s) throw new Error('view not on the sheet: ' + id); await clickSheet(s[0], s[1]); };
  const off = async (id, u, v, dx, dy) => { const s = await sheetOf(id, u, v); await clickSheet(s[0] + dx, s[1] + dy); };
  const menu = async (cmd) => { await page.click('[data-dims-menu] > summary'); await page.click(`[data-dims-menu] [data-cmd="dr-${cmd}"]`); await wait(180); };
  const status = () => h.statusText();
  const T = async (name, fn) => { try { await fn(); } catch (e) { ok(false, name + ': ' + String(e.message).split('\n')[0] + ' | status: ' + await status().catch(() => '?') + ' | dims: ' + (await items().then((l) => l.map((x) => x.text).join(',')).catch(() => '?'))); await page.keyboard.press('Escape').catch(() => {}); await shot('fail-' + name.replace(/\W+/g, '-')).catch(() => {}); } };
  const items = () => pc(() => window.partcraft.drawing.sheet.dims.map((q) => ({ id: q.id, view: q.view, text: q.text, value: q.value, lost: !!q.lost, box: q.box })));
  /** A click beside a view (left of it, outside its box): where a single-pick figure is put. */
  const away = async (id) => { const m = await pc((id) => { const q = window.partcraft.drawing.sheet.maps[id]; return { x: q.x, y: q.y, w: q.w, h: q.h }; }, id); await clickSheet(m.x - 12, m.y + m.h / 2); };
  const last = async () => (await items()).at(-1);
  const panel = (name) => page.locator(`[data-props] [data-dim="${name}"]`).first();
  const press = async (name) => { await panel(name).click(); await settled(); };
  const select = async (id) => { const q = (await items()).find((x) => x.id === id); const p = await toScreen((q.box[0] + q.box[2]) / 2, (q.box[1] + q.box[3]) / 2); await page.mouse.click(p[0], p[1]); await wait(250); };
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
  const openPart = async (json) => { await pc((t) => window.partcraft.openText(t, 'MW1109.partcraft.json'), json); await built(); if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); } };
  const enter = async () => { await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 }); await settled(); };
  const setSheet = async () => { await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a2'); await settled(); await page.selectOption('[data-props] [data-draw="sheet-scale"]', '1'); await settled(); };

  // ------------------------------------------------ a block with a hole drilled at 30 degrees to its top face
  const block = (ang) => pc((ang) => {
    const { P, S } = window.partcraft; const part = P.newPart('Block'); const id = (x) => (typeof x === 'object' ? x.id : x);
    const a = S.newSketch(); const r = S.addRect(a, [0, 0], [100, 50]); const bottom = r.lines[0], right = r.lines[1];
    const o = a.entities.find((e) => e.id === a.entities.find((q) => q.id === bottom).p1);
    S.addConstraint(a, 'coincident', [o.id, 'O']); S.addConstraint(a, 'distance', [bottom]); S.addConstraint(a, 'distance', [right]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 25, 0);
    const rad = ang * Math.PI / 180;
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [50, 20, -25], n: [Math.cos(rad), Math.sin(rad), 0] }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true, kind: 'simple' });
    return P.toJSON(part);
  }, ang);

  console.log('\n== MW.1109 angle to the axis of a round face');
  await openPart(await block(30));
  await enter(); await setSheet();
  let q = null, dimId = null;
  await T('angle', async () => {
  await menu('dimangle');
  await at('front', 20, 11.55);   // over the hole seen from the side (not on an edge)
  ok(/second edge or round face/i.test(await status()), 'the hole taken as the first leg: the status asks for the second edge or round face: ' + await status());
  await at('front', 5, 20);        // the top edge
  ok(/place|click/i.test(await status()), 'the top edge as the second leg: ' + await status());
  await off('front', 50, 24, 0, 0); await settled();
  q = await last();
  ok(q?.text === '30°', 'the angle between the hole and the top face reads 30°: ' + q?.text);
  dimId = q.id;
  ok((await pc(() => (window.partcraft.part.drawing.marks || []).length)) === 0, 'no center line on the sheet');
  await shot('mw1109-angle30');
  // a click on an edge over the round face still takes the edge: hole axis and the top edge near each other
  await menu('dimangle'); await at('front', 34.6, 19.8);
  ok(/second edge\.$/i.test((await status()).trim()), 'a click on the edge that lies over the round face takes the edge: ' + await status());
  await page.keyboard.press('Escape'); await wait();
  // a hole seen end-on: the top view looks along y; a vertical hole in a second block would show a circle. Here the circle at the top face rim is an ellipse, so use the part change below.
  // change the hole to 40 degrees and update the drawing
  await pc(() => window.partcraft.leaveDrawing());
  const sid = await pc(() => window.partcraft.part.features.filter((f) => f.type === 'sketch').at(-1).id);
  await pc((sid) => window.partcraft.commit('Edit', () => { const f = window.partcraft.P.featureById(window.partcraft.part, sid); const r = 40 * Math.PI / 180; f.plane.n = [Math.cos(r), Math.sin(r), 0]; }), sid);
  await built(); await enter();
  q = (await items()).find((x) => x.id === dimId);
  ok(q && q.text === '40°' && !q.lost, 'the hole changed to 40°: the same dimension reads ' + q?.text);
  await press('update').catch(() => {});
  await shot('mw1109-angle40');
  const pdf0 = await download(() => tool('dr-pdf'));
  { const t0 = spawnSync('pdftotext', ['-layout', pdf0, '-'], { encoding: 'utf8' }).stdout || ''; ok(fs.statSync(pdf0).size > 3000 && (t0 === '' || /40/.test(t0)), 'the PDF is written' + (t0 ? ' with the figure 40' : ' (no pdftotext on the workstation)')); }

  });

  // ------------------------------------------------ the bracket and its flat pattern
  console.log('\n== MW.1109 dimensions on a flat pattern view');
  await pc(() => window.partcraft.leaveDrawing());
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Bracket'); const a = S.newSketch(); const id = (x) => (typeof x === 'object' ? x.id : x);
    const p = [S.addPoint(a, 0, 40), S.addPoint(a, 0, 0), S.addPoint(a, 60, 0), S.addPoint(a, 60, 40)].map(id);
    S.addLine(a, p[0], p[1]); S.addLine(a, p[1], p[2]); S.addLine(a, p[2], p[3]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a }); P.addFeature(part, 'sheetbase', { sketch: s.id });
    const cut = (fn) => { const c = S.newSketch(); fn(c); const sc = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: c }); return P.addFeature(part, 'extrude', { sketch: sc.id, depth: 10, op: 'cut', end: 'mid' }); };
    cut((c) => { S.addCircle(c, [30, -15], 3); });
    cut((c) => { const p1 = id(S.addPoint(c, 26, -32)), p2 = id(S.addPoint(c, 34, -32)), p3 = id(S.addPoint(c, 34, -40)), p4 = id(S.addPoint(c, 26, -40)), c1 = id(S.addPoint(c, 30, -32)), c2 = id(S.addPoint(c, 30, -40)); S.addLine(c, p2, p3); S.addLine(c, p4, p1); S.addArc(c, c1, p2, p1); S.addArc(c, c2, p4, p3); });
    cut((c) => { const q = [S.addPoint(c, 45, 0), S.addPoint(c, 55, 0), S.addPoint(c, 55, -10)].map(id); S.addLine(c, q[0], q[1]); S.addLine(c, q[1], q[2]); S.addLine(c, q[2], q[0]); });
    return P.toJSON(part);
  });
  await openPart(json);
  await enter(); await setSheet();
  await menu('dimangle').catch(() => {});
  await page.keyboard.press('Escape'); await wait();
  await page.click('[data-drawing-menu] > summary'); await page.click('[data-drawing-menu] [data-cmd="dr-flat"]'); await wait(300);
  await page.waitForFunction(() => window.partcraft.drawing?.sheet?.maps && Object.keys(window.partcraft.drawing.sheet.maps).some((k) => /^v/.test(k)), null, { timeout: 40000 });
  await settled();
  const vid = await pc(() => Object.keys(window.partcraft.drawing.sheet.maps).find((k) => /^v/.test(k)));
  const fl = await pc(() => window.partcraft.drawing.data.flat);
  ok(fl && fl.bends.length === 2 && fl.segs.some((s) => s.type === 'circle'), 'the flat pattern view is on the sheet with two bends and a hole');
  const hole = fl.segs.find((s) => s.type === 'circle');
  const arcs = fl.segs.filter((s) => s.type === 'arc');
  const lines = fl.segs.filter((s) => s.type === 'line');
  const arc = arcs[0], am = ((arc.a0 + (((arc.a1 - arc.a0) % 360) + 360) % 360 / 2) * Math.PI) / 180;
  const edgeLeft = lines.find((l) => Math.abs(l.a[0]) < 1e-6 && Math.abs(l.b[0]) < 1e-6);
  const slant = lines.find((l) => Math.abs(Math.abs(l.b[0] - l.a[0]) - Math.abs(l.b[1] - l.a[1])) < 1e-3 && Math.abs(l.b[0] - l.a[0]) > 1);
  const bend1 = fl.bends[0], bend2 = fl.bends[1];
  ok(!!edgeLeft && !!slant, 'the pattern has a straight left edge and a slanted edge (the notch)');
  let dHole = null, L = 0, bx = 0, hole2 = null;
  await T('flat-dia', async () => {
  // Diameter of the hole by the smart Dimension
  await menu('dim'); await at(vid, hole.c[0] + hole.r, hole.c[1]); await away(vid); await settled();
  q = await last();
  ok(q?.text === 'Ø6' && !q.lost, 'a click on the hole gives its diameter: ' + q?.text);
  dHole = q.id;
  await shot('mw1109-flat-dia');
  });
  await T('flat-slot', async () => {
  // a slot end: R
  await menu('dim'); await at(vid, arc.c[0] + arc.r * Math.cos(am), arc.c[1] + arc.r * Math.sin(am)); await away(vid); await settled();
  q = await last(); ok(q?.text === 'R4', 'a click on a slot end gives its radius: ' + q?.text);
  });
  await T('flat-len', async () => {
  // length of an edge
  L = Math.hypot(edgeLeft.b[0] - edgeLeft.a[0], edgeLeft.b[1] - edgeLeft.a[1]);
  await menu('dim'); await at(vid, 0, (edgeLeft.a[1] + edgeLeft.b[1]) / 2); await away(vid); await settled();
  q = await last(); ok(q && Math.abs(q.value - L) < 1e-3, 'one click on an edge gives its length: ' + q?.text + ' (' + L.toFixed(2) + ')');
  });
  await T('flat-edge-bend', async () => {
  // edge to bend line
  bx = bend1.a[0];
  await menu('dim'); await at(vid, 0, L / 2); await at(vid, bx, L / 2); await off(vid, bx / 2, L / 2, 0, 14); await settled();
  q = await last(); ok(q && Math.abs(q.value - bx) < 1e-3, 'an edge then a parallel bend line: the distance ' + q?.text + ' (' + bx.toFixed(2) + ')');
  const dBend = q.id;
  });
  await T('flat-angle', async () => {
  // bend line to the slanted edge: the angle
  const mid = [(slant.a[0] + slant.b[0]) / 2, (slant.a[1] + slant.b[1]) / 2];
  await menu('dimangle'); await at(vid, bend2.a[0], 35); await at(vid, mid[0], mid[1]);
  const slantUp = slant.b[1] > slant.a[1] ? slant.b[0] > slant.a[0] : slant.a[0] > slant.b[0];
  await off(vid, bend2.a[0] + (slantUp ? 2 : -2), 20, 0, 0); await settled();
  q = await last();
  ok(q && /^(45|135)°$/.test(q.text), 'bend line and slanted edge: the angle ' + q?.text);
  if (q.text !== '45°') { await select(q.id); await press('flip'); q = await last(); }
  ok(q.text === '45°', 'Flip to the other angle: ' + q.text);
  await shot('mw1109-flat-all');
  });
  await T('flat-scale', async () => {
  // view scale 1:2: the figures are the same
  const before = (await items()).map((x) => x.text).join('|');
  await pc((vid) => window.partcraft.commit('Scale', () => { const d = window.partcraft.part.drawing; d.layout ||= {}; d.layout[vid] = { ...(d.layout[vid] || {}), scale: 0.5 }; }), vid);
  await settled();
  const s2 = await pc((vid) => window.partcraft.drawing.sheet.maps[vid].s, vid);
  const after = (await items()).map((x) => x.text).join('|');
  ok(Math.abs(s2 - 0.5) < 1e-9 && after === before, 'at 1:2 the figures are the same: ' + after);
  await shot('mw1109-flat-half');
  });
  await T('flat-pdf', async () => {
  // PDF and DXF carry them
  const pdf = await download(() => tool('dr-pdf'));
  const txt = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
  ok(fs.statSync(pdf).size > 3000 && (txt === '' || /R4/.test(txt)), 'the PDF is written' + (txt ? ' and carries the new dimensions: ' + (txt.match(/R4|Ø6|⌀6/g) || []).join(' ') : ' (no pdftotext on the workstation: its text is not read)'));
  const dxf = await download(() => tool('dr-dxf')).catch(() => null);
  if (dxf) ok(/R4|Ø6|%%c6|\\U\+00D8/.test(fs.readFileSync(dxf, 'latin1')), 'the DXF carries them');
  });
  await T('flat-lost', async () => {
  // the hole made larger: flagged, then attached again
  await pc(() => window.partcraft.leaveDrawing());
  await pc(() => window.partcraft.commit('Edit', () => { const { part, P } = window.partcraft; const f = part.features.filter((x) => x.type === 'sketch')[1]; const c = f.sketch.entities.find((e) => e.type === 'circle'); c.r = 4; }));
  await built(); await enter();
  q = (await items()).find((x) => x.id === dHole);
  ok(q && q.lost && /\(\?\)/.test(q.text), 'the hole made larger: its diameter is flagged: ' + q?.text);
  await press('check');
  await page.click('[data-props] [data-draw-check] li[data-problem="dim_lost"] button'); await settled();
  await press('attach');
  ok(/circle|hole/i.test(await status()), 'Attach again asks for the circle: ' + await status());
  hole2 = (await pc(() => window.partcraft.drawing.data.flat)).segs.find((s) => s.type === 'circle');
  await at(vid, hole2.c[0] + hole2.r, hole2.c[1]); await settled();
  q = (await items()).find((x) => x.id === dHole);
  ok(q && !q.lost && q.text === 'Ø8', 'Attach again on the hole clears the flag: ' + q?.text);
  await shot('mw1109-flat-lost');
  });
  await T('flat-callout', async () => {
  // Hole callout on a flat view answers in words
  await menu('callout'); await at(vid, hole2.c[0] + hole2.r, hole2.c[1]);
  ok(/circle|Hole/i.test(await status()), 'Hole callout on a flat pattern view answers in words: ' + await status());
  await page.keyboard.press('Escape');
  });
  // a hole seen end-on (a plate with a Ø30 hole through it, the top view looks along the hole): the Angle tool says it needs the face from the side.
  // (A click within 1.5 mm of a point of the outline takes that point, and the circle is only found within 2.5 mm of its rim: the click is 2 mm inside the rim, 13 mm from the centre.)
  await T('endon', async () => {
    await pc(() => window.partcraft.leaveDrawing());
    const plate = await pc(() => {
      const { P, S } = window.partcraft; const part = P.newPart('Plate'); const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      const c = S.newSketch(); S.addCircle(c, [50, 25], 15);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: c }); P.addFeature(part, 'extrude', { sketch: s2.id, depth: 60, op: 'cut', end: 'mid' });
      return P.toJSON(part);
    });
    await openPart(plate); await enter(); await setSheet();
    await menu('dimangle'); await at('top', 63, 25);
    ok(/seen from the side|end-on/i.test(await status()), 'a hole seen end-on: the Angle tool says it needs the face from the side: ' + await status());
    await page.keyboard.press('Escape'); await wait();
  });
  ok(appProblems().length === 0, 'no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw1109/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
