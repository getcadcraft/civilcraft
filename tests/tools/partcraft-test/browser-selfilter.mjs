#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-selfilter.mjs: MW.10 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): the selection filter
 * (faces, edges, points, bodies, sketch items). Real mouse moves and clicks over a box; what the hover overlay is and what a click picks
 * are read back from the page for every filter; the key (Shift+F), the menu, the "on" look, a sketch, reference planes, a pick slot that
 * must stand aside, and (Exact Solids on) two separate bodies. First on the mesh kernel, then Exact Solids.
 *   PC_EXACT=0 node tools/partcraft-test/browser-selfilter.mjs [--state <file>] [--out <dir>]
 * The Library's own hourly connect limit answers 429 on the page now and then (one test admin for every lane): only those lines are excused.
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const numbers = {};

const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
/** What the hover overlay is: null, 'tris:N', 'edge' (tubes), 'point' (a ball). */
const hover = () => pc(() => {
  const o = window.partcraft.view.hover;
  if (!o) return null;
  if (o.isInstancedMesh) return 'edge';
  if (o.geometry.type === 'SphereGeometry') return 'point';
  return 'tris:' + o.geometry.attributes.position.count / 3;
});
const at = async (pt) => { await page.mouse.move(pt[0] + 2, pt[1] + 2); await page.mouse.move(pt[0], pt[1]); await page.waitForTimeout(280); return hover(); };
const click = async (pt) => { await page.mouse.move(pt[0], pt[1]); await page.waitForTimeout(150); await page.mouse.click(pt[0], pt[1]); await page.waitForTimeout(250); };
const picked = () => pc(() => { const p = window.partcraft.pick; return p ? { kind: p.kind, p: p.p, id: p.id, n: p.tris?.length ?? null, edge: p.edge } : null; });
const setF = (list) => pc((l) => window.partcraft.selFilter.set(l), list);
const active = () => pc(() => window.partcraft.selFilter.active);
const propsHead = () => pc(() => document.querySelector('[data-props-h]')?.textContent ?? document.querySelector('.pc-right h2, .pc-right .pc-h')?.textContent ?? '');

