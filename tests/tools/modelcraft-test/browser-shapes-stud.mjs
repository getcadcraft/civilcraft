#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 420
/**
 * browser-shapes-stud.mjs: MW.1265, the studded brick at /lab/modelcraft. Shapes > Building > Studded brick, each kind closed;
 * select it: the handles step in whole studs and plates (Alt does not free them); Scale tool 1.4 along the length and a typed
 * size in Entity info make it again in whole studs; one Undo each.
 *   tools/gpu-remote/run.sh --session mwmodel --lab -- tools/modelcraft-test/browser-shapes-stud.mjs
 */
import path from 'node:path';
import { ok, start, OUT } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start({ viewport: { width: 1440, height: 900 } });
// the first-run guide card can lie over a size handle: it is switched off for this check
await ev(() => { localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour.auto', 'off'); });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
await ev(async () => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; window.__load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f); window.__M = await window.__load('model\\.js'); window.__V = await window.__load('vec\\.js'); });
await page.selectOption('[data-units]', 'mm');
await ev(async () => { window.__H = await window.__load('shapes-shelf-handles\\.js'); window.__R = await window.__load('shapes-shelf\\.js'); });
const wait = async () => { await frame(); await page.waitForTimeout(250); await frame(); };
const msg = () => ev(() => window.modelcraft.ui.msg?.textContent ?? document.querySelector('[data-msg]')?.textContent);
const brick = () => ev(() => {
  const m = window.modelcraft.model, c = m.context([]), ids = [...c.def.insts.keys()];
  const i = c.def.insts.get(ids[0]), d = m.def(i.def), b = m.bbox(d, i.m), I = d.mesh.info();
  return { n: ids.length, size: b.max.map((v, k) => Math.round((v - b.min[k]) * 1e5) / 100), sizes: d.shape?.sizes || null, closed: I.closed, volume: I.volume, scale: [0, 1, 2].map((q) => Math.hypot(i.m[q * 4], i.m[q * 4 + 1], i.m[q * 4 + 2])) };
});
const fit = async () => { await ev(() => { const mc = window.modelcraft; const b = mc.model.bbox(); mc.cam.fit(b); mc.view.invalidate(); }); await wait(); };

// ---- lane 1: the shelf ----
await ev(() => window.modelcraft.tools.set('shapes'));
await page.waitForSelector('[data-sh-panel]');
await page.click('[data-sh-group="building"]');
ok(await page.isVisible('[data-sh-shape="studBrick"]'), 'Shapes > Building has a Studded brick tile');
ok((await page.textContent('[data-sh-shape="studBrick"]')).trim() === 'Studded brick', 'the tile is called Studded brick');
await page.click('[data-sh-shape="studBrick"]');
const panel = await ev(() => ({ labels: [...document.querySelectorAll('[data-sh-sizes] label > span')].map((e) => e.textContent), kind: document.querySelector('#mc-sh-kind')?.selectedOptions[0]?.textContent, nx: document.querySelector('#mc-sh-nx')?.value, ny: document.querySelector('#mc-sh-ny')?.value, plates: document.querySelector('#mc-sh-plates')?.value, fit: document.querySelector('#mc-sh-fit')?.value, note: document.querySelector('[data-sh-stud]')?.textContent }));
console.log('  panel', JSON.stringify(panel));
ok(panel.kind === 'Brick' && panel.nx === '2' && panel.ny === '4' && panel.plates === '3' && panel.fit === '0.1', 'starts as Brick, 2 across, 4 along, 3 plates, fit 0.1');
ok(['Kind', 'Studs across', 'Studs along', 'Height (plates)', 'Fit (mm)', 'Scale'].every((l) => panel.labels.includes(l)), 'the size names are worded');
await page.click('[data-sh-insert]');
await wait(); await fit();
let b = await brick();
console.log('  placed', JSON.stringify(b.size), b.closed, JSON.stringify(b.sizes));
ok(b.n === 1 && b.closed && b.volume > 0, 'placed: a closed solid with a positive volume');
ok(Math.abs(b.size[0] - 32) < 0.01 && Math.abs(b.size[1] - 16) < 0.01 && Math.abs(b.size[2] - 11.3) < 0.01, '32 x 16 x 9.6 mm with 1.7 mm studs', JSON.stringify(b.size));
await shot('mw1265-1-brick');
const setField = async (k, v) => { if (k === 'kind' || k === 'bscale') await page.selectOption('#mc-sh-' + k, v); else { await page.fill('#mc-sh-' + k, v); await page.press('#mc-sh-' + k, 'Tab'); } await wait(); };
for (const [i, name, size] of [[1, 'Plate', [32, 16, 4.9]], [2, 'Tile', [32, 16, 9.6]], [3, 'Slope', [32, 16, 11.3]], [4, 'Round', [8, 8, 11.3]]]) {
  await setField('kind', String(i));
  if (i === 2 || i === 3) await setField('plates', '3');
  b = await brick();
  const studs = await ev(() => document.querySelector('[data-sh-stud]')?.textContent);
  ok(b.closed && b.volume > 0 && size.every((v, k) => Math.abs(b.size[k] - v) < 0.01), `${name}: closed, ${size.join(' x ')} mm`, JSON.stringify([b.closed, b.size, studs]));
  if (i === 3 || i === 4) { await fit(); await shot('mw1265-2-' + name.toLowerCase()); }
}
await setField('kind', '0');
await setField('bscale', '1');
b = await brick();
ok(b.closed && Math.abs(b.size[0] - 64) < 0.01 && Math.abs(b.size[2] - 22.6) < 0.01, 'scale 2x doubles every length', JSON.stringify(b.size));
await setField('bscale', '0');
b = await brick();
ok(Math.abs(b.size[0] - 32) < 0.01 && b.sizes.ny === 4 && b.sizes.nx === 2 && b.sizes.plates === 3, 'back to Brick 2 x 4 x 3', JSON.stringify(b.sizes));

