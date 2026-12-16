#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw738.mjs — 0.15 MW.738 on https://getcadcraft.com/lab/partcraft, with the mouse and keyboard: (1) a point the pointer
 * rested on gives a level guide, the point clicked on it gets Horizontal and stays level when the circle is dragged; Alt holds the
 * guide off; a line end gets a plumb guide; (2) Linear pattern › Fill a length: the count and step shown, the last copy ends at the
 * length, too short is refused; (3) More › Points from a table: the bad row is named, 19 points at the typed coordinates, one Undo
 * takes them all out; measured from the Top plane.
 *   node tools/partcraft-test/browser-mw738.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state } = cliArgs();
const h = await startHarness({ state, out: path.join(REPO, 'tmp/mw738/shots'), exact: false });
const { page, ok, pc, built, shot } = h;
const wait = (ms) => page.waitForTimeout(ms);

/** A new part with an empty sketch on the Front plane, open for editing, the view set. */
async function freshSketch() {
  await pc(async () => {
    const C = window.partcraft, part = C.P.newPart('T');
    C.P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: C.S.newSketch() });
    await C.openText(C.P.toJSON(part), 'T.partcraft.json');
  });
  await built();
  await pc(() => { const C = window.partcraft; C.editSketch(C.part.features[0].id); });
  await wait(400);
  await pc(() => window.partcraft.editor.setView({ cx: 30, cy: 0, s: 6 }));
  await wait(200);
}
/** Page coordinates of a sketch position. */
const at = (u, v) => pc(([a, b]) => { const E = window.partcraft.editor, r = E.canvas.getBoundingClientRect(), p = E.toScreen([a, b]); return [r.left + p[0], r.top + p[1]]; }, [u, v]);
const move = async (u, v) => { const [x, y] = await at(u, v); await page.mouse.move(x, y, { steps: 6 }); };
const click = async (u, v) => { await move(u, v); await page.mouse.down(); await page.mouse.up(); await wait(120); };
const key = async (k) => { await pc(() => window.partcraft.editor.canvas.focus?.()); await page.keyboard.press(k); await wait(80); };
const sk = () => pc(() => { const C = window.partcraft, s = C.part.features[0].sketch; return { entities: s.entities, constraints: s.constraints, patterns: s.patterns || [] }; });
const ed = () => pc(() => { const E = window.partcraft.editor; return { guides: [...E.guidePts], snap: E.snapAt ? { xy: E.snapAt.xy, guide: E.snapAt.guide || null, ref: E.snapAt.ref || null } : null, tool: E.tool }; });
const pt = (s, id) => s.entities.find((e) => e.id === id);

