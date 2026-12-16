#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-sketch.mjs — 0.12 ORS4.20 (lane sketch) in https://getcadcraft.com/lab/partcraft, headless Chromium, by real
 * clicks and keys, on the shipped mesh kernel (no OpenCascade): ellipse, elliptical arc, tangent arc, conic, spline degree and
 * weights, point on a spline, equal curvature, reference dimensions, collinear, linked patterns and a pattern along a curve,
 * typed coordinates (canvas box and the form), an extruded ellipse, a projected edge that follows the part, save and open.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-sketch.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run(h) {
  const { page, ok, pc, built, tool, shot, near, nearRel } = h;
  const status = () => page.textContent('[data-status]');
  const limited = [];   // every 429: only the Library's hourly connect limit (one test admin shared by all lanes) is excused
  page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
  h.problems.length = 0; await h.open();   // load again with the 429 listener on, so every one is named
  const sk2page = (p) => pc((q) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(q); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p, opts = {}) => { const [x, y] = await sk2page(p); await page.mouse.move(x - 1, y - 1); await page.mouse.move(x, y); if (opts.shift) await page.keyboard.down('Shift'); await page.mouse.click(x, y); if (opts.shift) await page.keyboard.up('Shift'); await page.waitForTimeout(60); };
  const typeBox = async (v) => { await page.waitForSelector('[data-dim-input]:not([hidden])'); await page.fill('[data-dim-input]', String(v)); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(80); };
  const sk = () => pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing) || w.part.features.filter((x) => x.type === 'sketch').at(-1); return JSON.parse(JSON.stringify(f.sketch)); });
  const of = async (type) => (await sk()).entities.filter((e) => e.type === type);
  const pt = (s, id) => (id === 'O' ? { x: 0, y: 0 } : s.entities.find((e) => e.id === id));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const menu = async (cmd) => { await page.click('[data-sketch-menu] > summary'); await page.click(`[data-sketch-menu] [data-cmd="${cmd}"]`); await page.waitForTimeout(60); };
  const propsButton = async (re) => { const b = page.locator('[data-props] button').filter({ hasText: re }).first(); await b.click(); await page.waitForTimeout(100); };
  const select = async (...points) => { await pc(() => window.partcraft.editor.setTool('select')); for (let i = 0; i < points.length; i++) await clickSk(points[i], { shift: i > 0 }); };
  const escape = () => page.keyboard.press('Escape');
  const freshSketch = async (view = { cx: 20, cy: 10, s: 6 }) => {
    if (await pc(() => window.partcraft.mode === 'sketch')) { await tool('exit-sketch'); await built(); }
    await page.click('[data-cmd="new"]');
    if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0);
    await page.click('[data-plane="top"]');
    await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await pc((v) => window.partcraft.editor.setView(v), view);
  };

  console.log('\n== 1 ellipses');
  await freshSketch();
  await page.click('[data-sketch-menu] > summary');
  const items = await page.$$eval('[data-sketch-menu] [data-cmd]', (n) => n.map((b) => b.dataset.cmd));
  ok(['tool-ellipse', 'tool-ellipse-arc', 'tool-tangent-arc', 'tool-conic', 'tool-ppattern'].every((c) => items.includes(c)), 'Sketch More lists Ellipse, Elliptical arc, Tangent arc, Conic and Pattern along a curve');
  const rows = await page.evaluate(() => new Set([...document.querySelectorAll('.pc-tools [role=group]')].filter((g) => !g.hidden).map((g) => g.offsetTop)).size);
  const mine = await page.$$eval('.pc-tools > [role=group] > [data-cmd]', (n) => n.map((b) => b.dataset.cmd).filter((c) => /ellipse|tangent-arc|conic|ppattern/.test(c)));
  ok(mine.length === 0, 'the new tools are under More, not new toolbar buttons (toolbar rows now: ' + rows + ')');
  await page.click('[data-sketch-menu] > summary');
  await menu('tool-ellipse');
  ok(/click the center/i.test(await status()), 'the Ellipse tool says what to click: ' + (await status()).trim());
  await clickSk([0, 0]); await clickSk([30, 0]); await clickSk([4, 12]);
  let s = await sk();
  let el = s.entities.find((e) => e.type === 'ellipse');
  ok(el && near(dist(pt(s, el.c), pt(s, el.m)), 30, 0.3) && el.r > 10 && el.r < 14, `three clicks draw an ellipse (a ${el ? dist(pt(s, el.c), pt(s, el.m)).toFixed(2) : '?'}, b ${el?.r.toFixed(2)})`);
  await page.keyboard.press('d');
  await clickSk([-30 * Math.cos(Math.PI / 3), el.r * Math.sin(Math.PI / 3)]);
  await clickSk([42, 1]);
  await typeBox(25);
  await page.keyboard.press('d');
  s = await sk(); el = s.entities.find((e) => e.type === 'ellipse');
  await clickSk([-25 * Math.cos(Math.PI / 3), el.r * Math.sin(Math.PI / 3)]);
  await clickSk([2, 22]);
  await typeBox(10);
  s = await sk(); el = s.entities.find((e) => e.type === 'ellipse');
  ok(near(dist(pt(s, el.c), pt(s, el.m)), 25, 1e-6) && near(el.r, 10, 1e-6) && s.constraints.some((c) => c.type === 'major') && s.constraints.some((c) => c.type === 'minor'), 'the Dimension tool gives it a major and a minor radius: 25 and 10');
  await shot('ors4-ellipse');
  await escape();
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  let st = await pc(() => ({ v: window.partcraft.regen.stats?.volume, d: window.partcraft.part.features.at(-1).depth, chip: document.querySelector('[data-kernel]')?.textContent || '' }));
  ok(st.v && nearRel(st.v, Math.PI * 250 * st.d, 3e-3), `extruded on the mesh kernel: ${st.v?.toFixed(1)} mm³, π·25·10·${st.d} = ${(Math.PI * 250 * st.d).toFixed(1)} (within the mesh's facets)`);
  await shot('ors4-ellipse-extrude');

  console.log('\n== 1b elliptical arc and 2 tangent arc');
  await freshSketch();
  await menu('tool-ellipse-arc');
  await clickSk([0, 0]); await clickSk([20, 0]); await clickSk([0, 10]); await clickSk([20, 0]); await clickSk([-20, 0]);
  let arcs = (await of('ellipse')).filter((e) => e.s);
  ok(arcs.length === 1, 'five clicks draw an elliptical arc');
  await page.keyboard.press('l'); await clickSk([-20, 0]); await clickSk([20, 0]); await escape();
  const prof = await pc(async () => { const S = window.partcraft.S; const w = window.partcraft; const p = S.profile(w.part.features.find((x) => x.id === w.editing).sketch, 720); return p.error || Math.abs(S.loopArea(p.loops[0])); });
  ok(typeof prof === 'number' && nearRel(prof, Math.PI * 100, 2e-3), `closed with a line it is a profile of half the ellipse (${typeof prof === 'number' ? prof.toFixed(1) : prof})`);
  await page.keyboard.press('l'); await clickSk([30, 20]); await clickSk([45, 20]); await escape(); await escape();
  await menu('tool-tangent-arc');
  await clickSk([45, 20]);
  ok(/where the arc ends/i.test(await status()), 'Tangent arc: after a click on a line\'s end it asks where the arc ends');
  await clickSk([55, 30]);
  s = await sk();
  const ta = s.entities.find((e) => e.type === 'arc');
  ok(ta && near(pt(s, ta.c).x, 45, 0.2) && s.constraints.some((c) => c.type === 'tangent' && c.refs.includes(ta.id)), 'the second click draws an arc tangent to the line, with its Tangent relation');
  await shot('ors4-tangent-arc');

  console.log('\n== 3 conic, 4 spline degree and weights');
  await freshSketch();
  await menu('tool-conic');
  await clickSk([0, 0]); await clickSk([30, 0]); await clickSk([15, 20]);
  await typeBox(0.5);
  ok((await of('conic'))[0]?.rho === 0.5 && /parabola/.test(await status()), 'start, end, apex, rho 0.5: a conic, named a parabola');
  await select([15, 10]);
  const rho = page.locator('[data-props] [data-conic] input');
  await rho.fill('0.75'); await rho.press('Enter'); await page.waitForTimeout(150);
  ok((await of('conic'))[0].rho === 0.75, 'its rho is changed in the panel (0.75)');
  await menu('tool-cspline');
  for (const q of [[0, 30], [10, 45], [20, 30], [30, 45], [40, 30]]) await clickSk(q);
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  await pc(() => window.partcraft.editor.setTool('select'));
  await clickSk([10, 45]);
  await page.waitForSelector('[data-props] [data-spline-shape]');
  let inputs = page.locator('[data-props] [data-spline-shape] input');
  await inputs.nth(0).fill('2'); await inputs.nth(0).press('Enter'); await page.waitForTimeout(150);
  inputs = page.locator('[data-props] [data-spline-shape] input');
  await inputs.nth(1).fill('4'); await inputs.nth(1).press('Enter'); await page.waitForTimeout(150);
  let sp = (await of('spline'))[0];
  ok(sp.deg === 2 && sp.w && sp.w[1] === 4, `a control spline's degree (2) and a point's weight (4) are set in the panel: ${JSON.stringify(sp.w)}`);
  await shot('ors4-conic-spline');

  console.log('\n== 5 point on a spline, 6 equal curvature, 8 collinear');
  await freshSketch();
  await page.keyboard.press('b');
  for (const q of [[0, 0], [10, 12], [25, 6], [40, 14]]) await clickSk(q);
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  const mid = await pc(() => { const w = window.partcraft; const S = w.S; const f = w.part.features.find((x) => x.id === w.editing); const e = f.sketch.entities.find((x) => x.type === 'spline'); const pts = S.tessSpline(f.sketch, e, 20); return pts[30]; });
  await page.keyboard.press('p'); await clickSk(mid);
  s = await sk();
  const on = s.constraints.find((c) => c.type === 'coincident' && c.u !== undefined);
  ok(!!on, 'a point clicked on a spline gets a point-on-spline relation');
  await page.keyboard.press('l'); await clickSk([-15, -4]); await clickSk([0, 0]); await escape();   // the line ends on a point: the chain is over
  await select([-7.5, -2], [4, 6]);
  const spPts = await pc(() => { const w = window.partcraft; const S = w.S; const f = w.part.features.find((x) => x.id === w.editing); const e = f.sketch.entities.find((x) => x.type === 'spline'); return S.tessSpline(f.sketch, e, 20)[10]; });
  await select([-7.5, -2], spPts);
  await propsButton(/Equal curvature/);
  s = await sk();
  ok(s.constraints.some((c) => c.type === 'curvature'), 'a line and a spline that meet are offered Equal curvature, and it is added');
  const kap = await pc(async () => { const w = window.partcraft; const S = w.S; const SP = await import('/assets/apps/partcraft/dev/sketch-spline.js'); const f = w.part.features.find((x) => x.id === w.editing); const e = f.sketch.entities.find((x) => x.type === 'spline'); return SP.curvatureAt(S.splineCurve(f.sketch, e), 0); });
  ok(Math.abs(kap) < 1e-6, `the spline now starts with no curvature, like the line (${kap.toExponential(1)} 1/mm)`);
  await page.keyboard.press('l'); await clickSk([10, -20]); await clickSk([22, -18]); await escape(); await clickSk([30, -12]); await clickSk([42, -9]); await escape(); await escape();
  await select([16, -19], [36, -10.5]);
  await propsButton(/Collinear/);
  s = await sk();
  const col = s.constraints.find((c) => c.type === 'collinear');
  const cross = (() => { if (!col) return 1; const [a, b] = col.refs.map((r) => s.entities.find((e) => e.id === r)); const p = pt(s, a.p1), q = pt(s, a.p2); return Math.max(...[b.p1, b.p2].map((id) => Math.abs((q.x - p.x) * (pt(s, id).y - p.y) - (q.y - p.y) * (pt(s, id).x - p.x)) / dist(p, q))); })();
  ok(!!col && cross < 1e-6, `Collinear puts the second line on the first (${cross.toExponential(1)} mm off)`);
  await shot('ors4-on-g2-collinear');

  console.log('\n== 7 reference (driven) dimensions');
  await freshSketch();
  await page.keyboard.press('r'); await clickSk([0, 0]); await clickSk([30, 20]); await escape();
  const dimLine = async (on1, place, value) => { await page.keyboard.press('d'); await clickSk(on1); await clickSk(place); if (value !== null) await typeBox(value); };
  await dimLine([15, 0], [15, -6], 30);
  await dimLine([30, 10], [37, 10], 20);
  await page.keyboard.press('d'); await clickSk([0, 0]); await clickSk([30, 20]); await clickSk([8, 14]);
  await page.waitForTimeout(100);
  s = await sk();
  const ref = s.constraints.find((c) => c.driven);
  ok(ref && near(ref.value, Math.hypot(30, 20), 1e-6) && /reference dimension/i.test(await status()) && await page.isHidden('[data-dim-input]'), `a third, over-defining dimension is added as a reference (${ref?.value.toFixed(3)}) with no value box, and the status says why`);
  ok(/Fully defined|Fully/i.test(await page.textContent('[data-sketch-state]')), 'the sketch stays fully defined: ' + (await page.textContent('[data-sketch-state]')).trim());
  await shot('ors4-reference-dim');
  await pc(() => { const w = window.partcraft; w.editor.setTool('select'); });
  const row = page.locator('[data-props] li').filter({ hasText: /\(reference\)/ }).first();
  await row.locator('button', { hasText: 'Make driving' }).click(); await page.waitForTimeout(150);
  ok((await sk()).constraints.some((c) => c.driven) && /has to stay a reference/i.test(await status()), 'Make driving is refused in words while it would over-define');
  const hrow = page.locator('[data-props] li').filter({ hasText: /Distance 30\s*Edit/ }).first();
  await hrow.locator('button', { hasText: 'Make reference' }).click(); await page.waitForTimeout(150);
  ok((await sk()).constraints.filter((c) => c.driven).length === 2, 'Make reference turns a driving dimension into a reference one');

  console.log('\n== 9 linked patterns and a pattern along a curve');
  await freshSketch({ cx: 30, cy: 10, s: 5 });
  await page.keyboard.press('c'); await clickSk([0, 0]); await clickSk([3, 0]); await escape();
  await select([0, 3]);
  await menu('tool-lpattern');
  await clickSk([0, -10]); await clickSk([12, -10]); await typeBox(4);
  s = await sk();
  ok(s.patterns?.length === 1 && s.entities.filter((e) => e.type === 'circle').length === 4, 'a linear pattern of a hole: 4 circles and a stored link');
  await page.keyboard.press('d'); await clickSk([0, 3]); await clickSk([-9, 9]); await typeBox(8);
  let radii = (await of('circle')).map((e) => e.r);
  ok(radii.length === 4 && radii.every((r) => near(r, 4, 1e-6)), 'dimensioning the original (⌀8) changes every copy: ' + radii.map((r) => r.toFixed(2)).join(', '));
  await escape(); await select([12, 4]);
  await page.waitForSelector('[data-props] [data-pattern]');
  const count = page.locator('[data-props] [data-pattern] input').first();
  await count.fill('6'); await count.press('Enter'); await page.waitForTimeout(150);
  ok((await of('circle')).length === 6, 'the count is changed to 6 in the panel');
  await shot('ors4-linked-pattern');
  await page.keyboard.press('b');
  for (const q of [[0, 20], [20, 32], [40, 20], [60, 28]]) await clickSk(q);
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  await page.keyboard.press('c'); await clickSk([0, 20]); await clickSk([0, 23.2]); await escape();
  await pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing); const c = f.sketch.entities.filter((e) => e.type === 'circle').at(-1); w.editor.setTool('select'); w.editor.sel.clear(); w.editor.sel.add(c.id); });
  await menu('tool-ppattern');
  const onPath = await pc(() => { const w = window.partcraft; const S = w.S; const f = w.part.features.find((x) => x.id === w.editing); const e = f.sketch.entities.find((x) => x.type === 'spline'); return S.tessSpline(f.sketch, e, 20)[30]; });
  await clickSk(onPath); await typeBox(5);
  s = await sk();
  ok(s.patterns?.some((p) => p.kind === 'curve') && s.entities.filter((e) => e.type === 'circle').length === 11, 'Pattern along a curve: 5 holes along the spline');
  const endBefore = await pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing); const p = f.sketch.patterns.find((q) => q.kind === 'curve'); const last = p.rows.at(-1).map((id) => f.sketch.entities.find((e) => e.id === id)).find((e) => e.type === 'point'); return [last.x, last.y]; });
  await pc(() => window.partcraft.editor.setTool('select'));
  const from = await sk2page([60, 28]), to = await sk2page([66, 40]);
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2); await page.mouse.move(...to); await page.mouse.up(); await page.waitForTimeout(200);
  const endAfter = await pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing); const p = f.sketch.patterns.find((q) => q.kind === 'curve'); const last = p.rows.at(-1).map((id) => f.sketch.entities.find((e) => e.id === id)).find((e) => e.type === 'point'); return [last.x, last.y]; });
  ok(Math.hypot(endAfter[0] - endBefore[0], endAfter[1] - endBefore[1]) > 3, `dragging the path's end moves the copies with it (last hole ${endBefore.map((v) => v.toFixed(1))} to ${endAfter.map((v) => v.toFixed(1))})`);
  await shot('ors4-pattern-curve');

  console.log('\n== 11 typed coordinates and arcs');
  await freshSketch({ cx: 15, cy: 10, s: 6 });
  await page.keyboard.press('l');
  await page.keyboard.press('0');
  await typeBox('0,0');
  await page.keyboard.press('@');
  await typeBox('@30<0');
  await page.keyboard.press('@');
  await typeBox('@0,20');
  await escape();
  s = await sk();
  const ls = s.entities.filter((e) => e.type === 'line');
  const ends = ls.map((l) => [pt(s, l.p1), pt(s, l.p2)].map((p) => [+p.x.toFixed(6), +p.y.toFixed(6)].join(',')).join(' '));
  ok(ls.length === 2 && ends[0] === '0,0 30,0' && ends[1] === '30,0 30,20', 'with the Line tool, typed "0,0", "@30<0", "@0,20" draw two exact lines: ' + ends.join(' | '));
  await pc(() => window.partcraft.editor.setTool('select'));
  const fill = async (kind, values) => { await page.selectOption('[data-props] [data-num-form] select', kind); await page.waitForTimeout(60); for (let i = 0; i < values.length; i++) await page.fill('#pc-num-' + i, values[i]); await page.click('[data-props] [data-num-form] button[type="submit"]'); await page.waitForTimeout(150); };
  await fill('arcser', ['30,20', '@-30,0', '15']);
  await fill('line', ['0,20', '@20<-90']);
  const typedArea = await pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing); const p = w.S.profile(f.sketch, 1440); return p.error || Math.abs(w.S.loopArea(p.loops[0])); });
  ok(typeof typedArea === 'number' && Math.abs(typedArea - (600 + Math.PI * 225 / 2)) < 0.05, `the form adds a typed arc (start, end, radius) and a polar line; the profile's area is ${typeof typedArea === 'number' ? typedArea.toFixed(3) : typedArea} (600 + half a circle of radius 15)`);
  await fill('tarc', ['@10,-10']);
  ok((await of('arc')).length === 2, 'the form adds a tangent arc from the last end');
  await fill('ellipse', ['60,10', '@8,0', '4']);
  await fill('conic', ['50,25', '@5,8', '@5,-8', '0.5']);
  await fill('spline', ['70,0; @5,5; @5<0']);
  s = await sk();
  ok(['ellipse', 'conic', 'spline'].every((t) => s.entities.some((e) => e.type === t)), 'and a typed ellipse, conic and spline');
  await fill('circle', ['abc', '3']);
  ok(/Check Center/.test(await status()), 'a bad value names the field: ' + (await status()).trim());
  await shot('ors4-typed');

  console.log('\n== 10 projected edges that follow the part');
  await freshSketch({ cx: 0, cy: 0, s: 6 });
  await page.keyboard.press('c'); await clickSk([0, 0]); await clickSk([12, 0]); await escape();
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await built();
  // a 3D view of the part from above is the sketch's own view on the top plane: click the rim of the extruded circle
  await pc(() => window.partcraft.editor.setView({ cx: 0, cy: 0, s: 8 }));
  await menu('tool-project');
  ok(/follows the part/i.test(await status()), 'Project edge says the copy follows the part');
  const depth = await pc(() => window.partcraft.part.features.find((f) => f.type === 'extrude').depth);
  const r0 = (await of('circle'))[0]?.r;
  let made = 0;
  for (const ang of [0.3, 1.4, 2.6, 3.9, 5.2]) {
    const r = await pc(() => window.partcraft.part.features[0].sketch.entities.find((e) => e.type === 'circle').r);
    await clickSk([r * Math.cos(ang), r * Math.sin(ang)]);
    made = (await of('circle')).length;
    if (made) break;
  }
  let proj = (await of('circle'))[0];
  ok(!!proj?.proj && proj.proj.faces.length === 2, `a click on the rim projects the edge and remembers its two faces (${proj?.proj?.faces.join(' + ')}; depth ${depth}; before: ${r0 ?? 'none'})`);
  await shot('ors4-project');
  await tool('exit-sketch'); await built();
  // change the first sketch's circle: the projected circle must follow
  await pc(() => window.partcraft.editSketch ? null : null);
  await page.dblclick('[data-tree] [data-feature="f1"]').catch(() => {});
  await page.waitForTimeout(200);
  if (await pc(() => window.partcraft.mode !== 'sketch')) { await pc(() => window.partcraft.selectFeature('f1')); await tool('sketch'); }
  await page.waitForFunction(() => window.partcraft.mode === 'sketch' && window.partcraft.editing === 'f1', null, { timeout: 15000 });
  await pc(() => window.partcraft.editor.setView({ cx: 0, cy: 0, s: 8 }));
  const r1 = (await of('circle'))[0].r;
  await page.keyboard.press('d'); await clickSk([r1 * Math.cos(2.2), r1 * Math.sin(2.2)]); await clickSk([-18, 18]); await typeBox(36);
  await tool('exit-sketch'); await built(); await page.waitForTimeout(300); await built();
  const followed = await pc(() => { const fs = window.partcraft.part.features.filter((f) => f.type === 'sketch'); const c = fs.at(-1).sketch.entities.find((e) => e.type === 'circle'); const res = window.partcraft.regen.results.get(fs.at(-1).id); return { r: c.r, status: res.status, warn: res.warning || '' }; });
  ok(followed.status === 'ok' && Math.abs(followed.r - 18) < 1e-3 && !followed.warn, `after the part's circle becomes ⌀36 the projected circle follows (radius ${followed.r.toFixed(4)})`);

  console.log('\n== save and open');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(text).version === 3 && /"proj"/.test(text), 'the saved part says version 3 and keeps the link');
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), text);
  await built();
  ok(await pc(() => { const w = window.partcraft; return w.part.features.length === 3 && [...w.regen.results.values()].every((r) => r.status === 'ok'); }), 'it opens again and every feature builds');

  console.log('\n== the mesh kernel worker loads the sketch modules');
  // the saved part with an ellipse boss added and the first circle changed, so the worker has a projected edge to move
  const warns = [];
  page.on('console', (m) => { if (m.type() === 'warning') warns.push(m.text()); });
  const direct = await pc(async (src) => {
    const base = '/assets/apps/partcraft/dev/';
    const { computeWorker } = await import(base + 'compute-worker.js');
    const part = JSON.parse(src);
    part.features[0].sketch.constraints.find((c) => c.type === 'diameter').value = 44;
    const w = computeWorker(['mesh-kernel-worker.js'], { name: 'ors4 sketch check' });
    const map = JSON.parse(document.querySelector('script[type="importmap"]')?.textContent || '{}').imports || {};
    try {
      const r = await w.call('meshRegen', { part, manifoldUrl: new URL(map['manifold-3d'], location.href).href });
      const moved = (r.followed || []).map(([id, sk]) => [id, sk.entities.find((e) => e.type === 'circle').r]);
      return { ok: [...r.results.values()].every((x) => x.status === 'ok'), moved, volume: r.stats?.volume };
    } catch (err) { return { error: err.message }; } finally { w.terminate?.(); }
  }, text);
  ok(direct.ok && direct.moved.length === 1 && Math.abs(direct.moved[0][1] - 22) < 1e-3, `a compute worker starts, builds the part and sends back the sketch whose projected edge moved: ${JSON.stringify(direct)}`);
  // and the page's own path: a part that looks big (160 patterned holes in an ellipse) is built in the mesh kernel worker
  const big = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Big');
    const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } }); S.addEllipse(a.sketch, [0, 0], [200, 0], 90);
    P.addFeature(part, 'extrude', { sketch: a.id, depth: 5 });
    const b = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } }); S.addPoint(b.sketch, -90, -40);
    const hole = P.addFeature(part, 'hole', { sketch: b.id, d: 4, through: true, reverse: true });
    P.addFeature(part, 'lpattern', { seeds: [hole.id], dir: { kind: 'world', axis: 'x' }, spacing: 1.1, count: 170 });
    return P.toJSON(part);
  });
  let spawned = 0;
  page.on('worker', () => spawned++);
  await page.waitForTimeout(20000);   // the site limits fast requests, and this run has made many: let its window pass
  await pc((t) => window.partcraft.openText(t, 'big.partcraft.json'), big);
  await built(); await page.waitForTimeout(400); await built();
  const used = await pc(() => ({ results: [...window.partcraft.regen.results.values()].map((r) => r.status + (r.message ? ' ' + r.message : '')), volume: window.partcraft.regen.stats?.volume }));
  ok(spawned > 0 || page.workers().length > 0, `the page started its own mesh kernel worker (${spawned} started, ${page.workers().length} running)`);
  ok(used.volume > 0 && !warns.some((w) => /mesh kernel worker failed/.test(w)), `the big part was built with no "mesh kernel worker failed" warning (volume ${used.volume?.toFixed(1)}; ${used.results.join(', ')})`);
  const onlyLibrary = limited.length > 0 && limited.every((u) => u === '/api/library/connect-auto');
  const left = h.problems.filter((m) => !(onlyLibrary && /status of 429/.test(m)));
  if (limited.length) console.log('  note 429 answers from: ' + [...new Set(limited)].join(', '));
  ok(left.length === 0, 'no console errors' + (left.length ? ': ' + left.join(' | ') : ''));
}

