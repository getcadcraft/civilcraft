#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-shapes-house-roof-mw1717.mjs: MW.1717, the House roof of the Shapes shelf at /lab/modelcraft: on a 60 x 40 mm box of
 * walls, gable with overhang 3 and pitch 35; all six forms; the seat (measured with Measure); the roof moved onto the walls;
 * pitch 80 refused; the handle at the ridge; shape_add by an assistant; the old Roof piece unchanged.
 *   node tools/modelcraft-test/browser-shapes-house-roof-mw1717.mjs      as root
 */
import { ok, start, problems } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start({ viewport: { width: 1440, height: 900 } });
await ev(() => { localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour.auto', 'off'); });
const bad404 = [];
page.on('response', (r) => { if (r.status() === 404) bad404.push(r.url()); });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
await ev(async () => {
  window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  window.__load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f);
  window.__M = await window.__load('model\\.js'); window.__V = await window.__load('vec\\.js');
  window.__H = await window.__load('shapes-shelf-handles\\.js'); window.__R = await window.__load('shapes-shelf\\.js'); window.__A = await window.__load('shapes-shelf-agent\\.js');
});
await page.selectOption('[data-units]', 'mm');
const wait = async () => { await frame(); await page.waitForTimeout(200); await frame(); };
const msg = () => ev(() => window.modelcraft.ui.msg?.textContent ?? document.querySelector('[data-msg]')?.textContent);
/** The newest placement: box in mm, closed, faces, the recipe's sizes. */
const roof = () => ev(() => {
  const m = window.modelcraft.model, all = [...m.context([]).def.insts.values()], i = all[all.length - 1], d = m.def(i.def);
  if (!d.mesh) return null;
  const b = m.bbox(d, i.m), I = d.mesh.info();
  return { n: all.length, min: b.min.map((v) => v * 1000), max: b.max.map((v) => v * 1000), size: b.max.map((v, k) => (v - b.min[k]) * 1000), closed: I.closed, volume: I.volume, faces: d.mesh.faceCount, sizes: d.shape?.sizes || null };
});
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const field = async (k, v) => {
  if (['form', 'seat'].includes(k)) await page.selectOption('#mc-sh-' + k, v);
  else { await page.fill('#mc-sh-' + k, v); await page.press('#mc-sh-' + k, 'Tab'); }
  await wait();
};
const panel = () => ev(() => ({
  labels: [...document.querySelectorAll('[data-sh-sizes] label > span')].map((e) => e.textContent), note: document.querySelector('[data-sh-roof]')?.textContent || '',
  bad: document.querySelector('[data-sh-roof-bad]')?.textContent || '', pitch: document.querySelector('#mc-sh-roofpitch')?.value, depth: document.querySelector('#mc-sh-seatdepth')?.value,
}));
const fit = async () => { await ev(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox()); mc.view.invalidate(); }); await wait(); };

// a 60 x 40 x 25 mm box of walls
await ev(() => window.modelcraft.model.change('box', (m) => {
  const M = window.__M, f0 = new Set(m.root.faces.keys()), e0 = new Set(m.root.edges.keys());
  M.addPolygon(m.root, [[-0.03, -0.02, 0], [0.03, -0.02, 0], [0.03, 0.02, 0], [-0.03, 0.02, 0]], [0, 0, 1]);
  M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !f0.has(k)), 0.025);
  const fs = [...m.root.faces.keys()].filter((k) => !f0.has(k));
  m.makeGroup(m.root, fs.map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].filter((k) => !e0.has(k)).map((id) => ({ t: 'e', id }))), 'group');
}));
await ev(() => window.modelcraft.tools.set('shapes'));
await page.waitForSelector('[data-sh-panel]');
await page.click('[data-sh-group="building"]');
ok((await page.textContent('[data-sh-shape="houseRoof"]')).trim() === 'House roof', 'Shapes > Building pieces has a House roof tile');
await page.click('[data-sh-shape="houseRoof"]');
let p = await panel();
console.log('  panel', JSON.stringify(p.labels));
ok(['Roof form', 'Wall length', 'Wall width', 'Overhang', 'Roof pitch', 'Edge thickness', 'Seat for walls'].every((l) => p.labels.includes(l)) && !p.labels.includes('Upper pitch') && !p.labels.includes('Seat depth') && !p.labels.includes('Hipped part'), 'the sizes of a gable, the others hidden', JSON.stringify(p.labels));
for (const [k, v] of [['walllength', '60'], ['wallwidth', '40'], ['overhang', '3'], ['eaves', '1'], ['roofpitch', '35']]) await field(k, v);
await page.click('[data-sh-insert]');
await wait(); await fit();
let r = await roof();
const H = Math.tan((35 * Math.PI) / 180) * 23;
p = await panel();
console.log('  placed', JSON.stringify(r.size), r.closed, '|', p.note);
ok(r.n === 2 && r.closed && r.volume > 0, 'gable placed: a closed solid');
ok(near(r.size[0], 66) && near(r.size[1], 46), 'size over the eaves 66 x 46', JSON.stringify(r.size));
ok(near(r.size[2], H + 1, 0.001), `ridge height tan 35 x 23 + 1 = ${(H + 1).toFixed(3)}`, String(r.size[2]));
ok(/Over the eaves: 66 mm × 46 mm\./.test(p.note) && /Ridge height: 17\.1/.test(p.note), 'the note lines say the size over the eaves and the ridge height', p.note);
await shot('mw1717-1-gable');
const solidRow = await ev(() => document.querySelector('#mc-info, .mc-info, [data-info]')?.textContent || '');
console.log('  entity info:', solidRow.replace(/\s+/g, ' ').slice(0, 200));