// ---- lane 2: handles ----
await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([{ t: 'i', id: [...mc.model.context([]).def.insts.keys()][0] }]); });
await fit();
await wait();
const H = () => ev(() => { const mc = window.modelcraft, h = window.__H.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel); if (!h) return null; const vp = mc.cam.viewProj(), r = mc.ui.over.getBoundingClientRect(); return h.list.map((q) => { const s = mc.cam.project(q.p, vp); return { k: q.k, value: q.value, x: r.left + s[0], y: r.top + s[1], p: q.p, axis: q.axis }; }); });
const screenOf = (p) => ev((p) => { const mc = window.modelcraft, s = mc.cam.project(p, mc.cam.viewProj()), r = mc.ui.over.getBoundingClientRect(); return { x: r.left + s[0], y: r.top + s[1] }; }, p);
let hs = await H();
ok(!!hs && ['nx', 'ny', 'plates'].every((k) => hs.some((q) => q.k === k)), 'the selected brick has handles for studs across, studs along and plates', JSON.stringify(hs?.map((q) => q.k)));
const drag = async (k, metres, { alt = false, label = null } = {}) => {
  const q = (await H()).find((x) => x.k === k);
  const to = await screenOf(q.p.map((v, i) => v + q.axis[i] * metres));
  await page.mouse.move(q.x, q.y); await frame();
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 8 }); await wait();
  const said = await msg();
  if (label) await shot(label);
  await page.mouse.up(); await wait();
  if (alt) await page.keyboard.up('Alt');
  return said;
};
const undo = async () => { await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await wait(); };
const x0 = await ev(() => { const m = window.modelcraft.model, c = m.context([]), i = [...c.def.insts.values()][0]; return m.bbox(m.def(i.def), i.m).min[0]; });
let n0 = await ev(() => window.modelcraft.model.undoStack.length);
let said = await drag('ny', 0.009, { label: 'mw1265-3-five-studs' });
b = await brick();
ok(b.sizes.ny === 5 && b.sizes.nx === 2 && Math.abs(b.size[0] - 40) < 0.01 && b.closed, 'width handle a little over one stud: 5 studs along, 40 mm', JSON.stringify([b.sizes, b.size]));
ok(said === '5 studs', 'the label reads "5 studs"', said);
ok(b.scale.every((s) => Math.abs(s - 1) < 1e-9), 'made again, not stretched (placement scale 1)', JSON.stringify(b.scale));
const studsNow = await ev(() => window.__R.studBrickPlan(window.modelcraft.model.def([...window.modelcraft.model.context([]).def.insts.values()][0].def).shape.sizes).studs.length);
ok(studsNow === 10, '10 studs', String(studsNow));
const x1 = await ev(() => { const m = window.modelcraft.model, c = m.context([]), i = [...c.def.insts.values()][0]; return m.bbox(m.def(i.def), i.m).min[0]; });
ok(Math.abs(x1 - x0) < 1e-9, 'the far end stayed where it was', `${x0} ${x1}`);
ok((await ev(() => window.modelcraft.model.undoStack.length)) === n0 + 1, 'one undo step for the drag');
await undo();
ok((await brick()).sizes.ny === 4, 'Undo: 4 studs again');
await drag('ny', 0.009, { alt: true });
b = await brick();
ok(b.sizes.ny === 5 && Math.abs(b.size[0] - 40) < 0.01, 'with Alt it is still whole studs', JSON.stringify([b.sizes, b.size]));
await undo();
said = await drag('plates', 0.0034);
b = await brick();
ok(b.sizes.plates === 4 && Math.abs(b.size[2] - 14.5) < 0.01, 'the height handle steps in plates', JSON.stringify([b.sizes, b.size]));
ok(said === '4 plates', 'its label reads "4 plates"', said);
await undo();