/** 0.15 MW.719: dimensions to the near or far edge of a circle, by real clicks and typed values (the brief's steps). */
async function circleEdges(h) {
  const { page, ok, pc, tool, shot, near, built } = h;
  const status = () => page.textContent('[data-status]');
  const sk2page = (p) => pc((q) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(q); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p, shift = false) => { const [x, y] = await sk2page(p); await page.mouse.move(x - 1, y - 1); await page.mouse.move(x, y); if (shift) await page.keyboard.down('Shift'); await page.mouse.click(x, y); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(150); };
  const typeBox = async (v) => { await page.waitForSelector('[data-dim-input]:not([hidden])'); await page.fill('[data-dim-input]', String(v)); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(200); };
  const sk = () => pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing) || w.part.features.filter((x) => x.type === 'sketch').at(-1); return JSON.parse(JSON.stringify(f.sketch)); });
  const centre = (s, n = 0) => { const c = s.entities.filter((e) => e.type === 'circle')[n]; const p = s.entities.find((e) => e.id === c.c); return { x: p.x, y: p.y, r: c.r, id: c.id }; };
  const dims = async (type) => (await sk()).constraints.filter((c) => c.type === type);
  const boxOf = (id) => pc((q) => { const e = window.partcraft.editor; e.draw(); const b = e.dimBoxes.find((k) => k.id === q); const r = e.canvas.getBoundingClientRect(); return b && [r.left + b.x + b.w / 2, r.top + b.y + b.h / 2]; }, id);
  const selectTool = () => pc(() => { window.partcraft.editor.setTool('select'); window.partcraft.editor.sel.clear(); });
  const pickDim = async (id) => { await selectTool(); const [x, y] = await boxOf(id); await page.mouse.click(x, y); await page.waitForSelector('[data-edge-block]'); };
  const retype = async (id, v) => { await selectTool(); const [x, y] = await boxOf(id); await page.mouse.dblclick(x, y); await typeBox(v); };
  const edge = async (side, end = 0) => { await page.locator(`[data-props] [data-edge-block] [data-edge="${side}"]`).nth(end).click(); await page.waitForTimeout(250); };
  const panel = () => page.locator('[data-props]').textContent();
  const solve = () => pc(() => ({ s: window.partcraft.lastSolve.status, c: window.partcraft.lastSolve.conflicts.length, r: window.partcraft.lastSolve.redundant.length }));
  const fresh = async (view) => {
    if (await pc(() => window.partcraft.mode === 'sketch')) { await tool('exit-sketch'); await built(); }
    await page.click('[data-cmd="new"]');
    if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0);
    await page.click('[data-plane="front"]');
    await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await pc((v) => window.partcraft.editor.setView(v), view);
  };
  const circle = async (c, r) => { await page.keyboard.press('c'); await clickSk(c); await clickSk([c[0] + r, c[1]]); await page.keyboard.press('Escape'); };
  const dim = async (a, b, at, v) => { await page.keyboard.press('d'); await clickSk(a); if (b) await clickSk(b); await clickSk(at); if (v !== undefined) await typeBox(v); else await page.keyboard.press('Escape'); await selectTool(); };

  console.log('\n== MW.719 1: a rectangle 100 x 60, a circle of 20, the near edge 5 from the left side');
  await fresh({ cx: 50, cy: 30, s: 6 });
  await page.keyboard.press('r'); await clickSk([0, 0]); await clickSk([100, 60]); await page.keyboard.press('Escape');
  await circle([40, 30], 10);
  await dim([40, 40], null, [52, 48], 20);
  ok(near(centre(await sk()).r, 10, 1e-6), 'the circle has a Diameter of 20');
  await dim([0, 45], [30, 30], [14, 52], 5);
  let k = (await dims('distance'))[0], c = centre(await sk());
  ok(k && k.side?.join() === 'center,near' && near(k.value, 5, 1e-9) && near(c.x - c.r, 5, 1e-6) && near(c.x, 15, 1e-6), `clicked on the near half: near edge 5, centre at ${c.x.toFixed(4)}`);
  await shot('sk-edge-1-near');

  console.log('\n== MW.719 2: diameter 30, the rim stays 5 away');
  await retype((await dims('diameter'))[0].id, 30);
  c = centre(await sk());
  ok(near(c.r, 15, 1e-6) && near(c.x, 20, 1e-6), `diameter 30: centre at ${c.x.toFixed(4)}, rim at ${(c.x - c.r).toFixed(4)}`);
  await shot('sk-edge-2-diameter');

  console.log('\n== MW.719 3: Far edge and Center from the right panel');
  await pickDim(k.id);
  ok(/Distance to the near edge 5/.test(await panel()) && /Near edge/.test(await panel()) && (await page.getAttribute('[data-edge="near"]', 'aria-pressed')) === 'true', 'the panel names it and shows Center / Near edge / Far edge, Near pressed');
  const before = JSON.stringify((await sk()).entities);
  await edge('far');
  k = (await dims('distance'))[0];
  ok(near(k.value, 35, 1e-6) && JSON.stringify((await sk()).entities) === before && /Distance to the far edge 35/.test(await panel()), `Far edge: ${k.value.toFixed(4)}, nothing moved`);
  await shot('sk-edge-3-far');
  await pickDim(k.id); await edge('center');
  k = (await dims('distance'))[0];
  ok(near(k.value, 20, 1e-6) && !k.side && JSON.stringify((await sk()).entities) === before, `Center: ${k.value.toFixed(4)}, nothing moved`);
  await pickDim(k.id); await edge('near');

  console.log('\n== MW.719 6: one size too many is added as a reference');
  c = centre(await sk());
  await dim([0, 15], [c.x, c.y], [10, 8]);
  const all = await dims('distance');
  ok(all.length === 2 && all[1].driven === true && (await solve()).c === 0, 'the centre distance on top of near edge and Diameter is a reference: ' + (await status()).trim());
  await shot('sk-edge-6-reference');

  console.log('\n== MW.719 7: save and open again');
  const json = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await tool('exit-sketch'); await built();
  await pc((t) => window.partcraft.openText(t, 'edges.partcraft.json'), json);
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features[0].id));
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 50, cy: 30, s: 6 }));
  k = (await dims('distance'))[0];
  ok(k.side?.join() === 'center,near' && near(k.value, 5, 1e-9) && JSON.parse(json).version === (await pc(() => window.partcraft.P.VERSION)), `opened again: the side is kept, file version ${JSON.parse(json).version}`);
  await retype(k.id, 8);
  ok(near(centre(await sk()).x, 23, 1e-6), 'and it still drives: 8 puts the centre at 23');
  const old = await pc((t) => { const j = JSON.parse(t); const s = j.features[0].sketch; s.constraints = s.constraints.filter((q) => q.type !== 'distance'); const p = s.entities.find((e) => e.type === 'point' && Math.hypot(e.x, e.y) > 1); s.constraints.push({ id: 'k900', type: 'distance', refs: [p.id, 'O'].filter((x) => x !== 'O').concat('O'), value: Math.hypot(p.x, p.y) }); j.version = 83; s.seq = 1000; return JSON.stringify(j); }, json);
  await tool('exit-sketch'); await built();
  await pc((t) => window.partcraft.openText(t, 'old.partcraft.json'), old);
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  const o = await pc(() => window.partcraft.part.features[0].sketch.constraints.find((q) => q.id === 'k900'));
  ok(o && !o.side && o.value > 1, `a part with a plain distance from before opens and reads ${o?.value.toFixed(3)}, no side`);

  console.log('\n== MW.719: the drawing takes the edge dimension from the part');
  await pc((t) => window.partcraft.openText(t, 'edges.partcraft.json'), json);
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  await tool('extrude'); await page.waitForTimeout(600); await built();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
  await pc(() => document.querySelector('[data-props] [data-dim="modeldims"], [data-cmd="dr-modeldims"]').click());
  await page.waitForTimeout(1500);
  const figures = await pc(() => [...document.querySelectorAll('svg text')].map((n) => n.textContent.trim()));
  ok(figures.includes('5') && figures.some((f) => /20/.test(f)), 'dimensions from the part show the 5 to the near edge and the diameter: ' + (await status()).trim() + ' [' + figures.filter((f) => /^\S{0,3}\d/.test(f)).slice(0, 12).join(' ') + ']');
  await shot('sk-edge-7-drawing');

  console.log('\n== MW.719 4: a point and a circle, horizontal, far edge');
  await fresh({ cx: 25, cy: 20, s: 8 });
  await page.keyboard.press('p'); await clickSk([0, 30]); await page.keyboard.press('Escape');
  await circle([40, 10], 8);
  await dim([0, 30], [47.9, 10.8], [24, 38], 50);
  k = (await dims('hdistance'))[0];
  let s = await sk(); c = centre(s); const p = s.entities.find((e) => e.type === 'point' && e.id !== s.entities.find((q) => q.type === 'circle').c);
  const ends = await pc((id) => { const e = window.partcraft.editor; return window.partcraft.S.edgeEnds(e.sk, e.sk.constraints.find((q) => q.id === id)); }, k?.id);
  ok(k && k.side?.join() === 'center,far' && near(k.value, 50, 1e-9) && near(c.x + c.r - p.x, 50, 1e-6) && near(ends[1][0], c.x + c.r, 1e-6) && near(ends[1][1], c.y, 1e-6), `Horizontal distance to the far edge 50: drawn to the rightmost point (${ends?.[1].map((v) => v.toFixed(2))}), radius ${c.r.toFixed(3)}`);
  await shot('sk-edge-4-hfar');
  // and from the panel's buttons: point and circle selected
  await selectTool(); await clickSk([p.x, p.y]); await clickSk([c.x, c.y + c.r], true);
  const names = await page.locator('[data-props] button').allTextContents();
  ok(['Distance', 'Horizontal distance', 'Vertical distance'].every((n) => names.includes(n)), 'the panel offers Distance, Horizontal distance and Vertical distance for a point and a circle');
  await page.locator('[data-props]').getByRole('button', { name: 'Vertical distance', exact: true }).click();
  await page.waitForSelector('[data-dim-input]:not([hidden])'); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(200);
  const v = (await dims('vdistance'))[0];
  ok(v && !v.side, 'Vertical distance from the panel starts at the centre');
  await pickDim(v.id); await edge('near');
  const v2 = (await dims('vdistance'))[0]; c = centre(await sk());
  ok(v2.side?.join() === 'center,near' && near(v2.value, Math.abs(30 - c.y) - c.r, 1e-5), `Near edge: ${v2.value.toFixed(3)}`);

  console.log('\n== MW.719 5: two circles, far and far');
  await fresh({ cx: 20, cy: 0, s: 9 });
  await circle([0, 0], 5);
  await circle([40, 0], 8);
  await dim([0, 5], null, [-10, 14], 10);
  await dim([40, 8], null, [52, 16], 16);
  await dim([-5, 0], [48, 0], [20, 14], 70);
  k = (await dims('distance'))[0];
  let a = centre(await sk(), 0), b = centre(await sk(), 1);
  ok(k && k.side?.join() === 'far,far' && near(Math.hypot(b.x - a.x, b.y - a.y) + a.r + b.r, 70, 1e-6), `over both circles 70 (side ${k?.side})`);
  await shot('sk-edge-5-overall');
  await retype((await dims('diameter'))[0].id, 24);
  a = centre(await sk(), 0); b = centre(await sk(), 1);
  ok(near(a.r, 12, 1e-6) && near(Math.hypot(b.x - a.x, b.y - a.y) + a.r + b.r, 70, 1e-6) && (await solve()).c === 0, 'one radius changed: still 70 over both');
  await pickDim(k.id);
  ok((await page.locator('[data-edge-block] [role="group"]').count()) === 2, 'one row of buttons for each circle');
  await edge('near', 0); await edge('near', 1);
  k = (await dims('distance'))[0];
  ok(k.side?.join() === 'near,near' && near(k.value, 70 - 2 * 12 - 2 * 8, 1e-5), `near and near is the gap: ${k.value.toFixed(3)}`);
  await pickDim(k.id);
  await shot('sk-edge-5-gap');
  await retype(k.id, 0);
  ok(near((await dims('distance'))[0].value, 30, 1e-5) && /more than zero/.test(await status()), 'zero is refused in words: ' + (await status()).trim());
  await page.keyboard.press('Escape');
}

const ok0 = (h) => h.ok(h.problems.length === 0, 'MW.719: no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-sketch/shots');
  const h = await startHarness({ ...a, exact: false });
  // --edges: the circle-edge dimension steps alone (0.15 MW.719); without it they run after the rest
  try { if (!process.argv.includes('--edges')) await run(h); await circleEdges(h); if (process.argv.includes('--edges')) ok0(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
