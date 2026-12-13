#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw183.mjs — MW.183 by real clicks on https://getcadcraft.com/lab/partcraft (headless Chromium): Move body frame to frame,
 * align by round faces and edges, face align with a gap (touching, flush), Space evenly, a part saved before. browser-bodies.mjs runs
 * run(h) too (reference kernel); on its own it runs on the Exact Solids add-on, as the page ships:
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw183.mjs [--state <file>] [--out <dir>]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const wait = (ms = 120) => page.waitForTimeout(ms);
  const near = (a, b, t = 1e-4) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= t);
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const last = () => pc(() => window.partcraft.part.features.at(-1));
  const bodies = () => pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, box: [...b.bbox.min, ...b.bbox.max] })));
  const box = async (id) => (await bodies()).find((b) => b.id === id)?.box || [];
  const say = async (id) => (await box(id)).map((v) => +v.toFixed(4)).join(', ');
  const results = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message).join('; '));
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const setNum = async (label, v) => { const c = control(label); await c.fill(String(v)); await c.press('Enter'); await built(); await wait(); };
  const choose = async (sel, v) => { await page.locator(sel).selectOption(v); await built(); await wait(); };
  const moveType = async (v) => { await control('Move').selectOption(v); await built(); await wait(); };
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const clickWorld = async (p) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await built(); await wait(); };
  const arm = async (key) => { await page.click(`[data-props] [data-bslot="${key}"]`); await wait(); };
  /** Click the first of the world points where the pointer really lands on what `kind` asks for. */
  const clickOn = async (points, kind) => {
    for (const p of points) {
      const [x, y] = await screenOf(p);
      const hit = await pc(([x, y]) => { const w = window.partcraft, k = w.view.pickAt(x, y); if (!k) return null; if (k.kind === 'face') { const f = w.regen.faces[k.face]; return { type: f.type, body: w.regen.faceBody?.[k.face], r: f.r }; } if (k.kind === 'edge') return { type: 'edge' }; return null; }, [x, y]);
      if (hit && kind(hit)) { await page.mouse.click(x, y); await built(); await wait(); return true; }
    }
    return false;
  };
  const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'MW183.partcraft.json'), text); await built(); await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await wait(300); await page.keyboard.press('Escape'); };
  /** A part of boxes [x0, y0, x1, y1, depth], the first one the base, the others new bodies. */
  const boxes = (list, circles = []) => pc(([list, circles]) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('MW183');
    list.forEach(([x0, y0, x1, y1, d], i) => { const sk = S.newSketch(); S.addRect(sk, [x0, y0], [x1, y1]); if (!i) for (const [cx, cy, r] of circles) S.addCircle(sk, [cx, cy], r); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: d, ...(i ? { op: 'new' } : {}) }); });
    return JSON.stringify(part);
  }, [list, circles]);

  console.log('\n== MW.183: frame to frame (two corners clicked)');
  // A = [0,100]×[0,50]×[0,20] (f2), C = [150,230]×[0,30]×[0,30] (f4)
  await open(await boxes([[0, 0, 100, 50, 20], [150, 0, 230, 30, 30]]));
  await menu('movebody');
  let f = await last();
  ok(f.type === 'movebody' && JSON.stringify(f.bodies) === '["f4"]', `More › Move body takes the newest body (${f.bodies})`);
  await moveType('frames');
  await arm('fromFrame');
  await clickWorld([175, 0, 30]);
  ok(/second straight edge/.test(await h.statusText()), `after the first edge the status asks for the second: "${await h.statusText()}"`);
  await clickWorld([150, 10, 30]);
  ok((await pc(() => window.partcraft.view.overlays.get('movebody-frames')?.userData.triads.length)) === 1, 'a triad shows the first frame');
  await arm('toFrame');
  await clickWorld([25, 0, 20]);
  await clickWorld([0, 18, 20]);
  f = await last();
  ok(f.fromFrame?.kind === 'corner' && f.toFrame?.kind === 'corner', `both frames set (${f.fromFrame?.kind}, ${f.toFrame?.kind}) ${await results()}`);
  ok(near(await box('f4'), [0, 0, -10, 80, 30, 20]), `C's corner lands on A's corner, axes matched: [0,80]×[0,30]×[−10,20] (${await say('f4')})`);
  ok((await pc(() => window.partcraft.view.overlays.get('movebody-frames')?.userData.triads.length)) === 2, 'both frames are shown as triads');
  await setNum('Offset X', 2);
  await setNum('Turn Z', 90);
  ok(near(await box('f4'), [-28, 0, -10, 2, 80, 20]), `offset X 2 and turn Z 90: [−28,2]×[0,80]×[−10,20] (${await say('f4')})`);
  await shot('mw183-frames');
  // pick the From frame again, now on the MOVED body: its corner is now at (2,0,20), X along +Y, Y along −X
  await arm('fromFrame');
  await clickWorld([2, 20, 20]);
  await clickWorld([-8, 0, 20]);
  ok(near(await box('f4'), [-28, 0, -10, 2, 80, 20]), `From picked again on the moved body gives the same place (${await say('f4')}) ${await results()}`);
  // an earlier feature edited: A's depth 20 → 25, the target corner rises and C follows
  const moveId = (await last()).id;
  await pc(() => window.partcraft.selectFeature('f2')); await wait();
  await setNum('Depth', 25);
  ok(near(await box('f4'), [-28, 0, -5, 2, 80, 25]), `A made 25 deep: C follows, z −5…25 (${await say('f4')}) ${await results()}`);
  await pc((id) => window.partcraft.selectFeature(id), moveId); await wait();
  ok(/Move/.test(await page.textContent('[data-props]')) && (await control('Offset X').inputValue()) === '2', 'the step is in the history and its panel shows what was typed');
  await page.click('[data-props] label:has-text("Copy (keep the original too)")'); await built(); await wait();
  let bs = await bodies();
  ok(bs.length === 3 && near(await box('f4'), [150, 0, 0, 230, 30, 30]) && bs.some((b) => b.id.startsWith('f4@') && near(b.box, [-28, 0, -5, 2, 80, 25])), `Copy: the original stays, a new body is added (${bs.map((b) => b.id).join(', ')})`);
  const triadsGone = await pc(() => { window.partcraft.selectFeature('f2'); return !window.partcraft.view.overlays.has('movebody-frames'); });
  ok(triadsGone, 'another feature selected: the triads are gone');
  const saved = await pc(() => { const { P, part } = window.partcraft; const t = P.toJSON(part); return { v: JSON.parse(t).version, same: P.toJSON(P.readPart(t)) === P.toJSON(P.readPart(P.toJSON(P.readPart(t)))) }; });
  ok(saved.v >= 21 && saved.same, `the part saves and reads back (file version ${saved.v})`);

  console.log('\n== MW.183: a face and an edge; three points');
  await open(await boxes([[0, 0, 100, 50, 20], [150, 0, 230, 30, 30]]));
  await menu('movebody');
  await moveType('frames');
  // from: C's top face and its edge y = 0, clicked near x = 150: origin (150,0,30), X +X, Z up. to: the same on A's top: C moves by (−150, 0, −10)
  for (const [key, face, edge] of [['fromFrame', [190, 15, 30], [165, 0, 30]], ['toFrame', [60, 25, 20], [15, 0, 20]]]) {
    await choose(`[data-props] [data-frame-how="${key}"]`, 'face');
    await arm(key);
    await clickWorld(face);
    await clickWorld(edge);
  }
  f = await last();
  ok(f.fromFrame?.kind === 'face' && f.toFrame?.kind === 'face' && near(await box('f4'), [0, 0, -10, 80, 30, 20]), `a face and an edge, clicked: [0,80]×[0,30]×[−10,20] (${await say('f4')}) ${await results()}`);
  // to, as three points on A's edges the moved body does not cover: origin (100,50,20), X to (0,50,20), the Y side (100,0,20)
  // → (100−u, 50−v, 20+w) for u 0…80, v 0…30, w −30…0: [20,100]×[20,50]×[−10,20]
  await choose('[data-props] [data-frame-how="toFrame"]', 'points');
  await arm('toFrame');
  await clickWorld([85, 50, 20]);
  await clickWorld([15, 50, 20]);
  await clickWorld([15, 50, 20]);
  ok(/in line/.test(await h.statusText()), `the same point twice is refused in words: "${await h.statusText()}"`);
  await clickWorld([100, 10, 20]);
  f = await last();
  ok(f.toFrame?.kind === 'points' && near(await box('f4'), [20, 20, -10, 100, 50, 20]), `three points, clicked: [20,100]×[20,50]×[−10,20] (${await say('f4')}) ${await results()}`);

  console.log('\n== MW.183: a pin onto a hole, an edge onto an edge');
  // a plate with a hole r 10 at (30,25); a pin r 6, 40 long, lying along X (sketched on a plane square to X at 150)
  await open(await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Pin');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]); S.addCircle(sk, [30, 25], 10);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 140 });
    const c = S.newSketch(); S.addCircle(c, [-25, 10], 6);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: c });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 40, op: 'new' });
    return JSON.stringify(part);
  }));
  const pinId = (await bodies()).at(-1).id, p0 = await box(pinId);
  const yc = (p0[1] + p0[4]) / 2, zc = (p0[2] + p0[5]) / 2, xc = (p0[0] + p0[3]) / 2;
  await menu('movebody');
  await moveType('align');
  await choose('[data-props] [data-align-by]', 'line');
  await arm('lineFrom');
  const around = (cx, cy, cz, r) => Array.from({ length: 24 }, (_, i) => { const a = i * Math.PI / 12; return [cx, cy + r * Math.cos(a), cz + r * Math.sin(a)]; });
  const pinHit = await clickOn([...around(xc, yc, zc, 6), ...around(xc + 10, yc, zc, 6)], (k) => k.type === 'cylinder' && k.body === pinId);
  await arm('lineTo');
  const wall = [];
  for (const z of [17, 14, 10]) for (let i = 0; i < 36; i++) { const a = i * Math.PI / 18; wall.push([30 + 10 * Math.cos(a), 25 + 10 * Math.sin(a), z]); }
  const holeHit = await clickOn(wall, (k) => k.type === 'cylinder' && k.body !== pinId);
  f = await last();
  ok(pinHit && holeHit && f.lines?.[0]?.kind === 'round' && f.lines?.[1]?.kind === 'round', `two round faces clicked: ${JSON.stringify(f.lines?.map((l) => l?.kind))}`);
  let b = await box(pinId);
  ok(near([b[0], b[1], b[3], b[4]], [24, 19, 36, 31], 0.05) && near([b[5] - b[2]], [40], 0.05), `pin onto hole: one axis at (30,25), the pin upright (${await say(pinId)}) ${await results()}`);
  await shot('mw183-pin');
  // edge onto edge: the box case (B's top front edge onto A's upright edge)
  await open(await boxes([[0, 0, 100, 50, 20], [150, 0, 230, 30, 30]]));
  await menu('movebody');
  await moveType('align');
  await choose('[data-props] [data-align-by]', 'line');
  await arm('lineFrom');
  await clickWorld([190, 0, 30]);
  await arm('lineTo');
  // an upright edge of A the view really shows (which ones are in front depends on the view)
  await clickOn([[100, 50, 10], [100, 0, 10], [0, 50, 10], [0, 0, 10]], (k) => k.type === 'edge');
  const inLine = await pc(() => [[0, 0], [100, 0], [0, 50], [100, 50]].some(([x, y]) => window.partcraft.regen.edges.some((e) => e.type === 'line' && Math.hypot(e.a[0] - x, e.a[1] - y) < 1e-6 && Math.hypot(e.b[0] - x, e.b[1] - y) < 1e-6 && Math.abs(Math.abs(e.a[2] - e.b[2]) - 80) < 1e-6)));
  f = await last();
  ok(f.lines?.[0]?.kind === 'edge' && f.lines?.[1]?.kind === 'edge' && inLine, `edge onto edge: parallel and in line (${await say('f4')}) ${await results()}`);
  await choose('[data-props] [data-line-to]', 'world:y');
  const onY = await pc(() => window.partcraft.regen.edges.some((e) => e.type === 'line' && Math.hypot(e.a[0], e.a[2]) < 1e-6 && Math.hypot(e.b[0], e.b[2]) < 1e-6 && Math.abs(Math.abs(e.a[1] - e.b[1]) - 80) < 1e-6));
  ok(onY, `Onto → the Y axis: the edge lies on it (${await say('f4')})`);

  console.log('\n== MW.183: face align with a gap, touching and flush');
  await choose('[data-props] [data-align-by]', 'face');
  await arm('alignFrom');
  await clickWorld([190, 15, 30]);
  await arm('alignTo');
  await clickWorld([40, 25, 20]);
  await setNum('Gap', 0.2);
  b = await box('f4');
  ok(near([b[2], b[5]], [20.2, 50.2]), `Gap 0.2, Touching: C over A at z 20.2…50.2 (${await say('f4')}) ${await results()}`);
  await choose('[data-props] [data-align-meet]', 'flush');
  b = await box('f4');
  ok(near([b[2], b[5]], [-9.8, 20.2]), `Flush: C's face 0.2 above A's, facing the same way, z −9.8…20.2 (${await say('f4')})`);
  await shot('mw183-flush');

  console.log('\n== MW.183: Space evenly');
  await open(await boxes([[0, 0, 10, 20, 8], [15, 0, 35, 20, 8], [80, 0, 85, 20, 8], [100, 0, 110, 20, 8]]));
  const ids = (await bodies()).map((x) => x.id);
  await menu('movebody');
  for (const id of ids.slice(0, 3)) { await page.click(`[data-props] [data-bodies="bodies"] label[data-body="${id}"]`); await built(); await wait(); }
  await moveType('space');
  const g = 65 / 3, want = [0, 10 + g, 30 + 2 * g, 100];
  bs = await bodies();
  ok(ids.every((id, i) => Math.abs(bs.find((x) => x.id === id).box[0] - want[i]) < 1e-6), `four bodies along X: equal gaps, first and last unmoved (${ids.map((id) => bs.find((x) => x.id === id).box[0].toFixed(4)).join(', ')}) ${await results()}`);
  const read = await page.textContent('[data-props] [data-space-gap]');
  ok(/21\.6667/.test(read), `the panel reads the gap: "${read}"`);
  await shot('mw183-space');

  console.log('\n== MW.555: an edge onto a face (a block turned 20 degrees about Y, then laid on the top of the other)');
  await open(await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('MW555');
    const mk = (r, d, extra) => { const sk = S.newSketch(); S.addRect(sk, r[0], r[1]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, depth: d, ...extra }); };
    mk([[0, 0], [100, 50]], 20); const b = mk([[150, 0], [230, 30]], 30, { op: 'new' });
    P.addFeature(part, 'movebody', { bodies: [b.id], mode: 'rotate', axis: { kind: 'world', axis: 'y' }, angle: 20 });
    return JSON.stringify(part);
  }));
  const lenOf = (e) => Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2]);
  const tilted = await pc(() => window.partcraft.regen.edges.filter((e) => e.type === 'line' && Math.abs(Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2]) - 80) < 1e-6 && Math.abs(Math.abs(e.a[2] - e.b[2]) - 27.3616) < 1e-3).map((e) => ({ a: e.a, b: e.b })));
  ok(tilted.length > 0, `the turned block has a tilted 80 mm edge (${tilted.length})`);
  await menu('movebody');
  await moveType('align');
  await choose('[data-props] [data-align-by]', 'edgeface');
  await arm('lineFrom');
  const mids = tilted.flatMap((e) => [0.5, 0.4, 0.6].map((u) => e.a.map((v, i) => v + (e.b[i] - v) * u)));
  const edgeHit = await clickOn(mids, (k) => k.type === 'edge');
  await arm('alignTo');
  const faceHit = await clickOn([[40, 25, 20], [20, 20, 20], [70, 30, 20]], (k) => k.type === 'plane' && k.body === 'f2');
  f = await last();
  ok(edgeHit && faceHit && f.align === 'edgeface' && f.lines?.[0]?.kind === 'edge' && f.planes?.[1], `an edge and A's top face clicked: ${JSON.stringify(f.lines?.map((l) => l?.kind))} ${await results()}`);
  const lies = (z) => pc((z) => window.partcraft.regen.edges.some((e) => e.type === 'line' && Math.abs(Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1], e.a[2] - e.b[2]) - 80) < 1e-6 && Math.abs(e.a[2] - z) < 1e-5 && Math.abs(e.b[2] - z) < 1e-5), z);
  ok(await lies(20), `the edge lies in the top face, z 20 (${await say('f4')}) ${await results()}`);
  await shot('mw555-edgeface');
  await setNum('Gap', 2);
  ok((await lies(22)) || (await lies(18)), `Gap 2: the edge is 2 mm off the face (${await say('f4')})`);
  const savedEF = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await open(savedEF);
  f = (await pc(() => window.partcraft.part.features)).find((x) => x.align === 'edgeface');
  ok(f && f.gap === 2 && (await lies(22) || await lies(18)), 'saved and opened again: the step is there with its Gap and builds the same');

  console.log('\n== MW.555: Match size, a pin to a hole (diameter to diameter)');
  const pinPart = (r) => pc((r) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('MW555pin');
    const mk = (cx, rad, extra) => { const sk = S.newSketch(); S.addCircle(sk, [cx, 0], rad); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, depth: 20, ...extra }); };
    mk(60, r); mk(0, 10, { op: 'new' });   // the hole body f2 first, the pin f4 last (the newest body is the one Scale takes)
    return JSON.stringify(part);
  }, r);
  await open(await pinPart(12.5));
  await menu('scalebody');
  f = await last();
  ok(f.type === 'scalebody', `More › Scale body (${f.bodies})`);
  f = await last();
  await page.locator('[data-props] label', { hasText: 'Match the size of another body' }).first().click();
  await built(); await wait();
  const pinFace = await pc(() => window.partcraft.regen.faces.filter((x) => x.type === 'cylinder').map((x) => ({ at: x.at, body: window.partcraft.regen.faceBody?.[window.partcraft.regen.faces.indexOf(x)] })));
  await arm('matchA');
  const hitA = await clickOn(pinFace.filter((x) => x.body === 'f4').map((x) => x.at), (k) => k.type === 'cylinder' && k.body === 'f4');
  await arm('matchB');
  const ring = [];   // the hole's wall seen from the view: points round the circle at three depths (either side of the sketch plane)
  for (const y of [10, -10, 5, -5, 15, -15]) for (let k = 0; k < 24; k++) { const th = k * Math.PI / 12; ring.push([60 + 12.5 * Math.cos(th), y, 12.5 * Math.sin(th)]); }
  const hitB = await clickOn([...pinFace.filter((x) => x.body === 'f2').map((x) => x.at), ...ring], (k) => k.type === 'cylinder' && k.body === 'f2');
  f = await last();
  ok(hitA && hitB && f.match?.a?.face && f.match?.b?.face, `the pin's round face and the hole's clicked (hits ${hitA} ${hitB}): ${JSON.stringify(f.match)} "${await h.statusText()}" ${await results()}`);
  const wide = async (id) => { const b = await box(id); return b[3] - b[0]; };
  ok(Math.abs((await wide('f4')) - 25) < 1e-4, `the pin reads 25 across (${await say('f4')}) ${await results()}`);
  await shot('mw555-match');
  const savedM = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await open(savedM);
  f = (await pc(() => window.partcraft.part.features)).find((x) => x.type === 'scalebody');
  ok(f?.match?.a?.face && Math.abs((await wide('f4')) - 25) < 1e-4, 'saved and opened again: the step is there, editable, and builds the same');
  const bigger = JSON.parse(savedM); bigger.features.find((x) => x.type === 'sketch' && JSON.stringify(x).includes('"r":12.5')).sketch.entities.find((x) => x.type === 'circle').r = 15;
  await open(JSON.stringify(bigger));
  ok(Math.abs((await wide('f4')) - 30) < 1e-4, `the hole made 30 and rebuilt: the pin reads 30 (${await say('f4')}) ${await results()}`);

  console.log('\n== MW.183: a part saved before');
  // written by the released 0.13 files: the body moves there were
  const old = path.join(REPO, 'public_html/assets/apps/partcraft/0.13/');
  await import(pathToFileURL(path.join(REPO, 'tools/partcraft-test/fixtures.mjs')).href);
  const { existsSync } = await import('node:fs');
  if (existsSync(old + 'part.js')) {
    const P = await import(pathToFileURL(old + 'part.js').href), S = await import(pathToFileURL(old + 'sketch.js').href);
    const part = P.newPart('Before');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    P.addFeature(part, 'movebody', { bodies: [e.id], mode: 'translate', dx: 5 });
    P.addFeature(part, 'movebody', { bodies: [e.id], mode: 'align', planes: [{ kind: 'base', name: 'front' }, { kind: 'base', name: 'top' }], flip: true });
    const text = P.toJSON(P.readPart(P.toJSON(part)));
    await open(text);
    const back = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
    const strip = (t) => { const j = JSON.parse(t); delete j.seq; return JSON.stringify(j); };
    ok(strip(back) === strip(text), 'a part with body moves saved by 0.13 opens and saves unchanged' + (strip(back) === strip(text) ? '' : `\n${strip(text).slice(0, 600)}\n${strip(back).slice(0, 600)}`));
  } else console.log('  skip no 0.13 files here');
  ok(h.problems.filter((p) => !/status of 429/.test(p)).length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0 (this run is of the Exact Solids add-on).');
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try {
    await h.pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
    await h.open();
    await h.page.waitForFunction(() => window.ccExactSolids, null, { timeout: 30000 });
    await run(h);
  } catch (err) { await h.failed(err); }
  await h.finish();
}