const names = ['gable', 'hip', 'half-hip', 'gambrel', 'mansard', 'shed'];
await field('roofpitch', '35');
for (let f = 1; f < 6; f++) {
  await field('form', String(f));
  r = await roof(); p = await panel();
  const slopes = r.faces - 5;
  ok(r.n === 2 && r.closed && r.volume > 0 && near(r.size[0], 66) && near(r.size[1], 46) && slopes === [2, 4, 4, 4, 8, 1][f], `${names[f]}: closed, 66 x 46, ${slopes} slopes`, JSON.stringify([r.closed, r.size, slopes]));
  if (f === 3 || f === 4) ok(p.labels.includes('Upper pitch') && p.labels.includes('Break at'), `${names[f]} shows upper pitch and break`);
  if (f === 2) ok(p.labels.includes('Hipped part'), 'half-hip shows the hipped part');
  await fit(); await shot(`mw1717-2-${f}-${names[f]}`);
}
// an upper pitch steeper than the lower is refused
await field('form', '3');
await field('upperpitch', '50');
let said = await msg(); r = await roof();
ok(/upper pitch cannot be steeper/i.test(said) && r.sizes.upperpitch === 20, 'upper pitch 50 over 35 is refused in words', said);
await field('form', '0');
// pitch 80
await field('roofpitch', '80');
said = await msg(); r = await roof(); p = await panel();
ok(/Roof pitch goes from 5° to 75°\./.test(said) && near(r.sizes.roofpitch, 35) && p.pitch === '35°', 'pitch 80 is refused in words and the pitch stays 35°', said);
// the seat
await field('seat', '1');
await field('seatdepth', '2');
await field('seatclear', '0.2');
r = await roof(); p = await panel();
console.log('  seat', p.note);
ok(r.closed && r.sizes.seat === 1 && near(r.sizes.seatdepth * 1000, 2) && /60\.2 mm × 40\.2 mm, 2 mm deep/.test(p.note), 'seat on: 60.2 x 40.2 x 2', p.note);
// a seat too deep is refused
await field('seatdepth', '12');
said = await msg(); r = await roof();
ok(/too deep/.test(said) && near(r.sizes.seatdepth * 1000, 2), 'a seat through the slope is refused', said);
// Measure the recess from below
await ev(() => { const mc = window.modelcraft, m = mc.model; const i = [...m.context([]).def.insts.values()].pop(); m.change('lift', () => { i.m = window.__V.mmul(window.__V.translation([0.2, 0, 0.2]), i.m); }); mc.host.changed(); });
await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([]); });
await ev(() => { const mc = window.modelcraft, i = [...mc.model.context([]).def.insts.values()].pop(); mc.cam.standard('bottom', mc.model.bbox(mc.model.def(i.def), i.m)); mc.view.invalidate(); });
await wait();
const screen = (pt) => ev((q) => { const mc = window.modelcraft, s = mc.cam.project(q, mc.cam.viewProj()), b = mc.ui.over.getBoundingClientRect(); return s ? { x: b.left + s[0], y: b.top + s[1] } : null; }, pt);
const measure = async (a, b) => {
  await ev(() => window.modelcraft.tools.set('tape')); await wait();
  const A = await screen(a), B = await screen(b);
  await page.mouse.move(A.x, A.y); await wait(); await page.mouse.click(A.x, A.y); await wait();
  await page.mouse.move(B.x, B.y); await wait();
  const t = await ev(() => [window.modelcraft.ui.msg?.textContent, document.querySelector('[data-vcb] input, #mc-vcb, [data-measure]')?.value, window.modelcraft.ui.tip?.textContent, document.querySelector('.mc-tip, [data-tip]')?.textContent].filter(Boolean).join(' | '));
  await shot('mw1717-3-measure');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await wait();
  return t;
};
const z = 0.2;
const m1 = await measure([0.2 - 0.0301, -0.0201, z], [0.2 + 0.0301, -0.0201, z]);
const m2 = await measure([0.2 - 0.0301, -0.0201, z], [0.2 - 0.0301, -0.0201, z + 0.002]);
console.log('  measure', m1, '||', m2);
const m3 = await measure([0.2 - 0.0301, -0.0201, z], [0.2 - 0.0301, 0.0201, z]);
ok(/60\.2 mm/.test(m1) && /40\.2 mm/.test(m3) && /\| 2 mm/.test(m2), 'Measure: the recess is 60.2 x 40.2 x 2', [m1, m3, m2].join(' || '));
// move the roof onto the walls: the seat drops over them
await ev(() => { const mc = window.modelcraft, m = mc.model; const i = [...m.context([]).def.insts.values()].pop(); const b = m.bbox(m.def(i.def), i.m); m.change('onto walls', () => { i.m = window.__V.mmul(window.__V.translation([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, 0.023 - b.min[2]]), i.m); }); mc.host.changed(); });
await ev(() => { const mc = window.modelcraft; mc.cam.standard('iso', mc.model.bbox()); mc.view.invalidate(); });
await fit();
r = await roof();
ok(near(r.min[2], 23) && near(r.min[0], -33) && near(r.max[1], 23), 'the roof sits on the walls, its seat 2 mm down over them', JSON.stringify([r.min, r.max]));
await shot('mw1717-4-on-walls');
// the handle at the ridge
await ev(() => { const mc = window.modelcraft; mc.tools.set('shapes'); });
await page.waitForSelector('[data-sh-panel]');
await ev(() => { const mc = window.modelcraft; const id = [...mc.model.context([]).def.insts.keys()].pop(); mc.host.setSel([{ t: 'i', id }]); mc.view.invalidate(); });
await wait();
const handles = () => ev(() => { const mc = window.modelcraft, h = window.__H.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel); if (!h) return null; const vp = mc.cam.viewProj(), b = mc.ui.over.getBoundingClientRect(); return h.list.map((q) => { const s = mc.cam.project(q.p, vp); return { k: q.k, x: b.left + s[0], y: b.top + s[1], p: q.p, axis: q.axis }; }); });
let hs = await handles();
ok(!!hs && hs.map((q) => q.k).join() === 'walllength,wallwidth,overhang,roofpitch', 'handles: wall length, wall width, overhang, pitch', JSON.stringify(hs?.map((q) => q.k)));
const q = hs.find((x) => x.k === 'roofpitch');
const to = await screen(q.p.map((v, i) => v + q.axis[i] * 0.008));
const n0 = await ev(() => window.modelcraft.model.undoStack.length);
await page.mouse.move(q.x, q.y); await frame(); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 8 }); await wait();
const during = await msg(); await shot('mw1717-5-ridge-drag'); await page.mouse.up(); await wait();
r = await roof(); p = await panel();
ok(r.sizes.roofpitch > 40 && Number.isInteger(r.sizes.roofpitch) && r.closed, 'dragging the ridge handle up raises the pitch in whole degrees', JSON.stringify([r.sizes.roofpitch, during]));
ok(p.pitch === r.sizes.roofpitch + '°', 'the pitch box follows', `${p.pitch} ${r.sizes.roofpitch}`);
ok(/Roof pitch: \d+°/.test(during), 'the label reads the pitch', during);
ok((await ev(() => window.modelcraft.model.undoStack.length)) === n0 + 1, 'one undo step for the drag');
// the assistant
const a = await ev(() => { const m = window.modelcraft.model; const out = m.change('Assistant: shape', (mm) => window.__A.addShape(mm, { shape: 'houseRoof', fields: { form: 'gambrel', wallLength: '60mm', wallWidth: '40mm', overhang: '3mm', pitch: 55 }, at: [120, 0] }, 'mm')); window.modelcraft.host.changed(); const l = window.__A.shapeList('mm').find((s) => s.shape === 'houseRoof'); return { out, pitch: l.fields.find((f) => f.field === 'pitch') }; });
r = await roof();
ok(a.out.made.form === 'gambrel' && r.closed && near(r.size[0], 66), 'shape_add with form gambrel builds it', JSON.stringify(a.out.size));
ok(a.pitch.type === 'angle' && a.pitch.unit === 'degrees', 'shapes_list shows the pitch as an angle in degrees', JSON.stringify(a.pitch));
// the old Roof piece is as it was
const old = await ev(() => { const S = window.__R; const s = S.makeShape('roof', S.defaultSizes('roof')); return { d: S.defaultSizes('roof'), faces: s.faces.length, pts: s.pts.length }; });
ok(JSON.stringify(old.d) === '{"width":2,"length":3,"height":1}' && old.faces === 5 && old.pts === 6, 'the old Roof piece is unchanged', JSON.stringify(old));
await page.click('[data-sh-group="starters"]');
ok((await page.$$('[data-sh-pick^="starter:"]')).length === 5, 'the five starter models still draw');
await fit(); await shot('mw1717-6-end');
// the app asks for an optional /lab/host.json, which the lab does not have: that 404 alone is not a fault
ok(bad404.every((u) => u.endsWith('/lab/host.json')), 'no other missing files', JSON.stringify(bad404));
for (let i = problems.length - 1; i >= 0; i--) if (/status of 404/.test(problems[i])) problems.splice(i, 1);
await finish('shapes-house-roof-mw1717');
