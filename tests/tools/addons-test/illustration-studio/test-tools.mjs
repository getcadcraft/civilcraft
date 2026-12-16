/* SPDX-License-Identifier: Apache-2.0 */
// The pointer tools of Illustration Studio (select, direct select, shapes, smart guides) driven with scripted events against the stub API.
import { ok, near, done } from './h.mjs';
import { load } from './stub.mjs';

const NAME = { select: 'VSSELECT', direct: 'VSDIRECT', pen: 'VSPEN', rect: 'VSRECT', ellipse: 'VSELLIPSE', polygon: 'VSPOLYGON', star: 'VSSTAR', line: 'VSLINE', arc: 'VSARC' };
const { api, doc } = await load();
api.storage.set('smartGuides', false);   // the other tests drag among many objects; smart guides have their own section
const start = (id) => api.commands.run(NAME[id]);
const drag = (id, a, b, mods = {}, steps = []) => api.drive(id, [{ type: 'down', ...a, ...mods }, ...steps, { type: 'move', ...b, ...mods }, { type: 'up', ...b, ...mods }]);
const objs = () => api.ctx.allObjects(doc);
const box = (o) => api.ctx.boxOf([o]);
const steps = () => doc.history.length;

await start('rect');
drag('rect', { x: 0, y: 0 }, { x: 100, y: 60 });
drag('rect', { x: 300, y: 0 }, { x: 340, y: 40 });
await start('ellipse'); drag('ellipse', { x: 500, y: 100 }, { x: 540, y: 120 }, { shift: true });
ok(objs().length === 3 && near(box(objs()[2]).w, box(objs()[2]).h, 1e-3), 'an ellipse tool drag with Shift = a circle');
await start('polygon'); drag('polygon', { x: 600, y: 100 }, { x: 640, y: 100 }, {}, [{ type: 'key', key: 'ArrowUp' }]);
ok(objs().length === 4 && objs()[3].subs[0].pts.length === 1 + 3 * 7, 'a polygon: Up arrow while dragging made 7 sides instead of 6', String(objs()[3]?.subs[0].pts.length));
await start('star'); drag('star', { x: 700, y: 100 }, { x: 740, y: 100 });
ok(objs()[4].subs[0].pts.length === 1 + 3 * 10, 'a five-point star');
await start('line'); drag('line', { x: 0, y: 200 }, { x: 80, y: 210 }, { shift: true });
const ln = objs()[5];
ok(ln.fill === 'none' && !ln.subs[0].closed && near(ln.subs[0].pts.at(-1).y, 200, 1e-6), 'a line tool drag with Shift is held at 45 degree steps (flat here) and has no fill');
await start('arc');
api.drive('arc', [{ type: 'down', x: 0, y: 300 }, { type: 'move', x: 100, y: 300 }, { type: 'up', x: 100, y: 300 }, { type: 'move', x: 50, y: 350 }, { type: 'down', x: 50, y: 350 }, { type: 'up', x: 50, y: 350 }]);
ok(objs().length === 7 && objs()[6].subs[0].pts.length === 7, 'an arc: drag the chord, then click the side');
await start('rect'); api.drive('rect', [{ type: 'down', x: 900, y: 0 }, { type: 'move', x: 930, y: 20, alt: true }, { type: 'up', x: 930, y: 20, alt: true }]);
ok(near(box(objs()[7]).x0, 870) && near(box(objs()[7]).x1, 930), 'rectangle from the center with Alt');
api.ctx.setRadius(5);
drag('rect', { x: 1000, y: 0 }, { x: 1040, y: 30 });
ok(objs()[8].subs[0].pts.length > 13, 'the bar\'s corner value rounds the next rectangle');
api.ctx.setRadius(0);
const n = objs().length;