// ---- Scale tool: 1.4 along the length ----
await ev(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.context([]).def.insts.keys()][0] }]); mc.tools.set('scale'); });
await wait();
const grip = await ev(() => { const mc = window.modelcraft, T = mc.tools.tool; const i = mc.model.context([]).def.insts.values().next().value, b = mc.model.bbox(mc.model.def(i.def), i.m); const g = T.grips.find((q) => q.mask[0] && !q.mask[1] && !q.mask[2] && Math.abs(q.p[0] - b.max[0]) < 1e-9); const s = mc.cam.project(g.p, mc.cam.viewProj()), r = mc.ui.over.getBoundingClientRect(); return { x: r.left + s[0], y: r.top + s[1] }; });
n0 = await ev(() => window.modelcraft.model.undoStack.length);
await page.mouse.move(grip.x, grip.y); await wait();
await page.mouse.click(grip.x, grip.y); await wait();
await page.keyboard.type('1.4'); await page.keyboard.press('Enter'); await wait();
b = await brick();
said = await msg();
ok(said === 'Made again as 2 × 6 studs, 3 plates.', 'the status line says "Made again as 2 × 6 studs, 3 plates."', said);
ok(b.sizes.ny === 6 && Math.abs(b.size[0] - 48) < 0.01 && Math.abs(b.size[1] - 16) < 0.01 && b.closed && b.scale.every((s) => Math.abs(s - 1) < 1e-9), 'Scale 1.4 along the length: 6 studs, 48 mm, not stretched', JSON.stringify([b.sizes, b.size, b.scale]));
ok((await ev(() => window.modelcraft.model.undoStack.length)) === n0 + 1, 'one undo step for the scale');
await shot('mw1265-4-scaled');
await undo();
ok((await brick()).sizes.ny === 4, 'Undo: 4 studs again');

// ---- a typed size in Entity info ----
await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([{ t: 'i', id: [...mc.model.context([]).def.insts.keys()][0] }]); });
await wait();
ok(await page.isVisible('#mc-size0'), 'Entity info has size boxes for the brick');
n0 = await ev(() => window.modelcraft.model.undoStack.length);
await page.fill('#mc-size0', '45'); await page.press('#mc-size0', 'Enter'); await wait();
b = await brick(); said = await msg();
ok(b.sizes.ny === 6 && Math.abs(b.size[0] - 48) < 0.01, 'typed width 45 mm: 6 studs (48 mm)', JSON.stringify([b.sizes, b.size]));
ok(said === 'Made again as 2 × 6 studs, 3 plates.', 'with the same status line', said);
ok((await ev(() => window.modelcraft.model.undoStack.length)) === n0 + 1, 'one undo step for the typed size');
await ev(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.context([]).def.insts.keys()][0] }]); });
await wait();
await page.fill('#mc-size2', '17.7'); await page.press('#mc-size2', 'Enter'); await wait();
b = await brick();
ok(b.sizes.plates === 5 && Math.abs(b.size[2] - 17.7) < 0.01, 'typed height 17.7 mm: 5 plates', JSON.stringify([b.sizes, b.size]));
await shot('mw1265-5-typed');