await wait(500);
const only4 = process.argv.includes('--face-and-touch');
if (!only4) {
console.log('\n== 1. guides from a rested point');
await freshSketch();
await key('c');
await click(12.37, 5.21); await click(18.37, 5.21);
await key('Escape');
let s = await sk();
const circle = s.entities.find((e) => e.type === 'circle');
ok(!!circle, 'a circle drawn with two clicks');
let c = pt(s, circle.c);
await key('p');
await move(c.x + 20, c.y + 0.3);
let e = await ed();
ok(!e.snap.guide, 'before anything was rested on, no guide');
await move(c.x, c.y); await wait(650);
e = await ed();
ok(e.guides.includes(circle.c), 'resting on the centre remembers it');
await move(c.x + 24, c.y + 0.6);
e = await ed();
ok(e.snap.guide && e.snap.guide[0].type === 'horizontal' && e.snap.guide[0].ref === circle.c && e.snap.xy[1] === c.y, 'moving right: a level guide, the pointer exactly at the centre height');
await shot('1-guide');
await page.keyboard.down('Alt'); await move(c.x + 25, c.y + 0.6);
e = await ed();
ok(!e.snap.guide, 'Alt held: no guide');
await page.keyboard.up('Alt'); await move(c.x + 24, c.y + 0.6);
await page.mouse.down(); await page.mouse.up(); await wait(200);
s = await sk();
let p = s.entities.filter((q) => q.type === 'point' && q.id !== circle.c).at(-1);
let rel = s.constraints.find((k) => k.type === 'horizontal' && k.refs.includes(p.id) && k.refs.includes(circle.c));
ok(!!rel && p.y === c.y, `the clicked point is level (${p.y} = ${c.y}) and has Horizontal with the centre`);
await key('s');
const c0 = { x: c.x, y: c.y };
let [x, y] = await at(c0.x, c0.y); await page.mouse.move(x, y); await page.mouse.down();
[x, y] = await at(c0.x + 3, c0.y - 14); await page.mouse.move(x, y, { steps: 12 }); await page.mouse.up(); await built(); await wait(300);
s = await sk(); c = pt(s, circle.c); p = pt(s, p.id);
ok(Math.abs(c.y - (c0.y - 14)) < 0.5 && Math.abs(p.y - c.y) < 1e-9, `circle dragged down to y ${c.y.toFixed(3)}: the point went with it, y ${p.y.toFixed(3)}`);
await shot('1-dragged');
// a line end plumb under the point
await key('l');
await move(p.x, p.y); await wait(650);
await click(c.x - 8, p.y - 14);
await move(p.x + 0.5, p.y - 18);
e = await ed();
ok(e.snap.guide?.some((g) => g.type === 'vertical' && g.ref === p.id), 'line tool: a plumb guide under the rested point');
await page.mouse.down(); await page.mouse.up(); await wait(200); await key('Escape'); await key('Escape');
s = await sk();
const line = s.entities.filter((q) => q.type === 'line').at(-1);
const end = pt(s, line.p2);
ok(end.x === p.x && s.constraints.some((k) => k.type === 'vertical' && k.refs.includes(end.id) && k.refs.includes(p.id)), 'the line end has Vertical with that point');
ok((await pc(() => window.partcraft.lastSolve)).redundant.length === 0, 'nothing is over-defined');
await key('r');
ok((await ed()).guides.length === 0, 'choosing another tool forgets the remembered points');
// automatic relations off: the guide still places the point, without a relation
await pc(() => { window.partcraft.editor.autoRelations = false; });
await key('p');
await move(p.x, p.y); await wait(650);
const before = (await sk()).constraints.length;
await click(p.x + 14, p.y + 0.6);
s = await sk();
const free = s.entities.filter((q) => q.type === 'point').at(-1);
ok(free.id !== p.id && free.y === p.y && s.constraints.length === before, 'automatic relations off: the point is placed level, with no relation');
await pc(() => { window.partcraft.editor.autoRelations = true; });

console.log('\n== 2. fill a length');
await freshSketch();
await pc(() => window.partcraft.run('tool-circle'));
await click(3.3, 4.4); await move(9, 4.4); await page.keyboard.type('8'); await wait(150);
console.log('    state while typing: ' + await pc(() => { const E = window.partcraft.editor; return JSON.stringify({ tool: E.tool, step: !!E.step, dd: E.step?.dd, dimDraw: E.dimDraw, input: E.input.hidden ? null : E.input.value, focus: document.activeElement?.tagName + '.' + document.activeElement?.className }); }));
await page.keyboard.press('Enter'); await wait(400);
await key('Escape'); await key('s');
s = await sk();
const one = s.entities.find((q) => q.type === 'circle');
if (!one) { await shot('zz-typed'); console.log('    ' + JSON.stringify(s) + ' ' + h.problems.join(' | ')); }
ok(one && Math.abs(one.r - 4) < 1e-12, 'an 8 mm circle (typed)');
c = pt(s, one.c);
await click(c.x, c.y + 4);
await pc(() => window.partcraft.run('tool-lpattern'));
await page.waitForSelector('[data-fill-block]');
await page.fill('[data-fill="length"]', '15'); await page.fill('[data-fill="gap"]', '10');
let info = await page.textContent('[data-fill-info]');
ok(/Too short/.test(info) && /26/.test(info) && await page.isDisabled('[data-fill-make]'), 'length 15: refused in words: ' + info);
await page.fill('[data-fill="length"]', '100');
info = await page.textContent('[data-fill-info]');
ok(/^6 copies/.test(info) && /18\.4/.test(info), 'length 100, gap 10: ' + info);
await shot('2-fill');
await page.click('[data-fill-make]'); await built(); await wait(300);
s = await sk();
let circles = s.entities.filter((q) => q.type === 'circle').map((q) => pt(s, q.c).x).sort((a, b) => a - b);
ok(s.patterns.length === 1 && s.patterns[0].kind === 'linear' && s.patterns[0].count === 6 && circles.length === 6, 'a linked linear pattern of 6');
ok(Math.abs((circles.at(-1) + 4) - (circles[0] - 4) - 100) < 1e-9, `from the start of the first to the end of the last: ${((circles.at(-1) + 4) - (circles[0] - 4)).toFixed(12)}`);
await shot('2-made');
await pc(() => window.partcraft.undoRedo(true)); await wait(300);
s = await sk();
ok(s.patterns.length === 0 && s.entities.filter((q) => q.type === 'circle').length === 1, 'one Undo takes the pattern out');
// three circles together
await freshSketch();
await pc(() => window.partcraft.run('tool-circle'));
for (const u of [0, 9, 18]) { await click(u, 0); await move(u + 3, 0); await page.keyboard.type('8'); await page.keyboard.press('Enter'); await wait(400); }
await key('Escape'); await key('s');
await pc(() => { const C = window.partcraft, E = C.editor; E.sel = new Set(C.part.features[0].sketch.entities.filter((q) => q.type === 'circle').map((q) => q.id)); });
await pc(() => window.partcraft.run('tool-lpattern'));
await page.waitForSelector('[data-fill-block]');
await page.fill('[data-fill="length"]', '100'); await page.fill('[data-fill="gap"]', '10');
info = await page.textContent('[data-fill-info]');
ok(/^3 copies/.test(info) && /Selection size 26/.test(info), 'three 8 mm circles, 9 apart (26 long): ' + info);
await page.click('[data-fill-make]'); await built(); await wait(300);
s = await sk();
circles = s.entities.filter((q) => q.type === 'circle').map((q) => pt(s, q.c).x).sort((a, b) => a - b);
ok(circles.length === 9 && Math.abs((circles.at(-1) + 4) - (circles[0] - 4) - 100) < 1e-9, `9 circles, ${((circles.at(-1) + 4) - (circles[0] - 4)).toFixed(12)} from end to end`);

console.log('\n== 3. points from a table');
await pc(async () => { const C = window.partcraft; C.exitSketch(); await C.openText(C.P.toJSON(C.P.newPart('Pts')), 'Pts.partcraft.json'); });
await built(); await wait(400);
const openBox = async () => {
  if (!await page.isVisible('.pc-tools [data-cmd="points-table"]')) await page.locator('.pc-tools details:has([data-cmd="points-table"]) > summary').first().click();
  await page.click('.pc-tools [data-cmd="points-table"]');
  await page.waitForSelector('[data-points-table]');
};
await openBox();
const rows = Array.from({ length: 20 }, (_, i) => (i === 12 ? '12, abc, 3' : `${i * 5}, ${i}, ${-i * 0.5}`));
await page.fill('[data-points-paste]', 'x, y, z\n' + rows.join('\n'));
info = await page.textContent('[data-points-info]');
const bad = await page.textContent('[data-points-bad]');
ok(/19/.test(info) && /header/.test(info), 'the box says 19 points and a header row: ' + info);
ok(/\b14\b/.test(bad), 'and names the bad row (row 14 of the pasted text): ' + bad);
await shot('3-box');
const depth = await pc(() => window.partcraft.undoDepth);
await page.click('[data-points-make]'); await built(); await wait(600);
let pts = await pc(() => window.partcraft.part.features.filter((f) => f.type === 'point').map((f) => [f.mode, ...f.p, window.partcraft.regen.refGeom.get(f.id)?.p]));
ok(pts.length === 19 && pts.every((q) => q[0] === 'xyz' && q[4] && q[4].join() === q.slice(1, 4).join()), '19 reference points, each built where it says');
ok(pts[1].slice(1, 4).join() === '5,1,-0.5' && pts.at(-1).slice(1, 4).join() === '95,19,-9.5', 'at the typed coordinates');
ok(await pc(() => window.partcraft.undoDepth) === depth + 1, 'one undo step');
await shot('3-made');
await page.keyboard.press('Control+z'); await built(); await wait(500);
ok(await pc(() => window.partcraft.part.features.length) === 0, 'Undo (Ctrl+Z) takes all 19 out');
await openBox();
await page.selectOption('[data-points-from]', 'base:top');
await page.fill('[data-points-paste]', '10\t20\t5\n1\t2');
await page.click('[data-points-make]'); await built(); await wait(400);
pts = await pc(() => window.partcraft.part.features.filter((f) => f.type === 'point').map((f) => f.p.join()));
ok(pts.join('|') === '10,5,-20|1,0,-2', 'measured from the Top plane: ' + pts.join(' | '));
await openBox();
await page.click('[data-points-cancel]');
ok(await pc(() => !document.querySelector('[data-points-table]') && window.partcraft.part.features.length === 2), 'Cancel changes nothing');
}

