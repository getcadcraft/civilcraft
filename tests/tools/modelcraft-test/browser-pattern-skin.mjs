#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pattern-skin.mjs: the Pattern modifier (MW.300) in a real page, headless Chromium at /lab/modelcraft: an icosphere as a wireframe
 * (joined, closed, follows a moved vertex), a cube with only the outline edges, a perforated cylinder, a honeycomb on the dual of an icosphere,
 * balls with struts, a very dense mesh that asks first and Cancel, Apply and the closed check.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-pattern-skin.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import { ok, start } from './mw-1209-lib.mjs';

const { page, ev, shot, finish } = await start();
await ev(() => { window.modelcraft.model.units = 'mm'; });
const make = (spec) => ev(async (s) => {
  const MM = await window.__load('mesh\\.js'), PR = await window.__load('mesh/primitives\\.js'), mc = window.modelcraft;
  const mesh = PR.makePrimitive(s.prim, s.o);
  const out = mc.model.change('make', (mm) => {
    for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id);
    const d = mm.newMeshDef(mesh, s.name);
    return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) };
  });
  mc.host.changed(); mc.host.setSel([{ t: 'i', id: out.inst }]);
  window.__cur = out;
  return out;
}, spec);
const sel = (o) => ev((i) => window.modelcraft.host.setSel([{ t: 'i', id: i }]), o.inst);
const state = (o) => ev((id) => {
  const d = window.modelcraft.model.def(id), s = d.shown || d.mesh, I = s.info();
  return { faces: s.faceCount, closed: I.closed, boundary: I.boundary, volume: I.volume, mods: d.mods.map((m) => ({ type: m.type, on: m.on })), panel: [...document.querySelectorAll('[data-pattern-state],[data-pattern-big],[data-pattern-estimate],[data-pattern-pieces],[data-pattern-slivers]')].map((e) => e.textContent) };
}, o.def);
const settle = async (o, ms = 600) => { let last = -1; for (let i = 0; i < 40; i++) { await page.waitForTimeout(ms); const s = await state(o); if (s.faces === last) return s; last = s.faces; } return state(o); };
const add = async (type) => { await page.selectOption('[data-mod-add]', type); await page.waitForTimeout(500); };
const field = async (i, k, v) => { await page.fill(`#mc-mod-${i}-${k}`, String(v)); await page.press(`#mc-mod-${i}-${k}`, 'Enter'); await page.waitForTimeout(500); };
const pick = async (i, k, v) => { await page.selectOption(`#mc-mod-${i}-${k}`, v); await page.waitForTimeout(500); };
const tick = async (i, k, on) => { await page.setChecked(`#mc-mod-${i}-${k}`, on); await page.waitForTimeout(500); };
const look = async (name) => { await ev(() => { const mc = window.modelcraft; mc.host.setSel([]); const d = mc.model.def([...mc.model.root.insts.values()][0].def), b = (d.shown || d.mesh).bounds(); mc.cam.standard('iso', b); mc.view.builtFor = null; mc.view.invalidate(); }); await page.waitForTimeout(1200); await shot(name); };