// ---- the Scale dialog's route, and a brick edited as plain geometry ----
const plain = await ev(async () => {
  const mc = window.modelcraft, N = await window.__load('scale-nu\\.js'), m = mc.model, id = [...m.context([]).def.insts.keys()][0], out = [];
  const d = m.def(m.context([]).def.insts.get(id).def);
  m.change('edit', () => { delete d.shape; });
  N.scaleSelection(m, [], [{ t: 'i', id }], [1.4, 1, 1], [0, 0, 0], 'scale', out);
  const i = m.context([]).def.insts.get(id);
  return { out: out.length, sx: Math.hypot(i.m[0], i.m[1], i.m[2]) };
});
ok(plain.out === 0 && Math.abs(plain.sx - 1.4) < 1e-9, 'a brick without its recipe scales as any mesh', JSON.stringify(plain));

// ---- 0.16 MW.1438: bricks in a group scaled as a whole, by the Scale tool ----
const build = (deep) => ev(async (deep) => {
  const S = window.__R, P = await window.__load('shapes-shelf-place\\.js'), mc = window.modelcraft, m = mc.model, V = window.__V;
  mc.tools.set('select'); mc.host.setSel([]);
  m.change('clear', () => { m.root.insts.clear(); });
  const sizes = S.defaultSizes('studBrick');
  const g = m.change('make', (mm) => {
    const brick = (x) => { const d = mm.newMeshDef(P.shapeMesh(S.makeShape('studBrick', sizes)), 'brick'); d.shape = P.recipeOf('studBrick', sizes, d.mesh); return mm.place(mm.root, d.id, V.translation([x, 0, 0])); };
    const ids = [brick(0.016), brick(0.048)];
    const box = mm.newMeshDef(P.shapeMesh(S.makeShape('box', { width: 0.02, depth: 0.02, height: 0.02 })), 'box');
    ids.push(mm.place(mm.root, box.id, V.translation([0.08, 0, 0])));
    let g = mm.makeGroup(mm.root, ids.map((id) => ({ t: 'i', id })), 'group');
    if (deep) g = mm.makeGroup(mm.root, [{ t: 'i', id: g }], 'group');
    return g;
  });
  mc.host.changed();
  return g;
}, deep);
/** Every mesh below the one group, measured in the model: bricks with their studs along, and the stud pitch read off the mesh. */
const parts = () => ev(() => {
  const m = window.modelcraft.model, V = window.__V, out = [];
  const walk = (d, W) => {
    for (const i of d.insts.values()) {
      const c = m.def(i.def), M = V.mmul(W, i.m);
      if (!c.mesh) { walk(c, M); continue; }
      const b = m.bbox(c, M), me = c.mesh, pts = [];
      for (let v = 0; v < me.vertexCount; v++) { const p = V.apply(M, me.pos(v, [0, 0, 0])); if (p[2] > b.max[2] - 1e-7) pts.push(p[0]); }
      pts.sort((a, b) => a - b);
      const rings = [];
      for (const x of pts) { const r = rings.at(-1); if (r && x - r[1] < 0.0015) r[1] = x; else rings.push([x, x]); }
      const mids = rings.map((r) => (r[0] + r[1]) * 500);
      out.push({ ny: c.shape?.sizes?.ny ?? null, size: b.max.map((v, k) => Math.round((v - b.min[k]) * 1e5) / 100), pitch: c.shape?.sizes?.ny ? Math.round((mids[1] - mids[0]) * 1000) / 1000 : null, studs: rings.length });
    }
  };
  for (const i of m.root.insts.values()) walk(m.def(i.def), i.m);
  return out;
});
for (const deep of [false, true]) {
  const what = deep ? 'a group in a group' : 'a group of two bricks and a box';
  const g = await build(deep);
  await fit();
  const before = await parts();
  await ev((g) => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: g }]); mc.tools.set('scale'); }, g);
  await wait();
  const corner = await ev(() => { const mc = window.modelcraft, q = mc.tools.tool.grips.find((q) => q.mask.every(Boolean)) ; const s = mc.cam.project(q.p, mc.cam.viewProj()), r = mc.ui.over.getBoundingClientRect(); return { x: r.left + s[0], y: r.top + s[1] }; });
  await ev(() => { window.modelcraft.ui.msg.textContent = ''; });   // the app clears a typed value's message that repeats the one showing
  n0 = await ev(() => window.modelcraft.model.undoStack.length);
  await page.mouse.move(corner.x, corner.y); await wait();
  await page.mouse.click(corner.x, corner.y); await wait();
  await page.keyboard.type('1.5'); await page.keyboard.press('Enter'); await wait(); await fit();
  said = await msg();
  const after = await parts();
  console.log('  ' + what, JSON.stringify({ before, after, said }));
  const br = after.filter((q) => q.ny), box = after.find((q) => !q.ny);
  ok(br.length === 2 && br.every((q) => q.ny === 6 && Math.abs(q.size[0] - 48) < 0.01 && q.studs === 6), `${what}, Scale 1.5: both bricks are 6 whole studs, 48 mm`, JSON.stringify(br));
  ok(br.every((q) => Math.abs(q.pitch - 8) < 0.01) && before.filter((q) => q.ny).every((q) => Math.abs(q.pitch - 8) < 0.01), `${what}: the stud pitch is still 8 mm`, JSON.stringify(br.map((q) => q.pitch)));
  ok(box.size.every((v) => Math.abs(v - 30) < 0.01), `${what}: the box is 1.5 times`, JSON.stringify(box.size));
  ok(said === 'Bricks made again in whole studs and plates: 2.', `${what}: the status line counts them`, said);
  ok((await ev(() => window.modelcraft.model.undoStack.length)) === n0 + 1, `${what}: one undo step`);
  await shot('mw1438-' + (deep ? '2-nested' : '1-group'));
  await undo();
  const back = await parts();
  ok(JSON.stringify(back) === JSON.stringify(before), `${what}: one Undo restores`, JSON.stringify(back));
}

