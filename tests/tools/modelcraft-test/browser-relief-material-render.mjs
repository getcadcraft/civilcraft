#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 150
/**
 * browser-relief-material-render.mjs — Relief From the material (MW.1787) with a material that has a displacement (a stand-in
 * entry shaped as the node editor's: bake() gives the height): the relief takes its height, and the render does not push the
 * surface out a second time while the modifier is on.
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.host, null, { timeout: 90000 });
  const r = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const at = (tail) => import(Object.entries(map).find(([k]) => k.endsWith('/modelcraft/dev/' + tail) || k.split('?')[0].endsWith('/modelcraft/dev/' + tail))?.[1] || '/assets/apps/modelcraft/dev/' + tail);
    const [MM, MT, RC, MD] = await Promise.all([at('mesh.js'), at('render/materials.js'), at('render-mc.js'), at('mesh/modifiers.js')]);
    const n = 512, height = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height[j * n + i] = i < n / 2 ? 0.2 : 0.8;   // a step along u
    MT.setDocumentMaterials([{ id: 'mw1787step', cat: 'mine', node: true, name: 'Step', color: '#888888', rough: 0.5, metal: 0, glass: 0, tex: null, bump: 0, size: [0.05, 0.05], mapping: 1, stretch: [1, 1, 1],
      bake: () => ({ height, displacementScale: 0.004, mapping: 1, size: [0.05, 0.05], stretch: [1, 1, 1] }), layers: () => null }]);
    const mc = window.modelcraft, x = 0.1, y = 0.1, z = 0.02;
    const mesh = MM.Mesh.fromLists([[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]], [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
    const id = mc.model.change('make', (mm) => {
      for (const k of [...mm.root.insts.keys()]) mm.root.insts.delete(k);
      const d = mm.newMeshDef(mesh, 'Block');
      mm.root.insts.get(mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])).color = 'mat:mw1787step';
      return d.id;
    });
    const top = () => {
      const s = RC.mcScene(mc.model, mc.cam, {}, {});
      let hi = 0;
      for (const it of s.items) if (!it.lines) { const p = it.geometry.attributes.position; for (let v = 0; v < p.count; v++) hi = Math.max(hi, p.getZ(v)); }
      s.dispose?.();
      return (hi - z) * 1000;
    };
    const off = top();
    const sub = MD.newMod('subsurf'); Object.assign(sub.params, { flat: true, limit: false, levels: 4, renderLevels: 4 });
    const rel = MD.newMod('relief'); Object.assign(rel.params, { pattern: 'material', depth: 0.001, material: 'mat:mw1787step' });
    mc.model.change('relief', (mm) => { mm.def(id).mods = [sub, rel]; });
    const d = mc.model.def(id), b = d.shown.bounds(), shape = (b.max[2] - z) * 1000, on = top();
    mc.model.change('off', (mm) => { const m = structuredClone(mm.def(id).mods); m[1].on = false; mm.def(id).mods = m; });
    return { off, shape, on, again: top() };
  });
  const f = (v) => v.toFixed(3);
  ok(r.off > 1.5, 'without the Relief the render displaces the material\'s step (on the bare box, at its corners)', f(r.off) + ' mm');
  ok(r.shape > 0.9 && r.shape <= 1.0001, 'the Relief takes the height of a node material\'s displacement', f(r.shape) + ' mm');
  ok(Math.abs(r.on - r.shape) < 1e-3, 'with the Relief on the render raises it once, not twice', f(r.on) + ' mm');
  ok(r.again > 2, 'turned off, the render displaces as before', f(r.again) + ' mm');
} catch (e) {
  ok(false, 'the run stopped', e.stack || e.message);
} finally {
  await browser.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