console.log('\n== 4. a picked flat face, and a touched point');
await pc(async () => {
  const C = window.partcraft, part = C.P.newPart('Box'), sketch = C.S.newSketch();
  C.S.addRect(sketch, [0, 0], [40, 30]);
  const f = C.P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch });
  C.P.addFeature(part, 'extrude', { sketch: f.id, depth: 10 });
  if (C.mode === 'sketch') C.exitSketch();
  await C.openText(C.P.toJSON(part), 'Box.partcraft.json');
});
await built(); await wait(500);
await pc(() => window.partcraft.run('view-front')); await wait(1200);
const box = await pc(() => { const r = window.partcraft.view.renderer.domElement.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
await page.mouse.click(box[0], box[1]); await wait(500);
const picked = await pc(() => { const p = window.partcraft.pick; return p ? { kind: p.kind, flat: p.flat, ref: !!p.ref } : null; });
ok(picked?.kind === 'face' && picked.ref, 'a click on the box picks its front face: ' + JSON.stringify(picked));
if (!await page.isVisible('.pc-tools [data-cmd="points-table"]')) await page.locator('.pc-tools details:has([data-cmd="points-table"]) > summary').first().click();
await page.click('.pc-tools [data-cmd="points-table"]');
await page.waitForSelector('[data-points-table]');
ok(await page.inputValue('[data-points-from]') === 'face', 'the box offers the picked face and has it chosen');
await page.fill('[data-points-paste]', '0,0,0\n3,4,5');
await shot('4-face');
await page.click('[data-points-make]'); await built(); await wait(500);
const two = await pc(() => window.partcraft.part.features.filter((f) => f.type === 'point').map((f) => f.p));
ok(two.length === 2 && Math.abs(two[0][2] - 10) < 1e-9 && Math.abs(two[1][2] - 15) < 1e-9 && Math.abs(Math.hypot(two[1][0] - two[0][0], two[1][1] - two[0][1]) - 5) < 1e-9, 'x, y run on the face (z = 10) and z away from it: ' + JSON.stringify(two));
await freshSketch();
await pc(() => window.partcraft.run('tool-circle'));
await click(20, 5); await click(26, 5);
await pc(() => window.partcraft.run('tool-line'));
const centre = await pc(() => { const k = window.partcraft.part.features[0].sketch; const c = k.entities.find((q) => q.type === 'circle'); const o = k.entities.find((q) => q.id === c.c); return { id: c.c, x: o.x, y: o.y }; });
const [tx, ty] = await at(centre.x, centre.y);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await wait(200);
ok((await ed()).guides.includes(centre.id), 'a finger touching a point remembers it at once');
h.problems.splice(0, h.problems.length, ...h.problems.filter((m) => !/status of 429/.test(m)));   // the shared test sign-in's request limit on the shell's account calls
ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
await h.finish();