// ---- 0.16 MW.1438: the assistant's tools through the page's own dispatcher ----
await ev(async () => { const H = await window.__load('host\\.js'); H.getHost({ app: 'modelcraft' }).control.configure({ enabled: true, groups: ['read', 'edit'] }); const m = window.modelcraft.model; window.modelcraft.tools.set('select'); window.modelcraft.host.setSel([]); m.change('clear', () => m.root.insts.clear()); });
const call = (name, args) => ev(async ([n, a]) => {
  const H = await window.__load('host\\.js');
  const r = await H.getHost({ app: 'modelcraft' }).control.call(n, a, { client: { name: 'shapes-stud test' } });
  return { ok: !r.isError, sc: r.structuredContent, text: (r.content || []).find((c) => c.type === 'text')?.text || '' };
}, [name, args]);
let a = await call('shapes_list', {});
ok(a.ok && a.sc.shapes.length > 60 && a.sc.shapes.some((q) => q.shape === 'studBrick'), 'shapes_list answers with the shelf', a.text.slice(0, 200));
a = await call('shape_add', { shape: 'studBrick', fields: { across: 2, along: 4 }, at: [0, 0] });
ok(a.ok && a.sc.made.along === 4 && a.sc.id, 'shape_add places a 2 x 4 brick', a.text.slice(0, 300));
const bid = a.sc?.id;
a = await call('shape_resize', { id: bid, size: { x: '61mm' } });
ok(a.ok && a.sc.made.along === 8 && a.sc.size[0] === '64 mm' && /2 × 8 studs/.test(a.sc.line), 'shape_resize to 61 mm: 8 studs, 64 mm', a.text.slice(0, 300));
a = await call('model_describe', {});
ok(a.ok && a.sc.instances.some((q) => q.shelf?.fields?.along === 8), 'model_describe says which shelf shape it is', a.text.slice(0, 300));
a = await call('shape_add', { shape: 'studBrick', fields: { wide: 2 } });
ok(!a.ok && /"wide" is not a field/.test(a.text), 'an unknown field is refused by name', a.text.slice(0, 200));
await fit(); await shot('mw1438-3-assistant');
// ---- 0.16 MW.1691: one fit for every studded brick, and the fit new bricks start with ----
await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([]); localStorage.removeItem('cc-mc-stud-fit'); mc.model.change('clear', () => mc.model.root.insts.clear()); mc.host.changed(); });
const shelf = async () => {
  await ev(() => { window.modelcraft.tools.set('select'); window.modelcraft.tools.set('shapes'); });
  await page.waitForSelector('[data-sh-panel]');
  await page.click('[data-sh-group="building"]');
  await page.click('[data-sh-shape="studBrick"]');
  await wait();
};
const fitBox = () => ev(() => ({ value: document.querySelector('#mc-sh-fit')?.value, disabled: document.querySelector('[data-sh-fit-all]')?.disabled, tip: document.querySelector('[data-sh-fit-all]')?.title, line: document.querySelector('[data-sh-fit-line]')?.textContent }));
await shelf();
let q = await fitBox();
ok(q.disabled === true && q.tip === 'There is no other studded brick in the design', 'no brick: the button is off, with a tip', JSON.stringify(q));
await page.click('[data-sh-insert]'); await wait();
q = await fitBox();
ok(q.disabled === true, 'only the brick in hand: still off', JSON.stringify(q));
await page.click('[data-sh-insert]'); await wait(); await page.waitForTimeout(400);
q = await fitBox();
ok(q.disabled === false, 'a second brick: on', JSON.stringify(q));
// six bricks of three kinds: two in a group, one a copy of another, one painted
await ev(async () => {
  const S = window.__R, P = await window.__load('shapes-shelf-place\\.js'), mc = window.modelcraft, m = mc.model, V = window.__V;
  mc.tools.set('select'); mc.host.setSel([]);
  m.change('make', (mm) => {
    mm.root.insts.clear();
    const mk = (o, x) => { const sizes = S.clampSizes('studBrick', { ...S.defaultSizes('studBrick'), ...o }), d = mm.newMeshDef(P.shapeMesh(S.makeShape('studBrick', sizes)), 'brick'); d.shape = P.recipeOf('studBrick', sizes, d.mesh); return mm.place(mm.root, d.id, V.translation([x, 0, 0])); };
    const ids = [mk({}, 0), mk({ kind: 1 }, 0.045), mk({ kind: 2 }, 0.09), mk({ nx: 2, ny: 2 }, 0.135), mk({ kind: 1, nx: 4 }, 0.165)];
    mm.place(mm.root, mm.root.insts.get(ids[0]).def, V.translation([0.215, 0, 0]));
    const d = mm.def(mm.root.insts.get(ids[1]).def);
    for (let f = 0; f < d.mesh.nf; f++) d.mesh.setFaceMat(f, d.mesh.paintIndex('#ff0000'));
    mm.makeGroup(mm.root, [{ t: 'i', id: ids[3] }, { t: 'i', id: ids[4] }], 'group');
  });
  mc.host.changed();
});
await wait();
const bricks = () => ev(async () => {
  const m = window.modelcraft.model, S = window.__R, out = [];
  const walk = (d) => {
    for (const i of d.insts.values()) {
      const c = m.def(i.def);
      if (!c.mesh) { walk(c); continue; }
      const p = S.studBrickPlan(c.shape.sizes);
      let r = null;
      if (p.tubes.length) { r = 0; const [x, y] = p.tubes[0]; for (let v = 0; v < c.mesh.nv; v++) { const u = c.mesh.pos(v), k = Math.hypot(u[0] - x, u[1] - y); if (k <= p.tubeR + 1e-9 && Math.abs(u[2]) < 1e-9) r = Math.max(r, k); } }
      out.push({ fit: Math.round(c.shape.sizes.fit * 1e7) / 1e4, at: i.m.join(), paint: c.mesh.facePaint(0) || '', hole: r === null ? null : r * 2000 });
    }
  };
  walk(m.root);
  return out;
});
const was = await bricks();
ok(was.length === 6 && was.every((x) => x.fit === 0.1), 'six bricks, fit 0.1', JSON.stringify(was.map((x) => x.fit)));
await shelf(); await fit();
q = await fitBox();
ok(q.disabled === false && q.value === '0.1', 'the button is on, the box says 0.1', JSON.stringify(q));
n0 = await ev(() => window.modelcraft.model.undoStack.length);
await page.fill('#mc-sh-fit', '0.18');   // still in the box: the click takes it
await page.click('[data-sh-fit-all]'); await wait();
let six = await bricks(); q = await fitBox();
ok(six.length === 6 && six.every((x) => x.fit === 0.18), 'Use for all bricks: all six have 0.18', JSON.stringify(six.map((x) => x.fit)));
ok(q.line === 'Fit 0.18 mm given to 6 bricks.' && (await msg()) === q.line, 'the line says 6', JSON.stringify([q.line, await msg()]));
ok(six.every((x, k) => x.at === was[k].at && x.paint === was[k].paint) && six.some((x) => x.paint === '#ff0000'), 'places and paint unchanged');
ok(six.filter((x) => x.hole !== null).length >= 4 && six.every((x, k) => x.hole === null || Math.abs(was[k].hole - x.hole - 0.08) < 1e-6), 'the tube under each is 0.08 mm narrower, measured on the mesh', JSON.stringify(six.map((x, k) => x.hole === null ? null : was[k].hole - x.hole)));
ok((await ev(() => window.modelcraft.model.undoStack.length)) === n0 + 1, 'one undo step for all');
await shot('mw1691-1-all');
await undo();
ok((await bricks()).every((x) => x.fit === 0.1), 'one Undo: all back to 0.1');
await page.waitForTimeout(400);
ok((await fitBox()).line === '', 'and the line goes');
await ev(() => { window.modelcraft.model.redo(); window.modelcraft.host.changed(); }); await wait();
ok((await bricks()).every((x) => x.fit === 0.18), 'Redo: 0.18');
// a brick edited by hand: one inner point moved
await ev(() => {
  const m = window.modelcraft.model, i = [...m.root.insts.values()].find((i) => m.def(i.def).mesh && m.def(i.def).shape.sizes.kind === 2), me = m.def(i.def).mesh, b = me.bounds();
  m.change('move a point', () => { for (let v = 0; v < me.nv; v++) { const p = [...me.pos(v)]; if (p[0] > b.min[0] + 1e-4 && p[0] < b.max[0] - 1e-4 && p[1] > b.min[1] + 1e-4 && p[1] < b.max[1] - 1e-4) { me.setPos(v, p[0] + 0.0002, p[1], p[2]); break; } } });
  window.modelcraft.host.changed();
});
await shelf();
await page.fill('#mc-sh-fit', '0.25'); await page.press('#mc-sh-fit', 'Tab'); await wait();
await page.click('[data-sh-fit-all]'); await wait();
six = await bricks(); q = await fitBox();
ok(six.filter((x) => x.fit === 0.25).length === 5 && six.filter((x) => x.fit === 0.18).length === 1, 'the edited brick is left as it was', JSON.stringify(six.map((x) => x.fit)));
ok(q.line === 'Fit 0.25 mm given to 5 bricks. 1 brick was edited by hand since it was made and was left as it is.', 'and counted in the second line', q.line);
await shot('mw1691-2-edited');
// the fit of new bricks, also after a reload
const lastFit = () => ev(() => { const m = window.modelcraft.model, i = [...m.root.insts.values()].at(-1); return Math.round(m.def(i.def).shape.sizes.fit * 1e7) / 1e4; });
await page.click('[data-sh-insert]'); await wait();
ok((await lastFit()) === 0.25, 'a new brick starts at the fit given to all', String(await lastFit()));
await page.fill('#mc-sh-fit', '0.18'); await page.press('#mc-sh-fit', 'Tab'); await wait();
ok((await lastFit()) === 0.18, 'a typed fit changes the brick just placed');
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
await ev(() => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
await page.selectOption('[data-units]', 'mm');
await shelf();
ok((await fitBox()).value === '0.18', 'after a reload a new studded brick starts at 0.18', JSON.stringify(await fitBox()));
await page.click('[data-sh-insert]'); await wait();
ok((await lastFit()) === 0.18, 'and is made with it');
await page.click('[data-sh-fit-standard]'); await wait();
ok((await fitBox()).value === '0.1' && (await lastFit()) === 0.1, 'Standard fit: 0.1 again', JSON.stringify(await fitBox()));
ok((await ev(() => localStorage.getItem('cc-mc-stud-fit'))) === null, 'and the kept value is forgotten');
await page.click('[data-sh-insert]'); await wait();
ok((await lastFit()) === 0.1, 'the next new brick: 0.1');
// 2x: the stored fit is the typed one
await page.selectOption('#mc-sh-bscale', '1'); await wait();
await page.fill('#mc-sh-fit', '0.15'); await page.press('#mc-sh-fit', 'Tab'); await wait();
ok((await lastFit()) === 0.15, 'a 2x brick stores the typed 0.15');
await shot('mw1691-3-new');
// Recently used keeps the sizes its tiles were made with
const recent = await ev(() => JSON.parse(localStorage.getItem('cc-mc-recent-shapes') || '[]').filter((e) => e.id === 'studBrick').map((e) => Math.round(e.sizes.fit * 1e7) / 1e4));
ok(recent.length >= 1 && recent[0] === 0.15, 'Recently used holds the sizes made', JSON.stringify(recent));
console.log('  shots in ' + path.relative(process.cwd(), OUT));
await finish('shapes-stud-mw1265-mw1438');