// ---- select tool
await start('select');
api.select([]);
api.drive('select', [{ type: 'down', x: 50, y: 30 }, { type: 'up', x: 50, y: 30 }]);
ok(api.selection().length === 2 && api.ctx.selected()[0].name === 'Rectangle 1', 'a click selects the whole object (both members)');
// scale by the top-right handle (screen y flips: world (100,60) is the corner), Shift = proportional
let before = steps();
drag('select', { x: 100, y: 60 }, { x: 200, y: 90 }, { shift: true });
let b = box(api.ctx.selected()[0]);
ok(near(b.w, 200) && near(b.h, 120) && near(b.x0, 0) && near(b.y0, 0), 'scale from the corner handle, proportional with Shift, about the opposite corner', JSON.stringify([b.x0, b.y0, b.w, b.h]));
ok(steps() === before + 1, 'the whole drag was ONE undo step');
ok(api.selection().length === 2, 'the scaled object stays selected');
// Alt = about the center
drag('select', { x: 200, y: 120 }, { x: 250, y: 150 }, { alt: true });
b = box(api.ctx.selected()[0]);
ok(near(b.cx, 100) && near(b.cy, 60) && near(b.w, 300), 'Alt scales about the center', JSON.stringify([b.cx, b.cy, b.w]));
// move inside, Shift keeps one axis
before = steps();
api.drive('select', [{ type: 'down', x: 100, y: 60 }, { type: 'move', x: 140, y: 70, shift: true }, { type: 'up', x: 140, y: 70, shift: true }]);
b = box(api.ctx.selected()[0]);
ok(near(b.cx, 140) && near(b.cy, 60) && steps() === before + 1, 'drag inside moves, Shift keeps the axis; one step', JSON.stringify([b.cx, b.cy]));
// Alt-drag duplicates
const count = objs().length;
drag('select', { x: 140, y: 60 }, { x: 140, y: 200 }, { alt: true });
ok(objs().length === count + 1 && objs().filter((o) => o.name === 'Rectangle 1').length === 1, 'Alt-drag leaves the original and makes a copy with a new name');
ok(api.ctx.selected()[0].name !== 'Rectangle 1' && near(box(api.ctx.selected()[0]).cy, 200), 'the copy is the selection');
// rotate: drag just outside a corner
const sel = api.ctx.selected()[0], bb = box(sel);
const corner = { x: bb.x1 + 10, y: bb.y1 + 10 };
drag('select', corner, { x: corner.x - 40, y: corner.y + 30 }, { shift: true });
const turned = api.ctx.allObjects(doc).find((o) => o.key === sel.key);
ok(turned && box(turned).w !== bb.w, 'dragging outside a corner turns the object (the box changed)');
// marquee selects what it meets; empty click clears
api.select([]);
api.drive('select', [{ type: 'down', x: 345, y: -40 }, { type: 'move', x: 295, y: 45 }, { type: 'up', x: 295, y: 45 }]);
ok(api.selection().length === 2 && api.ctx.selected()[0].name === 'Rectangle 2', 'a marquee over Rectangle 2 selects it', JSON.stringify(api.ctx.selected().map((o) => [o.name, box(o)])));
api.drive('select', [{ type: 'down', x: 5000, y: 5000 }, { type: 'up', x: 5000, y: 5000 }]);
ok(api.selection().length === 0, 'a click on empty space clears the selection');
// shift-click adds
api.drive('select', [{ type: 'down', x: 320, y: 20 }, { type: 'up', x: 320, y: 20 }, { type: 'down', x: 520, y: 110, shift: true }, { type: 'up', x: 520, y: 110, shift: true }]);
ok(api.ctx.selected().length === 2, 'Shift-click adds an object to the selection');
// keys
api.select(api.ctx.allObjects(doc).find((o) => o.name === 'Rectangle 2').ids);
api.drive('select', [{ type: 'key', key: 'ArrowRight', shift: true }]);
ok(near(box(api.ctx.selected()[0]).x0, 310), 'Shift + arrow moves ten pixels (10 units at zoom 1)');
api.drive('select', [{ type: 'key', key: 'Delete' }]);
ok(!api.ctx.allObjects(doc).some((o) => o.name === 'Rectangle 2'), 'Delete erases the selected objects');

// a second press that is dragged is a move; one that comes up without a drag is a double click (direct select)
{
  const o = api.ctx.allObjects(doc)[0], bb = box(o), c = { x: bb.cx, y: bb.cy };
  await start('select');
  api.drive('select', [{ type: 'down', x: c.x, y: c.y, detail: 1 }, { type: 'up', x: c.x, y: c.y, detail: 1 }]);
  api.drive('select', [{ type: 'down', x: c.x, y: c.y, detail: 2 }, { type: 'move', x: c.x + 30, y: c.y + 10, down: true, dragged: true, detail: 2 }, { type: 'up', x: c.x + 30, y: c.y + 10, detail: 2 }]);
  const moved = box(api.ctx.selected()[0]);
  ok(near(moved.cx, c.x + 30) && near(moved.cy, c.y + 10) && api.ctx.tools.current() === 'select', 'a press-and-drag right after a click moves the object and stays in the select tool', JSON.stringify([bb, moved, api.ctx.tools.current()]));
  api.drive('select', [{ type: 'down', x: c.x + 30, y: c.y + 10, detail: 2 }, { type: 'up', x: c.x + 30, y: c.y + 10, detail: 2 }]);
  ok(api.ctx.tools.current() === 'direct', 'a double click without a drag goes to direct select', String(api.ctx.tools.current()));
  await start('select');
}