const opts = await page.$$eval('[data-mod-add] option', (x) => x.map((y) => y.value)).catch(() => []);
// 1 icosphere wireframe, 2 mm on a 100 mm ball
let o = await make({ prim: 'icosphere', o: { r: 0.05, subdiv: 1 }, name: 'Ball' });
await page.waitForSelector('[data-mod-add]');
const opts2 = await page.$$eval('[data-mod-add] option', (x) => x.map((y) => y.value));
ok(opts2.includes('pattern'), '1. Add a modifier lists Pattern');
await add('pattern');
await field(0, 'thickness', '2mm');
let s = await settle(o);
console.log('  1: ' + JSON.stringify(s));
ok(s.closed && s.faces > 1000, '1. wireframe is one closed mesh', JSON.stringify({ closed: s.closed, faces: s.faces, boundary: s.boundary }));
ok(s.panel.some((x) => /Closed/.test(x)) && !s.panel.some((x) => /overlapping/.test(x)), '1. the panel says Closed and the struts are joined', JSON.stringify(s.panel));
await look('300-1-wireframe');
// the struts follow a moved vertex
const before = s.volume;
await ev((id) => { const mc = window.modelcraft; mc.model.meshEdit(id, 'move', (me) => { me.setPos(0, me.P[0] + 0.02, me.P[1], me.P[2] + 0.02); }); mc.host.changed(); }, o.def);
s = await settle(o);
ok(Math.abs(s.volume - before) > 1e-12 && s.closed, '1. a moved vertex of the sphere changes the struts (still closed)', `${before} -> ${s.volume}`);
// 2 cube, only the outline edges, pieces (join off): 12 struts + 8 joints
o = await make({ prim: 'cube', o: { size: 0.1 }, name: 'Cube' });
await add('pattern'); await field(0, 'thickness', '3mm'); await tick(0, 'join', false); await tick(0, 'outline', true);
s = await settle(o);
console.log('  2: ' + JSON.stringify(s.panel) + ' faces ' + s.faces);
ok(s.faces === 12 * 28 + 8 * 48, '2. the cube gives 12 struts and 8 joints (720 triangles)', String(s.faces));
await look('300-2-cube');
// 3 perforated cylinder
o = await make({ prim: 'cylinder', o: { r: 0.02, h: 0.04, segs: 24 }, name: 'Shade' });
await add('pattern'); await pick(0, 'kind', 'perforated'); await field(0, 'thickness', '1.5mm'); await field(0, 'wall', '2mm'); await field(0, 'hole', '3mm');
s = await settle(o);
console.log('  3: ' + JSON.stringify(s));
ok(s.closed && s.faces > 24 * 20, '3. perforated cylinder is closed with holes', JSON.stringify({ closed: s.closed, faces: s.faces }));
await look('300-3-perforated');
// 4 honeycomb on the dual of an icosphere
o = await make({ prim: 'icosphere', o: { r: 0.05, subdiv: 2 }, name: 'Honey' });
await add('pattern'); await pick(0, 'kind', 'honeycomb'); await tick(0, 'dual', true); await field(0, 'thickness', '2mm'); await field(0, 'wall', '2mm');
s = await settle(o);
console.log('  4: ' + JSON.stringify(s));
ok(s.closed && s.panel.some((x) => /Closed/.test(x)), '4. honeycomb on the dual is closed', JSON.stringify(s.panel));
await look('300-4-honeycomb');
// 5 balls with struts, then a dense mesh asks first, Cancel, then Apply
o = await make({ prim: 'icosphere', o: { r: 0.05, subdiv: 1 }, name: 'Balls' });
await add('pattern'); await pick(0, 'kind', 'balls'); await field(0, 'ball', '6mm'); await tick(0, 'struts', true); await field(0, 'thickness', '2mm');
s = await settle(o);
console.log('  5: ' + JSON.stringify(s));
ok(s.closed && s.faces > 1000, '5. balls with struts: closed', JSON.stringify({ closed: s.closed, faces: s.faces }));
await look('300-5-balls');
await sel(o); await page.click('[data-mod-apply="0"]'); await page.waitForTimeout(800);
const ap = await ev((id) => { const d = window.modelcraft.model.def(id), I = d.mesh.info(); return { mods: d.mods.length, closed: I.closed, faces: I.faces }; }, o.def);
ok(ap.mods === 0 && ap.closed && ap.faces > 1000, '5. Apply makes it permanent and the mesh is closed', JSON.stringify(ap));
o = await make({ prim: 'icosphere', o: { r: 0.05, subdiv: 6 }, name: 'Dense' });
await add('pattern'); await field(0, 'thickness', '0.1mm');
await page.waitForTimeout(1500);
const big = await page.$('[data-pattern-big]');
const faces0 = (await state(o)).faces;
ok(!!big && !!(await page.$('[data-pattern-run]')), '5. a very dense mesh shows the estimate and asks first');
await shot('300-5-dense');
ok(faces0 < 100000, '5. nothing ran meanwhile (mesh unchanged)', String(faces0));
await page.click('[data-pattern-cancel]'); await page.waitForTimeout(800);
const c = await state(o);
ok(c.mods[0].on === false, '5. Cancel switches it off', JSON.stringify(c.mods));
await finish('browser-pattern-skin');