async function suite(label, P, S, exact) {
  const L = (s) => `[${label}] ${s}`;
  const front = { kind: 'base', name: 'front' };
  const load = async (part) => { await pc(([t]) => window.partcraft.openText(t, 'MW10.partcraft.json'), [P.toJSON(part)]); await built(); await page.waitForTimeout(400); };
  console.log(`\n== ${label}: a 40 x 30 x 20 box`);
  {
    const part = P.newPart('SF');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]);
    const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 20 });
    P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 30 });   // a reference plane just in front of the box, for "sketch items"
    await load(part);
    await pc(() => window.partcraft.view.view('iso')); await pc(() => window.partcraft.view.fit()); await page.waitForTimeout(400);
  }
  const verts = await pc(() => window.partcraft.view.vertexPoints());
  ok(verts.length === 8, L(`the part has 8 corners (${verts.length})`));
  const centre = await proj([20, 15, 20]);       // the middle of the front face
  const topEdge = await proj([20, 30, 20]);      // the edge between the front face and the top face
  const corner = await proj([40, 0, 20]);        // front, lower right: seen from the corner view
  // a corner that is behind the part: its pointer position is inside the picture of the part, so a "points" hover must not take it
  const hiddenVert = (await Promise.all(verts.map(async (v) => ({ v, s: await proj(v) })))).find(({ v }) => v[0] === 0 && v[1] === 0 && v[2] === 0);

  console.log(`\n== ${label}: the control, and no filter`);
  ok(await page.locator('.sf[data-selfilter]').count() === 1, L('one selection filter control on the view'));
  ok(/Select: All/.test(await page.textContent('[data-sf-text]')) && await page.getAttribute('[data-sf-button]', 'aria-pressed') === 'false', L('it says "Select: All" and is not pressed'));
  ok(await page.locator('[data-sf-outline]').isHidden(), L('no outline round the view while it is off'));
  ok(await at(centre) === 'tris:2' && await at(topEdge) === 'edge', L('off: the face lights as a face and the edge as an edge, as always'));
  await shot(`selfilter-${label}-1-off`);

  console.log(`\n== ${label}: the key and the "on" look`);
  await page.locator('canvas[data-gl]').focus().catch(() => {});
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'faces', L('Shift+F turns the filter on, with Faces'));
  ok(/Select: Faces only/.test(await page.textContent('[data-sf-text]')) && await page.getAttribute('[data-sf-button]', 'aria-pressed') === 'true', L('the button says "Select: Faces only" and is pressed'));
  ok(await page.locator('[data-sf-outline]').isVisible() && await pc(() => document.querySelector('.sf').parentElement.dataset.sfKinds === 'faces'), L('the outline round the view shows and the stage says which kind'));
  ok(/only Faces can be picked/.test(await h.statusText()), L('the status line says what the filter does: "' + (await h.statusText()).trim() + '"'));
  await shot(`selfilter-${label}-2-faces`);

  console.log(`\n== ${label}: Faces`);
  ok(await at(centre) === 'tris:2', L('hover on the face lights the face'));
  ok(await at(topEdge) === 'tris:2' || (await at(topEdge)) !== 'edge', L('hover on an edge lights a face, not the edge: ' + (await hover())));
  await click(centre);
  ok((await picked())?.kind === 'face', L('a click picks the face'));
  await click(topEdge);
  ok((await picked())?.kind === 'face', L('a click on an edge picks a face: ' + JSON.stringify(await picked())));
  ok(await at(await proj([200, 200, 200])) === null, L('hover on empty space lights nothing'));

  console.log(`\n== ${label}: Edges`);
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'edges', L('Shift+F again: Edges'));
  ok(await at(centre) === null, L('hover on a face lights nothing'));
  ok(await at(topEdge) === 'edge', L('hover on the edge lights the edge'));
  await click(centre);
  ok(await picked() === null, L('a click on a face picks nothing (and drops the old pick)'));
  await click(topEdge);
  ok((await picked())?.kind === 'edge', L('a click on the edge picks it: ' + JSON.stringify(await picked())));
  await shot(`selfilter-${label}-3-edges`);

  console.log(`\n== ${label}: Points`);
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'points', L('Shift+F again: Points'));
  ok(await at(centre) === null && await at(topEdge) === null, L('hover on a face or an edge lights nothing'));
  ok(await at(corner) === 'point', L('hover within a few pixels of a corner lights a ball there'));
  ok(await at(hiddenVert.s) === null, L('the corner behind the part (0, 0, 0) is not offered: ' + (await hover())));
  await shot(`selfilter-${label}-4-points`);
  await click(corner);
  const pp = await picked();
  ok(pp?.kind === 'point' && pp.p.join() === '40,0,20', L('a click picks the corner: ' + JSON.stringify(pp)));
  const panel = await pc(() => document.querySelector('.pc-right')?.innerText || '');
  ok(/Point/.test(panel) && /40(\.0+)? mm/.test(panel) && /20(\.0+)? mm/.test(panel), L('the right panel says Point with X 40, Y 0, Z 20 mm'));
  await pc(() => window.partcraft.view.setHover(null));

  console.log(`\n== ${label}: Bodies`);
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'bodies', L('Shift+F again: Bodies'));
  ok(await at(centre) === 'tris:12', L('hover on a face lights the whole body (12 triangles for the box): ' + (await hover())));
  ok(await at(topEdge) !== 'edge', L('an edge is not offered'));
  await click(centre);
  const bp = await picked();
  ok(bp?.kind === 'body' && bp.n === 12, L('a click picks the body: ' + JSON.stringify(bp)));
  const bpanel = await pc(() => document.querySelector('.pc-right')?.innerText || '');
  ok(/Body/.test(bpanel) && /24000(\.0+)? mm³/.test(bpanel), L('the right panel says Body with its volume (24000 mm³)'));
  await shot(`selfilter-${label}-5-bodies`);

  console.log(`\n== ${label}: Sketch items (reference planes and the like)`);
  // find the pixel of the reference plane's fill by looking for it with no filter
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'sketch', L('Shift+F again: Sketch items'));
  await page.keyboard.press('Shift+Alt+F');
  ok(!(await pc(() => window.partcraft.selFilter.isOn())), L('Shift+Alt+F: everything again (filter off)'));
  let planePt = null;
  const bb = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  for (let gy = 0.15; gy < 0.9 && !planePt; gy += 0.025) for (let gx = 0.05; gx < 0.95 && !planePt; gx += 0.025) {
    const k = await pc(([x, y]) => window.partcraft.view.pickAt(x, y)?.kind ?? null, [bb.x + bb.w * gx, bb.y + bb.h * gy]);
    if (k === 'ref') planePt = [bb.x + bb.w * gx, bb.y + bb.h * gy];
  }
  ok(!!planePt, L('with no filter the pointer finds the reference plane at ' + (planePt ? planePt.map(Math.round).join(', ') : 'nowhere')));
  const kindAt = (pt) => pc(([x, y]) => window.partcraft.view.pickAt(x, y)?.kind ?? null, pt);
  await setF(['faces']); ok(await kindAt(planePt) !== 'ref', L('Faces: the reference plane is passed over: ' + (await kindAt(planePt))));
  await setF(['edges']); ok(await kindAt(planePt) !== 'ref', L('Edges: the reference plane is passed over'));
  await setF(['sketch']); ok(await kindAt(planePt) === 'ref', L('Sketch items: the reference plane is picked'));
  ok(await kindAt(centre) === null, L('Sketch items: the box face is passed over'));
  await click(planePt);
  ok(await pc(() => window.partcraft.sel?.kind === 'feature'), L('a click on the plane selects it in the history'));
  await shot(`selfilter-${label}-6-sketch-items`);

  console.log(`\n== ${label}: the menu, two kinds at once`);
  await page.keyboard.press('Shift+Alt+F');
  await page.click('[data-sf-button]');
  ok(await page.locator('[data-sf-menu]').isVisible() && await page.locator('[data-sf-menu] input[type=checkbox]').count() === 5, L('the menu opens with five check boxes'));
  await page.check('[data-sf-menu] [data-sf="faces"]'); await page.check('[data-sf-menu] [data-sf="edges"]');
  ok((await active()).join() === 'faces,edges' && /Select: Faces, Edges only/.test(await page.textContent('[data-sf-text]')), L('Faces and Edges both on: "' + (await page.textContent('[data-sf-text]')) + '"'));
  await shot(`selfilter-${label}-7-menu`);
  await page.keyboard.press('Escape');
  await page.mouse.click(bb.x + 5, bb.y + bb.h - 5);
  ok(await page.locator('[data-sf-menu]').isHidden(), L('a click outside closes the menu'));
  ok(await at(centre) === 'tris:2' && await at(topEdge) === 'edge' && await at(corner) !== 'point', L('Faces + Edges: face and edge light, corners do not'));
  await page.click('[data-sf-button]'); await page.click('[data-sf-all]');
  ok(!(await pc(() => window.partcraft.selFilter.isOn())) && await at(topEdge) === 'edge', L('"Pick everything" in the menu turns it off'));
  await page.keyboard.press('Escape');

  console.log(`\n== ${label}: inside a sketch`);
  const sk2 = S.newSketch(); const ln = S.addLine(sk2, [5, 5], [25, 5]); const lone = S.addPoint(sk2, 15, 15);
  await pc(([t]) => window.partcraft.openText(t, 'MW10-sk.partcraft.json'), [P.toJSON((() => { const pt = P.newPart('Sk'); P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk2 }); return pt; })())]);
  await built();
  const sid = await pc(() => window.partcraft.part.features.find((f) => f.type === 'sketch').id);
  await pc((id) => window.partcraft.editSketch(id, true), sid);
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await page.waitForTimeout(300);
  const scr = await pc(([a, b, c]) => { const e = window.partcraft.editor; return [e.toScreen(a), e.toScreen(b), e.toScreen(c)]; }, [[5, 5], [15, 5], [15, 15]]);
  const [endPt, midLine, lonePt] = scr;
  const hit = (xy) => pc((xy) => { const e = window.partcraft.editor; return (() => { const h = e.hitAt(xy[0], xy[1]); return h ? h.id : null; })(); }, xy);
  await page.waitForTimeout(200);
  await page.keyboard.press('s');
  ok(await hit(lonePt) === lone && await hit(midLine) === ln.id, L(`no filter: the point (${lone}) and the line (${ln.id}) are found`));
  await setF(['points']); ok(await hit(lonePt) === lone && await hit(midLine) === null, L('Points: the point is found, the line is not (got ' + (await hit(lonePt)) + ', ' + (await hit(midLine)) + '; tool ' + (await pc(() => window.partcraft.editor.tool)) + ', filter ' + (await pc(() => JSON.stringify([window.partcraft.editor.selFilter.isOn(), window.partcraft.selFilter.active]))) + ')'));
  await setF(['edges']); ok(await hit(lonePt) === null && await hit(midLine) === ln.id, L('Edges: the line is found, the point is not'));
  await setF(['sketch']); ok(await hit(lonePt) === lone && await hit(midLine) === ln.id, L('Sketch items: both'));
  await setF(['faces']); ok(await hit(lonePt) === lone && await hit(midLine) === ln.id, L('Faces (says nothing about a sketch): both, as before'));
  ok(await pc(() => window.partcraft.editor.tool) === 'select', L('S: the Select tool (the filter works in it; the drawing tools pick what they need)'));
  await setF(['points']);
  const cv = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(cv.x + midLine[0], cv.y + midLine[1]);
  await page.waitForTimeout(200);
  ok(await pc(() => window.partcraft.editor.sel.size === 0), L('Points: a real click on the line selects nothing'));
  await page.mouse.click(cv.x + lonePt[0], cv.y + lonePt[1]);
  await page.waitForTimeout(200);
  ok(await pc((id) => [...window.partcraft.editor.sel].join() === id, lone), L('Points: a real click on the point selects it'));
  // a box drag over everything while Points is on takes only the points
  await pc(() => window.partcraft.editor.sel.clear());
  await page.mouse.move(cv.x + endPt[0] - 40, cv.y + lonePt[1] - 40); await page.mouse.down(); await page.mouse.move(cv.x + lonePt[0] + 200, cv.y + endPt[1] + 40, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(200);
  const boxSel = await pc(() => [...window.partcraft.editor.sel].sort());
  ok(boxSel.length === 3 && boxSel.every((i) => i.startsWith('p')) && !boxSel.includes(ln.id), L('Points: a box round everything takes the three points and not the line: ' + boxSel.join()));
  await setF(['edges']);
  await pc(() => window.partcraft.editor.sel.clear());
  await page.mouse.move(cv.x + endPt[0] - 40, cv.y + lonePt[1] - 40); await page.mouse.down(); await page.mouse.move(cv.x + lonePt[0] + 200, cv.y + endPt[1] + 40, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(200);
  ok(await pc(() => [...window.partcraft.editor.sel].join()) === ln.id, L('Edges: the same box takes only the line'));
  await shot(`selfilter-${label}-8-sketch`);
  await page.keyboard.press('Shift+Alt+F');
  await pc(() => window.partcraft.exitSketch());
  await page.waitForFunction(() => window.partcraft.mode === 'model');

  console.log(`\n== ${label}: a waiting pick slot stands aside`);
  {
    await setF(['points']);   // the sketch-only part from above (no solid: the base planes are drawn in full, and no hint card covers the view)
    await page.mouse.click(bb.x + bb.w - 30, bb.y + bb.h - 30); await page.waitForTimeout(200);   // nothing selected: Sketch will ask for a plane
    ok(await pc(() => window.partcraft.view.selFilter.isOn()), L('the filter is in force in the part view'));
    await page.click('.pc-tools [data-cmd="sketch"]');
    ok(await pc(() => !window.partcraft.view.selFilter.isOn()), L('after Sketch (waiting for a plane) the filter stands aside'));
    let pl = null;
    for (let gy = 0.2; gy < 0.9 && !pl; gy += 0.05) for (let gx = 0.2; gx < 0.95 && !pl; gx += 0.05) {
      const k = await pc(([x, y]) => window.partcraft.view.pickAt(x, y)?.kind ?? null, [bb.x + bb.w * gx, bb.y + bb.h * gy]);
      if (k === 'plane') pl = [bb.x + bb.w * gx, bb.y + bb.h * gy];
    }
    ok(!!pl, L('a base plane can be picked although the Points filter is on'));
    await click(pl);
    await page.waitForFunction(() => window.partcraft.mode === 'sketch', null, { timeout: 5000 }).catch(() => {});
    ok(await pc(() => window.partcraft.mode === 'sketch'), L('the click started the sketch on that plane'));
    await pc(() => window.partcraft.exitSketch());
    await page.keyboard.press('Shift+Alt+F');
  }
  return numbers;
}

/** Two boxes that do not touch (4000 and 6000 mm³): the Bodies filter lights, picks and names one at a time; Edges and Points work beside it. */
async function bodies(label, P, S) {
  const L = (s) => `[${label}] ${s}`;
  console.log(`\n== ${label}: two separate bodies`);
  const front = { kind: 'base', name: 'front' };
  const part = P.newPart('Two');
  for (const [x0, x1] of [[0, 20], [40, 70]]) {
    const sk = S.newSketch(); S.addRect(sk, [x0, 0], [x1, 20]);
    const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 10 });
  }
  await pc(([t]) => window.partcraft.openText(t, 'MW10-two.partcraft.json'), [P.toJSON(part)]);
  await built(); await page.waitForTimeout(500);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(400);
  const r = await pc(() => ({ krn: window.partcraft.regen.krn ? window.partcraft.regen.krn.engine + '/' + window.partcraft.regen.krn.method : 'mesh', faceBody: !!window.partcraft.regen.faceBody, tris: window.partcraft.view.data.indices.length / 3 }));
  numbers[label] = r;
  const a = await proj([10, 20, 5]), b = await proj([55, 20, 5]);   // on the top (y = 20) face of each box
  await setF(['bodies']);
  const ha = await at(a), hb = await at(b);
  const na = +ha?.split(':')[1], nb = +hb?.split(':')[1];
  ok(ha?.startsWith('tris:') && hb?.startsWith('tris:') && na === 12 && nb === 12 && na + nb === r.tris, L(`hover on one box lights that body only (${ha}), the other box ${hb}, both together ${r.tris} (engine ${r.krn})`));
  await click(a);
  const p1 = await picked();
  const panel1 = await pc(() => document.querySelector('.pc-right')?.innerText || '');
  await click(b);
  const p2 = await picked();
  const panel2 = await pc(() => document.querySelector('.pc-right')?.innerText || '');
  ok(p1?.kind === 'body' && p2?.kind === 'body' && p1.n === 12 && p2.n === 12, L(`a click picks that body: ${JSON.stringify([p1, p2].map((x) => x && { id: x.id, n: x.n }))}`));
  ok(/4000(\.0+)? mm³/.test(panel1) && /6000(\.0+)? mm³/.test(panel2) && panel1 !== panel2, L('the panel gives each body its own volume: 4000 mm³ and 6000 mm³'));
  ok(/Body 1 of 2|Extrude/.test(panel1) && /Body 2 of 2|Extrude/.test(panel2), L('and its own name: ' + (panel1.match(/(Body \d of \d|Extrude\d[^\n]*)/) || [''])[0] + ' / ' + (panel2.match(/(Body \d of \d|Extrude\d[^\n]*)/) || [''])[0]));
  await shot(`selfilter-${label}-9-bodies`);
  await setF(['edges']); ok(await at(await proj([10, 20, 10])) === 'edge', L('Edges: an edge lights'));
  await setF(['points']); ok(await at(await proj([20, 0, 10])) === 'point', L('Points: a corner lights'));
  await setF([]);
}

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  ok(await pc(() => !(window.ccExactSolids && window.ccExactSolids.on)), 'mesh kernel run: Exact Solids is off');
  await suite('mesh', P, S, false);
  await bodies('mesh', P, S);
  ok(h.problems.filter((p) => !/status of 429/.test(p)).length === 0, 'no console errors on the mesh kernel (the Library\'s 429 lines excused)' + (h.problems.length ? ': ' + h.problems.length + ' line(s), ' + h.problems.filter((p) => !/status of 429/.test(p)).join(' | ') : ''));

  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is active');
  await pc(() => window.partcraft.exactReady && window.partcraft.exactReady());
  await bodies('exact', P, S);
  console.log('NUMBERS ' + JSON.stringify(numbers));
  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'no console errors (the Library\'s 429 lines excused: ' + (h.problems.length - bad.length) + ')' + (bad.length ? ':\n    ' + bad.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
