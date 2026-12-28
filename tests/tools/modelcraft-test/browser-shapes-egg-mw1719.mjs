#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-shapes-egg-mw1719.mjs: MW.1719, the Egg of the Shapes shelf at /lab/modelcraft: the plain egg unchanged, hollow,
 * two halves (slip fit measured with Measure, the top turned over onto the bottom), click bead and thread in a section,
 * flat base, string hole, cracked edge, the refusals, shape_add by an assistant.
 *   node tools/modelcraft-test/browser-shapes-egg-mw1719.mjs      as root
 */
import { ok, start, problems } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start({ viewport: { width: 1440, height: 900 } });
await ev(() => { localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour.auto', 'off'); });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
await ev(async () => {
  window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  window.__load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f);
  window.__M = await window.__load('model\\.js'); window.__V = await window.__load('vec\\.js');
  window.__R = await window.__load('shapes-shelf\\.js'); window.__A = await window.__load('shapes-shelf-agent\\.js');
  /** World triangles of a placement. */
  window.__tris = (i) => { const m = window.modelcraft.model, d = m.def(i.def), g = d.mesh, T = g.triangulate({ hidden: true }), P = []; for (let v = 0; v < g.nv; v++) P.push(g.pos(v)); const M = i.m, w = (p) => [0, 1, 2].map((k) => M[k] * p[0] + M[4 + k] * p[1] + M[8 + k] * p[2] + M[12 + k]); const out = []; for (let t = 0; t < T.n; t++) out.push([0, 1, 2].map((k) => w(P[g.hV[T.tri[3 * t + k]]]))); return out; };
});
await page.selectOption('[data-units]', 'mm');
const wait = async () => { await frame(); await page.waitForTimeout(200); await frame(); };
const msg = () => ev(() => window.modelcraft.ui.msg?.textContent ?? '');
const insts = () => ev(() => { const m = window.modelcraft.model; return [...m.context([]).def.insts.keys()]; });
/** The newest placement: box in mm, closed, shells, volume in mm³, the recipe's sizes. */
const egg = () => ev(() => {
  const m = window.modelcraft.model, all = [...m.context([]).def.insts.values()], i = all[all.length - 1], d = m.def(i.def);
  const b = m.bbox(d, i.m), I = d.mesh.info(), tr = window.__tris(i);
  const key = (p) => p.map((v) => v.toFixed(9)).join(), up = new Map(), f = (k) => { while (up.get(k) !== k) k = up.get(k); return k; };
  for (const t of tr) { const ks = t.map(key); for (const k of ks) if (!up.has(k)) up.set(k, k); for (const k of ks.slice(1)) up.set(f(k), f(ks[0])); }
  const rs = tr.flat().filter((p) => Math.abs(p[2] - b.min[2]) < 1e-9).map((p) => Math.hypot(p[0] - (b.min[0] + b.max[0]) / 2, p[1] - (b.min[1] + b.max[1]) / 2));
  return { n: all.length, size: b.max.map((v, k) => (v - b.min[k]) * 1000), min: b.min.map((v) => v * 1000), closed: I.closed, volume: I.volume * 1e9, shells: new Set([...up.keys()].map(f)).size, sizes: d.shape?.sizes || null, faces: d.mesh.faceCount, foot: Math.max(0, ...rs) * 1000 };
});
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const field = async (k, v) => {
  if (['make', 'hollow', 'joint', 'edge', 'base', 'hole'].includes(k)) await page.selectOption('#mc-sh-' + k, v);
  else { await page.fill('#mc-sh-' + k, v); await page.press('#mc-sh-' + k, 'Tab'); }
  await wait();
};
const labels = () => ev(() => [...document.querySelectorAll('[data-sh-sizes] label > span')].map((e) => e.textContent));
const notes = () => ev(() => [...document.querySelectorAll('[data-sh-egg]')].map((e) => e.textContent).join(' '));
const fit = async (dir) => { await ev((d) => { const mc = window.modelcraft; if (d) mc.cam.standard(d, mc.model.bbox()); mc.cam.fit(mc.model.bbox()); mc.view.invalidate(); }, dir); await wait(); };

await ev(() => window.modelcraft.tools.set('shapes'));
await page.waitForSelector('[data-sh-panel]');
await page.click('[data-sh-group="basic"]');
await page.click('[data-sh-shape="egg"]');
let l = await labels();
ok(['Radius', 'Height', 'Made', 'Hollow', 'Flat base', 'String hole'].every((x) => l.includes(x)) && !l.includes('Wall') && !l.includes('Joint') && !l.includes('Base width'), 'the plain egg shows its few sizes', JSON.stringify(l));
await field('radius', '21');
await field('height', '60');
await page.click('[data-sh-insert]');
await wait(); await fit('iso');
let r = await egg();
// the old figure: the 24 rings of the outline, 48 sides
const ring = Array.from({ length: 25 }, (_, i) => { const t = -Math.PI / 2 + (Math.PI * i) / 24; return [i === 0 || i === 24 ? 0 : 21 * Math.cos(t) * (1 - 0.22 * Math.sin(t)), 30 * (1 + Math.sin(t))]; });
const oldV = ring.slice(1).reduce((s, [r1, z1], i) => { const [r0, z0] = ring[i]; return s + (z1 - z0) * (r0 * r0 + r0 * r1 + r1 * r1) / 3; }, 0) * 24 * Math.sin(Math.PI / 24);
ok(r.closed && r.shells === 1 && near(r.volume, oldV, oldV * 1e-6), `the default egg is the same solid: ${r.volume.toFixed(1)} mm³, old figure ${oldV.toFixed(1)}`);
await field('hollow', '1');
r = await egg(); l = await labels();
ok(l.includes('Wall') && r.closed && r.shells === 2 && r.volume < oldV * 0.35 && r.volume > oldV * 0.15, `hollow, wall 1.6: ${r.volume.toFixed(0)} mm³ (outer ${oldV.toFixed(0)}), two closed surfaces`);
await field('make', '1');
r = await egg(); l = await labels(); let n = await notes();
ok(['Split height', 'Joint', 'Clearance', 'Edge'].every((x) => l.includes(x)) && !l.includes('Hollow') && !l.includes('Teeth'), 'two halves: the joint sizes', JSON.stringify(l));
ok(r.closed && r.shells === 2 && r.size[0] > 84 && near(r.min[2], 0, 1e-6), 'two shells side by side on the ground', JSON.stringify(r.size));
ok(/open side up/.test(n) && /rounded ends/.test(n) && /slides/.test(n), 'the note says which side is up and to use a flat base', n);
await fit('iso'); await shot('mw1719-1-slip-halves');

// Measure the collar and the recess
const q = await ev(() => { const s = window.__R.clampSizes('egg', { ...window.__R.defaultSizes('egg'), radius: 0.021, height: 0.06, make: 1 }); const p = window.__R.eggPlanOf(s); return { ro: p.ro, c: p.c, top: p.top, split: p.split }; });
const dx = 0.021 * 1.03 + 0.0042 / 2;
const centre = await ev(() => { const m = window.modelcraft.model, i = [...m.context([]).def.insts.values()].pop(); return [i.m[12], i.m[13], i.m[14]]; });
await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([]); mc.cam.standard('top', mc.model.bbox()); mc.cam.fit(mc.model.bbox()); mc.view.invalidate(); });
await wait();
const screen = (pt) => ev((a) => { const mc = window.modelcraft, s = mc.cam.project(a, mc.cam.viewProj()), b = mc.ui.over.getBoundingClientRect(); return s ? { x: b.left + s[0], y: b.top + s[1] } : null; }, pt);
const measure = async (a, b, name) => {
  await ev(() => window.modelcraft.tools.set('tape')); await wait();
  const A = await screen(a), B = await screen(b);
  await page.mouse.move(A.x, A.y); await wait(); await page.mouse.click(A.x, A.y); await wait();
  await page.mouse.move(B.x, B.y); await wait();
  const t = await ev(() => [window.modelcraft.ui.msg?.textContent, document.querySelector('[data-vcb] input, #mc-vcb, [data-measure]')?.value, window.modelcraft.ui.tip?.textContent, document.querySelector('.mc-tip, [data-tip]')?.textContent].filter(Boolean).join(' | '));
  await shot(name);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await wait();
  return t;
};
const upTop = 0.06;
const m1 = await measure([centre[0] - dx - q.ro, centre[1], q.top], [centre[0] - dx + q.ro, centre[1], q.top], 'mw1719-2-measure-collar');
const m2 = await measure([centre[0] + dx - q.ro - q.c, centre[1], upTop - q.split], [centre[0] + dx + q.ro + q.c, centre[1], upTop - q.split], 'mw1719-3-measure-recess');
const num = (t) => Number((/(\d+(\.\d+)?) mm/.exec(t) || [])[1]);
ok(near(num(m1), 2000 * q.ro, 0.02) && near(num(m2) - num(m1), 4000 * q.c / 2 * 1, 0.02), `Measure: collar ${num(m1)} mm, recess ${num(m2)} mm, twice the clearance apart`, m1 + ' || ' + m2);