// ---- smart guides, in a drawing of two rectangles
{
  const { api: a2, doc: d2 } = await load();
  a2.storage.set('smartGuides', true);
  await a2.commands.run('VSRECT');
  a2.drive('rect', [{ type: 'down', x: 0, y: 0 }, { type: 'move', x: 100, y: 100 }, { type: 'up', x: 100, y: 100 }]);
  a2.drive('rect', [{ type: 'down', x: 300, y: 200 }, { type: 'move', x: 340, y: 240 }, { type: 'up', x: 340, y: 240 }]);
  await a2.commands.run('VSSELECT');
  const second = a2.ctx.allObjects(d2)[1];
  a2.select(second.ids);
  const move = (dx, dy) => { const c = a2.ctx.boxOf(a2.ctx.selected()); a2.drive('select', [{ type: 'down', x: c.cx, y: c.cy }, { type: 'move', x: c.cx + dx, y: c.cy + dy }, { type: 'up', x: c.cx + dx, y: c.cy + dy }]); return a2.ctx.boxOf(a2.ctx.selected()); };
  const on = move(-200, -168);
  ok(near(on.cy, 50) && near(on.cx, 120), 'a drag ending 2 px from another object\'s center line snaps onto it, on that axis only', JSON.stringify([on.cx, on.cy]));
  a2.storage.set('smartGuides', false);
  const off = move(30, 2);
  ok(near(off.cx, 150) && near(off.cy, 52), 'with smart guides off nothing snaps', JSON.stringify([off.cx, off.cy]));
  a2.storage.set('smartGuides', true);
  const far = move(200, 100);
  ok(near(far.cx, 350) && near(far.cy, 152), 'far from every line nothing snaps', JSON.stringify([far.cx, far.cy]));
}

// ---- direct select
await start('direct');
const r2 = api.ctx.allObjects(doc).find((o) => o.name === 'Rectangle 1');   // moved copy kept its own name; take the first object
const target = api.ctx.allObjects(doc)[0];
api.select(target.ids);
const a0 = target.subs[0].pts[0];
before = steps();
drag('direct', a0, { x: a0.x + 10, y: a0.y + 20 });
const after = api.ctx.allObjects(doc).find((o) => o.key === target.key);
ok(near(after.subs[0].pts[0].x, a0.x + 10) && near(after.subs[0].pts[0].y, a0.y + 20) && steps() === before + 1, 'drag an anchor: one undo step, the object follows');
ok(after.layer === target.layer && after.name === target.name, 'the edit keeps the layer and the name');
// handle drag on a smooth path
await start('pen');
api.drive('pen', [{ type: 'down', x: 2000, y: 0 }, { type: 'up', x: 2000, y: 0 }, { type: 'down', x: 2100, y: 0 }, { type: 'move', x: 2120, y: 30 }, { type: 'up', x: 2120, y: 30 }, { type: 'down', x: 2100, y: 100 }, { type: 'up', x: 2100, y: 100 }, { type: 'key', key: 'Enter' }]);
const p = api.ctx.allObjects(doc).at(-1);
ok(p.subs[0].pts.length === 7 && p.subs[0].smooth[1], 'the pen made a smooth middle anchor');
await start('direct');
api.select(p.ids);
// pick the anchor (selects it, shows its handles), then drag its out handle
api.drive('direct', [{ type: 'down', x: 2100, y: 0 }, { type: 'up', x: 2100, y: 0 }]);
const hOut = p.subs[0].pts[4];
api.drive('direct', [{ type: 'down', x: hOut.x, y: hOut.y }, { type: 'move', x: hOut.x + 10, y: hOut.y + 10 }, { type: 'up', x: hOut.x + 10, y: hOut.y + 10 }]);
const p2 = api.ctx.allObjects(doc).at(-1);
ok(near(p2.subs[0].pts[4].x, hOut.x + 10) && !near(p2.subs[0].pts[2].x, p.subs[0].pts[2].x), 'dragging a handle of a smooth anchor swings the other one');
api.drive('direct', [{ type: 'down', x: p2.subs[0].pts[4].x, y: p2.subs[0].pts[4].y, alt: true }, { type: 'move', x: p2.subs[0].pts[4].x + 5, y: p2.subs[0].pts[4].y, alt: true }, { type: 'up', x: p2.subs[0].pts[4].x + 5, y: p2.subs[0].pts[4].y, alt: true }]);
const p3 = api.ctx.allObjects(doc).at(-1);
ok(near(p3.subs[0].pts[2].x, p2.subs[0].pts[2].x) && !p3.subs[0].smooth[1], 'Alt-dragging a handle breaks the pair');
// Delete removes the selected anchor
api.drive('direct', [{ type: 'down', x: 2100, y: 0 }, { type: 'up', x: 2100, y: 0 }, { type: 'key', key: 'Delete' }]);
ok(api.ctx.allObjects(doc).at(-1).subs[0].pts.length === 4, 'Delete removes the selected anchor');
// arrow nudge
api.drive('direct', [{ type: 'down', x: 2000, y: 0 }, { type: 'up', x: 2000, y: 0 }, { type: 'key', key: 'ArrowUp', shift: true }]);
ok(near(api.ctx.allObjects(doc).at(-1).subs[0].pts[0].y, 10), 'Shift + arrow nudges the selected anchor ten pixels');
// the tools end clean
api.ctx.tools.stop();
ok(!api.tools.some((t) => t.running), 'every tool can be ended');
void r2; void n;
done();
