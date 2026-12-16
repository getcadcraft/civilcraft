#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fillet-mesh.mjs — 0.4 part 2, K.2b + K.4 on the page as it ships (the mesh kernel, no OpenCascade): edges of the
 * part are picked whole by clicks (Shift+click adds), Fillet rounds the two picked edges (radius from the panel; the volume
 * against the closed form to the faceting), the fillet follows a width change by the names of its edges, Shell opens the picked
 * top face (K.5), Chamfer with
 * nothing picked opens pick mode and builds a bevel, the history and the fillet's note say what the mesh kernel did.
 * 0.14 MW.136: a fillet sized by Width from the panel (a box edge, a 30-60-90 wedge, a parameter, save as script, save and
 * reload, an old radius fillet, faces at 175°, Width against Variable radius).
 *   node tools/partcraft-test/browser-fillet-mesh.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, tool, shot, F } = h;
const PI = Math.PI;
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const stats = async () => { await built(); return pc(() => window.partcraft.regen.stats); };
const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);

try {
  console.log('\n== mesh kernel: fillet and chamfer on edges picked in the view (K.2b, K.4)');
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const bp = P.newPart('Block');
  const s1 = P.addFeature(bp, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(100, 50).sk });
  P.addFeature(bp, 'extrude', { sketch: s1.id, depth: 20 });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(bp));
  let s = await stats();
  ok((await pc(() => window.partcraft.exact.state)) === 'off' && near(s.volume, 100000, 1e-3) && (await pc(() => !!window.partcraft.regen.named)), 'block opened on the mesh kernel, with named faces and edges');
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(100);
  const vert = await pc(() => window.partcraft.regen.edges.map((e, i) => ({ i, at: e.at, side: e.faces.every((n) => n.includes('.side:')) })).filter((e) => e.side));
  const clickEdge = async (at, shift) => { const [x, y] = await proj3(at); if (shift) await page.keyboard.down('Shift'); await page.mouse.click(x, y); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(40); };
  const e1 = vert.find((e) => near(e.at[0], 0, 1e-4) && near(e.at[2], 0, 1e-4)), e2 = vert.find((e) => near(e.at[0], 100, 1e-4) && near(e.at[2], 0, 1e-4));
  await clickEdge(e1.at, false);
  let pk = await pc(() => window.partcraft.pick);
  ok(pk && pk.kind === 'edge' && pk.edge === e1.i && near(pk.info.len, 20, 1e-4), `clicking an edge picks the whole edge (length ${pk?.info?.len?.toFixed(4)}, the two faces it joins)`);
  await clickEdge(e2.at, true);
  ok((await pc(() => window.partcraft.multi.length)) === 2, 'Shift+click adds the second edge');
  ok(!(await page.isDisabled('.pc-tools [data-cmd="fillet"]')) && !/not built/.test(await page.getAttribute('.pc-tools [data-cmd="fillet"]', 'title')), 'Fillet is on the toolbar as a working tool (no "not built yet")');
  await tool('fillet');
  const fil = await pc(() => window.partcraft.part.features.at(-1));
  ok(fil.type === 'fillet' && fil.edges.length === 2, 'Fillet makes a fillet of the two picked edges');
  const rIn = page.locator('.pc-right [data-param-key$=".r"]');
  await rIn.fill('5'); await rIn.press('Enter');
  s = await stats();
  const corner = (25 - 25 * PI / 4) * 20;
  ok(Math.abs(s.volume - (100000 - 2 * corner)) / (2 * corner) < 0.01, `radius 5: 100000 − 2·(5² − 25π/4)·20 = ${(100000 - 2 * corner).toFixed(3)} (${s.volume.toFixed(3)}; the rounds are faceted)`);
  // (0.12 KRN.1 phase 3c: the fillet's and the extrude's ids are read from the part. They were written here as 'f3' and 'f2'; the
  // part the page starts with has had other ids since, so results.get('f3') was undefined and the test stopped here: 6 / 1.)
  const exId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'extrude').id);
  const r3 = await pc((id) => window.partcraft.regen.results.get(id), fil.id);
  ok(r3.status === 'ok' && !r3.warning, 'the fillet builds; its two edges do not meet, so there is no note');
  const blends = await pc(() => window.partcraft.regen.faces.filter((f) => /\.blend:/.test(f.name)).map((f) => [f.type, f.r]));
  ok(blends.length === 2 && blends.every(([ty, r]) => ty === 'cylinder' && near(r, 5, 1e-9)), 'its two round faces are cylinders r 5 (blend:0, blend:1), pickable like any face');
  await shot('fm-1-fillet');
  await page.click(`.pc-tree [data-id="${exId}"]`);
  const w = page.locator('.pc-right .pc-dimrow').first().locator('input');
  await w.fill('120'); await w.press('Enter');
  s = await stats();
  ok((await pc((id) => window.partcraft.regen.results.get(id).status, fil.id)) === 'ok' && Math.abs(s.volume - (120000 - 2 * corner)) / (2 * corner) < 0.01, `width 100 → 120: the fillet follows its two edges by their names (${s.volume.toFixed(3)})`);

  // shell: pick the top face, then "Shell, opening this face" (K.5)
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(80);
  const topPt = await proj3([60, 20, -25]);
  await page.mouse.click(topPt[0], topPt[1]);
  pk = await pc(() => window.partcraft.pick);
  ok(pk && pk.kind === 'face' && pk.info && pk.info.type === 'plane' && pk.info.name === 'f2.end', 'clicking the top face picks it (face f2.end, a plane)');
  await page.click('.pc-right button:has-text("Shell, opening this face")');
  s = await stats();
  const outer = 120000 - 2 * corner, inner = (116 * 46 - 2 * (9 - 9 * PI / 4)) * 18;
  const shR = await pc(() => { const f = window.partcraft.part.features.at(-1); return [f.type, window.partcraft.regen.results.get(f.id).status, window.partcraft.regen.faces.filter((x) => /~/.test(x.name)).length]; });
  ok(shR[0] === 'shell' && shR[1] === 'ok' && Math.abs(s.volume - (outer - inner)) / (outer - inner) < 3e-3 && shR[2] >= 5, `Shell 2 mm, top open: ${(outer - inner).toFixed(3)} with the exact kernel's rounded inside corners (${s.volume.toFixed(3)}, faceted); ${shR[2]} inner faces named`);
  await shot('fm-15-shell');

  await page.keyboard.press('Escape');
  await tool('chamfer');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  ok(true, 'Chamfer with nothing picked opens pick mode');
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(80);
  const topBack = await pc(() => window.partcraft.regen.edges.filter((e) => e.type === 'line' && e.faces.includes('f2.end') && e.faces.some((n) => /side/.test(n))).map((e) => e.at));
  const ed = topBack.sort((a, b) => b[0] - a[0] || a[2] - b[2])[0];
  const [bx, by] = await proj3(ed);
  await page.mouse.click(bx, by);
  await built();
  ok((await pc(() => window.partcraft.part.features.at(-1).edges.length)) === 1, 'clicking an edge in pick mode adds it to the chamfer');
  await tool('pick-done');
  await page.waitForFunction(() => window.partcraft.mode === 'model');
  const ch = await pc(() => { const f = window.partcraft.part.features.at(-1); return [window.partcraft.regen.results.get(f.id).status, window.partcraft.regen.faces.filter((x) => /\.bevel:/.test(x.name)).length]; });
  ok(ch[0] === 'ok' && ch[1] === 1, `Done: the chamfer builds one bevel face (${ch.join(', ')})`);
  await shot('fm-2-chamfer');
  ok((await page.textContent('.pc-tree')).includes('Fillet1') && (await page.textContent('.pc-tree')).includes('Shell1') && (await page.textContent('.pc-tree')).includes('Chamfer1'), 'the history lists Fillet1, Shell1 and Chamfer1');
  // draft (K.5): a fresh block, its front face clicked, Draft from the menu (3° about the base by default), 5° from the panel
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(bp));
  await stats();
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(80);
  const frontPt = await proj3([50, 10, 0]);
  await page.mouse.click(frontPt[0], frontPt[1]);
  pk = await pc(() => window.partcraft.pick);
  ok(pk && pk.kind === 'face' && pk.info?.type === 'plane' && Math.abs(pk.info.n[2] - 1) < 1e-9, `the front face picked (${pk?.info?.name})`);
  await pc(() => window.partcraft.run('draft'));
  await built();
  const dr = await pc(() => window.partcraft.part.features.at(-1));
  ok(dr.type === 'draft' && dr.faces.length === 1 && dr.angle === 3, 'Draft from the menu takes the picked face, 3° about the base');
  const aIn = page.locator('.pc-right label:has-text("Angle") + input').first();
  await aIn.fill('5'); await aIn.press('Enter');
  s = await stats();
  const wedge = 400 * Math.tan(5 * PI / 180) / 2 * 100;
  ok(Math.abs((100000 - s.volume) - wedge) < 1e-2 && (await pc(() => window.partcraft.regen.results.get(window.partcraft.part.features.at(-1).id).status)) === 'ok', `5° from the panel: ${wedge.toFixed(3)} mm³ taken off the 100 mm face (${(100000 - s.volume).toFixed(3)})`);
  await shot('fm-3-draft');
  // ---------------------------------------------------------------- a fillet sized by its width (0.14 MW.136)
  console.log('\n== fillet by width (MW.136)');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const rad = (d) => d * PI / 180;
  const settle = () => page.waitForTimeout(150);
  const prism = (pts, extra) => {
    const part = P.newPart('Width'), sk = S.newSketch();
    const ids = pts.map(([x, y]) => S.addPoint(sk, x, y));
    ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % ids.length]));
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
    return part;
  };
  const openPart = async (part) => { await pc((t) => window.partcraft.openText(t, 'Width.partcraft.json'), JSON.stringify(part)); await built(); await settle(); };
  const uprights = () => pc(() => window.partcraft.regen.edges.filter((e) => e.type === 'line' && Math.abs(Math.abs(e.b[1] - e.a[1]) - 20) < 1e-6).map((e) => ({ faces: [...e.faces], at: [...e.at] })));
  /** The distance straight across each round of the last fillet, from the built mesh (vertices on its cylinder, seen along the edge). */
  const across = () => pc(() => {
    const r = window.partcraft.regen, id = window.partcraft.part.features.findLast((f) => f.type === 'fillet').id;
    return r.faces.map((f, fi) => [f, fi]).filter(([f]) => f.name?.startsWith(id + '.blend:')).sort(([a], [b]) => a.name.localeCompare(b.name)).map(([cyl, fi]) => {
      const pos = r.mesh.positions, idx = r.mesh.indices, o = cyl.axis.o, pts = [];
      for (let i = 0; i < idx.length / 3; i++) if (r.mesh.triFace[i] === fi) for (let q = 0; q < 3; q++) { const v = idx[i * 3 + q]; if (Math.abs(Math.hypot(pos[v * 3] - o[0], pos[v * 3 + 2] - o[2]) - cyl.r) < 1e-3) pts.push([pos[v * 3], pos[v * 3 + 2]]); }
      let m = 0;
      for (const a of pts) for (const b of pts) m = Math.max(m, Math.hypot(a[0] - b[0], a[1] - b[1]));
      return m;
    });
  });
  const listed = () => pc(() => [...document.querySelectorAll('.pc-right *')].filter((e) => !e.children.length && /^radius [\d.]+ mm$/.test(e.textContent.trim())).map((e) => e.textContent.trim()));
  const sizeBy = page.locator('.pc-right select:has(option[value="width"]):has(option[value="radius"])');
  const wIn = page.locator('.pc-right [data-param-key$=".w"]');
  const lastFillet = () => pc(() => window.partcraft.part.features.findLast((f) => f.type === 'fillet'));
  const result = () => pc(() => window.partcraft.regen.results.get(window.partcraft.part.features.findLast((f) => f.type === 'fillet').id));

  // 1: box 40 × 30 × 20, one edge picked by a click, Fillet, Size by Width, 3
  await openPart(prism([[0, 0], [40, 0], [40, 30], [0, 30]]));
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(100);
  const front = (await uprights()).find((e) => near(e.at[0], 0, 1e-4) && near(e.at[2], 0, 1e-4));
  await clickEdge(front.at, false);
  await tool('fillet');
  await built(); await settle();
  await sizeBy.selectOption('width');
  await built(); await settle();
  await wIn.fill('3'); await wIn.press('Enter');
  await built(); await settle();
  let a = await across(), list = await listed();
  ok(a.length === 1 && near(a[0], 3, 1e-3) && (await result()).status === 'ok', `1: box edge by width 3: ${a[0]?.toFixed(5)} mm across the built round`);
  ok(list.length === 1 && list[0] === 'radius 2.121 mm', `1: the panel says "${list[0]}"`);
  ok(/W 3/.test(await page.textContent('.pc-tree')), '1: the history row reads W 3');
  await shot('fm-w1-box');

  // 2: a 30-60-90 wedge, the three upright edges in one fillet
  const tri = prism([[0, 0], [60, 0], [0, 60 * Math.tan(rad(30))]]);
  await openPart(tri);
  const wf = P.addFeature(tri, 'fillet', { edges: await uprights(), r: 2 });
  await openPart(tri);
  await page.click(`.pc-tree [data-id="${wf.id}"]`);
  await sizeBy.selectOption('width');
  await built(); await settle();
  await wIn.fill('3'); await wIn.press('Enter');
  await built(); await settle();
  a = await across(); list = await listed();
  ok(a.length === 3 && a.every((x) => near(x, 3, 1e-3)), `2: wedge: each round measures ${a.map((x) => x.toFixed(5)).join(', ')} mm across`);
  ok(list.length === 3 && new Set(list).size === 3 && ['radius 1.553 mm', 'radius 1.732 mm', 'radius 2.121 mm'].every((x) => list.includes(x)), `2: the panel lists ${list.join(' | ')}`);
  await shot('fm-w2-wedge');

  // 3: a parameter drives the width
  await page.click('#pc-tab-params');
  await page.fill('[data-new-name]', 'wide'); await page.fill('[data-new-expr]', '4'); await page.press('[data-new-expr]', 'Enter'); await settle();
  await page.click('#pc-tab-props');
  await wIn.fill('=wide'); await wIn.press('Enter');
  await built(); await settle();
  a = await across();
  ok((await lastFillet()).w === 4 && a.every((x) => near(x, 4, 1e-3)), `3: =wide (4): rounds ${a.map((x) => x.toFixed(4)).join(', ')} mm`);
  await page.click('#pc-tab-params');
  const wv = '[data-params] tr[data-var="wide"] td:nth-child(2) input';
  await page.fill(wv, '2.5'); await page.press(wv, 'Enter');
  await built(); await settle();
  a = await across();
  ok((await lastFillet()).w === 2.5 && a.length === 3 && a.every((x) => near(x, 2.5, 1e-3)), `3: wide → 2.5: rounds ${a.map((x) => x.toFixed(4)).join(', ')} mm`);

  // 6: save as script, open the script: the same part
  const vol = (await stats()).volume;
  const [dls] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save]')]);
  const script = fs.readFileSync(await dls.path(), 'utf8');
  ok(/\bby\b.*width/.test(script) && /w = wide/.test(script), '6: the script carries Size by Width and w = wide');
  // 5: save, reload the page, open the saved file
  await page.click('#pc-tab-props');
  const [dlp] = await Promise.all([page.waitForEvent('download'), page.click('.pc-tools [data-cmd="save"]')]);
  const saved = fs.readFileSync(await dlp.path(), 'utf8');
  await h.open();
  await openPart(prism([[0, 0], [10, 0], [10, 10]]));
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), (async () => { await page.click('#pc-tab-params'); await page.click('[data-script-open]'); })()]);
  await fc.setFiles({ name: 'wedge.pcscript', mimeType: 'text/plain', buffer: Buffer.from(script) });
  await page.waitForFunction(() => window.partcraft.part.features.some((f) => f.by === 'width'));
  await built(); await settle();
  ok(near((await stats()).volume, vol, 1e-6), `6: the script builds the same part (${(await stats()).volume.toFixed(4)})`);
  await openPart(JSON.parse(saved));
  const back = await lastFillet();
  a = await across();
  ok(JSON.parse(saved).version === 9 && back.by === 'width' && back.w === 2.5 && a.every((x) => near(x, 2.5, 1e-3)) && near((await stats()).volume, vol, 1e-6), `5: reloaded: version ${JSON.parse(saved).version}, Width ${back.w}`);
  const old = prism([[0, 0], [40, 0], [40, 30], [0, 30]]);
  await openPart(old);
  P.addFeature(old, 'fillet', { edges: [(await uprights())[0]], r: 2 });
  await openPart(JSON.parse(P.toJSON(old)));
  const of2 = await lastFillet();
  await page.click('#pc-tab-props');
  await page.click(`.pc-tree [data-id="${of2.id}"]`);
  ok(of2.by === undefined && of2.r === 2 && (await result()).status === 'ok' && (await sizeBy.inputValue()) === 'radius' && (await listed()).length === 0 && /R2/.test(await page.textContent('.pc-tree')), '5: a radius fillet in a version 2 file opens unchanged');

  // 4: faces at 175°
  const flat = prism([[0, 0], [40, 0], [40, 20], [20, 20 + 20 * Math.tan(rad(2.5))], [0, 20]]);
  await openPart(flat);
  const v0 = (await stats()).volume;
  const ridge = (await uprights()).find((e) => near(e.at[0], 20, 1e-4));
  const ff = P.addFeature(flat, 'fillet', { edges: [ridge], r: 2 });
  await openPart(flat);
  await page.click(`.pc-tree [data-id="${ff.id}"]`);
  await sizeBy.selectOption('width');
  await built(); await settle();
  const bad = await result();
  const said = await h.statusText();
  ok(bad.status === 'error' && /nearly in one plane/.test(bad.message) && /nearly in one plane/.test(said) && near((await stats()).volume, v0, 1e-6), `4: 175°: "${said.trim()}"; the part still builds (${v0.toFixed(3)})`);
  await shot('fm-w4-flat');
  // Variable radius and Width exclude each other
  const variable = page.getByRole('checkbox', { name: /Variable radius/ });
  await variable.check();
  await built(); await settle();
  let ex = await lastFillet();
  ok(typeof ex.r2 === 'number' && ex.by === undefined && ex.w === undefined && (await sizeBy.inputValue()) === 'radius', 'ticking Variable radius switches Width off');
  await sizeBy.selectOption('width');
  await built(); await settle();
  ex = await lastFillet();
  ok(ex.by === 'width' && ex.r2 === undefined && !(await variable.isChecked()), 'choosing Width switches Variable radius off');

  // 0.15 MW.891: Full round: the face between two parallel flat faces becomes a half round, radius worked out
  console.log('\n== Full round');
  {
    const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
    const solidOf = (draw, depth) => { const part = P.newPart('Full'), sk = S.newSketch(); draw(sk); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: f.id, depth }); return part; };
    const poly = (pts, d) => solidOf((sk) => pts.forEach((a, i) => S.addLine(sk, a, pts[(i + 1) % pts.length])), d);
    const ribOf = (w) => poly([[0, 0], [60, 0], [60, 5], [30 + w / 2, 5], [30 + w / 2, 20], [30 - w / 2, 20], [30 - w / 2, 5], [0, 5]], 30);
    const open = async (part) => { await pc((t) => window.partcraft.openText(t, 'Full.partcraft.json'), JSON.stringify(part)); await built(); await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(120); };
    const closed = () => pc(() => {   // every edge of the built mesh is shared by exactly two triangles (the mesh is welded): a closed solid for STL
      const m = window.partcraft.regen.mesh, cnt = new Map();
      for (let t = 0; t < m.indices.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.indices[t + k], b = m.indices[t + (k + 1) % 3], e = a < b ? a * 4294967296 + b : b * 4294967296 + a; cnt.set(e, (cnt.get(e) || 0) + 1); }
      return [...cnt.values()].every((c) => c === 2);
    });
    const lastF = () => pc(() => { const f = window.partcraft.part.features.at(-1); return { f: JSON.parse(JSON.stringify(f)), r: window.partcraft.regen.results.get(f.id) }; });
    const done = async () => { await tool('pick-done'); await page.waitForFunction(() => window.partcraft.mode === 'model'); await built(); };
    const fullOn = async () => { await tool('fillet'); await page.waitForFunction(() => window.partcraft.mode === 'pick'); await page.getByRole('checkbox', { name: /Full round/ }).check(); await built(); };
    const clickAt = async (at) => { const [x, y] = await proj3(at); await page.mouse.click(x, y); await built(); await page.waitForTimeout(60); };
    // 1: a rib 4 mm thick, 30 long, 20 high, on a plate
    await open(ribOf(4));
    const v0 = (await stats()).volume;
    await fullOn();
    await clickAt([30, 20, 15]);
    ok((await lastF()).f.full?.length === 1, '1: in pick mode a click on the top face adds the face (not an edge)');
    await shot('fm-fr-1-pick');
    await done();
    let lf = await lastF();
    ok(lf.f.type === 'fillet' && lf.f.full?.length === 1 && lf.f.edges.length === 0 && lf.r.status === 'ok' && near(lf.r.radii[0].r, 2, 1e-9), `1: Full round on the rib's top face: R${lf.r.radii?.[0]?.r} (${lf.r.status} ${lf.r.message || ''})`);
    await page.click(`.pc-tree [data-id="${lf.f.id}"]`); await page.waitForTimeout(150);
    ok((await page.locator('.pc-right [data-param-key$=".r"]').count()) === 0 && /Radius \(mm\)\s*2(?![0-9.])/.test(await page.textContent('.pc-right')), 'the radius field is not editable; the worked-out radius is shown');
    s = await stats();
    const want = (8 - PI * 2) * 30;
    ok(Math.abs((v0 - s.volume) - want) < 0.015 * want, `volume drops by (4 − π)·2·30 = ${want.toFixed(3)} (${(v0 - s.volume).toFixed(3)}, faceted)`);
    const geo = await pc(() => { const p = window.partcraft.regen.mesh.positions; let top = -1e9, dev = 0, n = 0; for (let i = 0; i < p.length / 3; i++) { const x = p[i * 3], y = p[i * 3 + 1]; top = Math.max(top, y); if (y > 18.0005 && Math.abs(x - 30) < 1.9995) { n++; dev = Math.max(dev, Math.abs(Math.hypot(x - 30, y - 18) - 2)); } } return { top, dev, n, flat: window.partcraft.regen.faces.some((f) => f.type === 'plane' && Math.abs(f.n[1] - 1) < 1e-6 && Math.abs(f.at[1] - 20) < 1e-3) }; });
    ok(near(geo.top, 20, 1e-5) && geo.dev < 1e-4 && geo.n > 8 && !geo.flat, `a half circle within the facets (deviation ${geo.dev.toExponential(1)}), the crown at ${geo.top}, no flat left`);
    await shot('fm-fr-1-rib');
    // undo takes the last step back, redo forward
    await page.click('.pc-tools [data-cmd="undo"]'); await built();
    lf = await lastF();
    ok(lf.f.type === 'fillet' && lf.f.full.length === 0, 'undo: one step takes the face away again (the tick stays)');
    await page.click('.pc-tools [data-cmd="redo"]'); await built();
    lf = await lastF();
    ok(lf.f.full.length === 1 && lf.r.status === 'ok', 'redo brings it back');
    // 2: the rib 6 mm, with no edit of the fillet
    await pc(() => { const sk = window.partcraft.part.features.find((f) => f.type === 'sketch').sketch; for (const e of sk.entities) if (e.type === 'point') { if (Math.abs(e.x - 32) < 1e-9) e.x = 33; else if (Math.abs(e.x - 28) < 1e-9) e.x = 27; } });
    await pc(() => window.partcraft.openText(JSON.stringify(window.partcraft.part), 'Full.partcraft.json')); await built();
    lf = await lastF();
    ok(lf.r.status === 'ok' && near(lf.r.radii[0].r, 3, 1e-9), `2: the rib changed to 6 mm: the round is R${lf.r.radii?.[0]?.r} with no edit`);
    // save and reopen
    const text = await pc(() => JSON.stringify(window.partcraft.part));
    ok(JSON.parse(text).version === 126 || /"full"/.test(text), 'saved: the faces are in the file');
    await pc((t) => window.partcraft.openText(t, 'Full.partcraft.json'), text); await built();
    lf = await lastF();
    ok(lf.f.full.length === 1 && lf.r.status === 'ok' && near(lf.r.radii[0].r, 3, 1e-9), 'save and reopen keeps it');
    ok(await closed(), 'the mesh is a closed solid (STL export)');
    // 3: a plate 5 mm thick with four rounded corners
    await open(solidOf((sk) => {
      S.addLine(sk, [6, 0], [54, 0]); S.addArc(sk, [54, 6], [54, 0], [60, 6]); S.addLine(sk, [60, 6], [60, 34]); S.addArc(sk, [54, 34], [60, 34], [54, 40]);
      S.addLine(sk, [54, 40], [6, 40]); S.addArc(sk, [6, 34], [6, 40], [0, 34]); S.addLine(sk, [0, 34], [0, 6]); S.addArc(sk, [6, 6], [0, 6], [6, 0]);
    }, 5));
    const pv0 = (await stats()).volume;
    await fullOn();
    await clickAt([60, 20, 2.5]);
    await done();
    lf = await lastF();
    s = await stats();
    ok(lf.r.status === 'ok' && near(lf.r.radii[0].r, 2.5, 1e-9) && s.volume < pv0 && (await closed()), `3: the plate's edge strip: R2.5 all the way round, a closed solid (${lf.r.status} ${lf.r.message || ''}; ${pv0.toFixed(1)} → ${s.volume.toFixed(1)})`);
    const ring = await pc(() => { const p = window.partcraft.regen.mesh.positions; let n = 0; for (let i = 0; i < p.length / 3; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; const qx = Math.max(Math.abs(x - 30) - 24, 0), qy = Math.max(Math.abs(y - 20) - 14, 0), d = 6 - Math.hypot(qx, qy); const dz = 2.5 - Math.sqrt(Math.max(0, 6.25 - (z - 2.5) ** 2)); if (z > 0.2 && z < 4.8 && d > 0 && Math.abs(d - dz) < 0.03 && (Math.abs(x - 30) > 24 || Math.abs(y - 20) > 14)) n++; } return n; });
    ok(ring > 30, `the round lies on the outline at the corners as well (${ring} points on it)`);
    await shot('fm-fr-3-plate');
    // a plate with sharp corners: the four faces mitred; one face ends square
    await open(poly([[0, 0], [60, 0], [60, 40], [0, 40]], 5));
    await fullOn();
    await clickAt([60, 20, 2.5]); await clickAt([30, 40, 2.5]);
    await done();
    lf = await lastF();
    ok(lf.r.status === 'ok' && lf.f.full.length === 2, `sharp plate, two faces: the round ends square against the others (${lf.r.status} ${lf.r.message || ''})`);
    await shot('fm-fr-3b-sharp');
    // 4: a wedge, faces 10° apart
    const dx = 20 * Math.tan(5 * PI / 180);
    await open(poly([[0, 0], [4 + 2 * dx, 0], [4 + dx, 20], [dx, 20]], 30));
    await fullOn();
    await clickAt([2 + dx, 20, 15]);
    await done();
    lf = await lastF();
    const said4 = await h.statusText();
    ok(lf.r.status === 'error' && /10° apart/.test(lf.r.message), `4: a wedge is refused with the reason: "${lf.r.message}"`);
    void said4;
    await shot('fm-fr-4-wedge');
    // exact solids on is the mesh kernel's too: said in the panel's note
    ok(/mesh kernel/.test(await page.textContent('.pc-right')), 'the panel says it is built by the mesh kernel');
  }
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