// Separate, turn the top over and set it on the bottom
const joinUp = async (name) => {
  const before = (await insts()).length;
  await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); const id = [...mc.model.context([]).def.insts.keys()].pop(); mc.host.setSel([{ t: 'i', id }]); mc.host.meshParts.separate(); });
  await wait();
  const ids = await insts();
  if (ids.length !== before + 1) return { separated: false, n: ids.length - before };
  const res = await ev((pair) => {
    const mc = window.modelcraft, m = mc.model, V = window.__V, all = m.context([]).def.insts;
    const two = pair.map((id) => all.get(id)).map((i) => ({ i, b: m.bbox(m.def(i.def), i.m) })).sort((a, b) => a.b.min[0] - b.b.min[0]);
    const [low, up] = two, c = (b) => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
    const a = c(up.b), flip = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
    m.change('turn over', () => { up.i.m = V.mmul(V.translation(a), V.mmul(flip, V.mmul(V.translation([-a[0], -a[1], -a[2]]), up.i.m))); });
    // the upper half's top goes where the whole egg's top is
    const ub = m.bbox(m.def(up.i.def), up.i.m), lc = c(low.b), uc = c(ub);
    m.change('set on', () => { up.i.m = V.mmul(V.translation([lc[0] - uc[0], lc[1] - uc[1], 0.06 - ub.max[2]]), up.i.m); });
    mc.host.changed();
    // sections of both at four angles: least distance above the split
    const tl = window.__tris(low.i), tu = window.__tris(up.i), o = lc;
    const cut = (tris, ang) => { const n = [-Math.sin(ang), Math.cos(ang)], u = [Math.cos(ang), Math.sin(ang)], segs = []; for (const t of tris) { const p = t.map((v) => [v[0] - o[0], v[1] - o[1], v[2]]), d = p.map((v) => v[0] * n[0] + v[1] * n[1]), hit = []; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; if ((d[i] < 0) !== (d[j] < 0)) { const k = d[i] / (d[i] - d[j]), x = [0, 1, 2].map((a2) => p[i][a2] + (p[j][a2] - p[i][a2]) * k); hit.push([x[0] * u[0] + x[1] * u[1], x[2]]); } } if (hit.length === 2 && hit[0][0] > 0 && hit[1][0] > 0) segs.push(hit); } return segs; };
    const dps = (p, [a2, b2]) => { const x = b2[0] - a2[0], y = b2[1] - a2[1], k = Math.max(0, Math.min(1, ((p[0] - a2[0]) * x + (p[1] - a2[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a2[0] - k * x, p[1] - a2[1] - k * y); };
    const split = 0.06 * 0.399, gaps = [];
    for (const ang of [0.011, 1.583, 3.155, 4.9]) {
      const above = (s) => s.filter(([p, r2]) => Math.min(p[1], r2[1]) > split + 0.0006);
      const L = above(cut(tl, ang)), U = above(cut(tu, ang));
      let best = Infinity;
      for (const s of L) for (const t of U) for (const p of s) best = Math.min(best, dps(p, t));
      for (const s of U) for (const t of L) for (const p of s) best = Math.min(best, dps(p, t));
      gaps.push(best * 1000);
    }
    const lb = m.bbox(m.def(low.i.def), low.i.m), ub2 = m.bbox(m.def(up.i.def), up.i.m);
    m.change('section', (mm) => mm.addSection([lc[0], lc[1], 0.03], [0, -1, 0]));
    mc.host.changed();
    return { separated: true, gaps, wide: [(lb.max[0] - lb.min[0]) * 1000, (ub2.max[0] - ub2.min[0]) * 1000], height: (Math.max(lb.max[2], ub2.max[2]) - lb.min[2]) * 1000 };
  }, ids.slice(-2));
  await wait();
  await ev(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.standard('front', mc.model.bbox()); mc.cam.fit(mc.model.bbox()); mc.view.invalidate(); });
  await wait(); await shot(name);
  return res;
};
/** Back to one shelf egg: delete everything and place a fresh one with the panel's sizes. */
const again = async () => {
  await ev(() => { const mc = window.modelcraft, m = mc.model; m.change('clear', (mm) => { window.__M.eraseSel(mm.root, [...mm.root.insts.keys()].map((id) => ({ t: 'i', id }))); for (const id of [...mm.sections.keys()]) mm.deleteSection(id); }); mc.host.changed(); mc.host.setSel([]); mc.tools.set('shapes'); });
  await page.waitForSelector('[data-sh-panel]');
  await page.click('[data-sh-insert]'); await wait(); await fit('iso');
};
await again();
let j = await joinUp('mw1719-4-slip-section');
ok(j.separated && j.gaps.every((g) => near(g, 0.2, 0.01)) && near(j.wide[0], j.wide[1], 0.01) && near(j.height, 60, 0.01), 'slip fit: top turned over onto the bottom, 60 mm, the clearance apart at four angles, no overlap', JSON.stringify(j));

await again();
await field('joint', '1');
n = await notes();
ok(/bead/.test(n) && /three slits/.test(n), 'click bead: the note says the bead and the slits', n);
await fit('top'); await shot('mw1719-5-bead-top');
j = await joinUp('mw1719-6-bead-section');
ok(j.separated && j.gaps.every((g) => near(g, 0.2, 0.012)), 'click bead: bead and groove the clearance apart', JSON.stringify(j));

await again();
await field('joint', '2');
n = await notes();
ok(/1\.5 turns/.test(n) && /pitch: 3\.2 mm/.test(n), 'thread: 1.5 turns, pitch 3.2', n);
await fit('iso'); await shot('mw1719-7-thread-halves');
j = await joinUp('mw1719-8-thread-section');
ok(j.separated && j.gaps.every((g) => near(g, 0.2, 0.012)), 'thread: flanks the clearance apart at four angles', JSON.stringify(j));

// flat base and string hole
await again();
await field('joint', '0');
await field('base', '1');
await field('hole', '1');
await field('holed', '3');
r = await egg(); n = await notes(); l = await labels();
ok(r.closed && r.shells === 2 && l.includes('Base width') && l.includes('Hole diameter') && /stands on a flat/.test(n) && /5 mm across/.test(n), 'flat base 0.4 and a 3 mm hole, both halves closed', n);
await fit('iso'); await shot('mw1719-9-base-hole');
await field('make', '0');
await field('hollow', '0');
r = await egg();
ok(r.closed && r.shells === 1 && near(r.foot, 0.4 * 21 * 1.0229, 0.05), `flat base 0.4: stands on a flat ${(2 * r.foot).toFixed(2)} mm across`);
const through = await ev(() => { const m = window.modelcraft.model, i = [...m.context([]).def.insts.values()].pop(), b = m.bbox(m.def(i.def), i.m), o = [(b.min[0] + b.max[0]) / 2 + 0.0003, (b.min[1] + b.max[1]) / 2 + 0.0002]; let hits = 0; for (const t of window.__tris(i)) { const s = [0, 1, 2].map((k) => { const a = t[k], c = t[(k + 1) % 3]; return (c[0] - a[0]) * (o[1] - a[1]) - (c[1] - a[1]) * (o[0] - a[0]); }); if (s.every((v) => v > 0) || s.every((v) => v < 0)) hits++; } return hits; });
ok(through === 0, 'the string hole goes right through', String(through));

// cracked
await field('hole', '0'); await field('base', '0');
await field('make', '1');
await field('edge', '1');
l = await labels();
ok(l.includes('Teeth') && l.includes('Tooth depth'), 'cracked: teeth and depth', JSON.stringify(l));
await field('teeth', '12'); await field('toothd', '4');
r = await egg();
ok(r.closed && r.shells === 2 && r.sizes.teeth === 12 && near(r.sizes.toothd * 1000, 4), 'cracked, 12 teeth of 4 mm: two closed halves', JSON.stringify(r.sizes));
await fit('iso'); await shot('mw1719-10-cracked');
await fit('front'); await shot('mw1719-11-cracked-front');
await field('joint', '2');
let said = await msg(); r = await egg();
ok(/round, straight edge/.test(said) && r.sizes.joint === 0, 'thread with a cracked edge is refused in words', said);
await field('edge', '0'); await field('make', '0');
await field('radius', '5.25'); await field('height', '15');
await field('make', '1'); await field('joint', '2');
said = await msg(); r = await egg();
ok(/height of at least [\d.]+ mm/.test(said) && r.sizes.joint !== 2, 'egg 15 mm high with a thread is refused, naming the smallest height', said);

// the assistant, and a recipe saved before this row
const a = await ev(() => { const m = window.modelcraft.model; const out = m.change('Assistant: shape', (mm) => window.__A.addShape(mm, { shape: 'egg', fields: { make: 'halves', joint: 'clickbead', radius: '21mm', height: '60mm' }, at: [150, 0] }, 'mm')); window.modelcraft.host.changed(); return out; });
r = await egg();
ok(a.made.make === 'halves' && a.made.joint === 'clickbead' && r.closed && r.shells === 2, 'shape_add makes the two halves with a bead', JSON.stringify(a.made));
const old = await ev(() => { const S = window.__R, A = S.makeShape('egg', { radius: 0.35, height: 1 }); return { pts: A.pts.length, faces: A.faces.length }; });
ok(old.pts === 23 * 48 + 2 && old.faces === 24 * 48, 'a recipe with only radius and height gives the same egg', JSON.stringify(old));
for (let i = problems.length - 1; i >= 0; i--) if (/status of 404/.test(problems[i])) problems.splice(i, 1);
await finish('shapes-egg-mw1719');
