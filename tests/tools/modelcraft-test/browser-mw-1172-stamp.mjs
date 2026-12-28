#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-1172-stamp.mjs: Mold from a solid › Stamp and die (MW.1172), at /lab/modelcraft. A dome 40 mm across and 10 mm high on
 * a 60 x 60 x 3 mm plate: the rows, the count of triangles, a refusal, Make (two closed solids, "Solid: Yes" in Entity info, side by
 * side, backs at one level), one Undo, the figures kept for next time, closed in place with a bar; a mushroom: red faces and share.
 *   tools/gpu-remote/run.sh --session mw1172 --lab --timeout 600 -- tools/modelcraft-test/browser-mw-1172-stamp.mjs
 */
import { ok, start, problems } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
page.on('pageerror', (e) => console.log('STACK', e.stack.split('\n').slice(0, 9).join('\n')));
process.on('uncaughtException', (e) => { console.log('  FAIL the run stopped: ' + String(e.stack || e).slice(0, 900)); process.exit(1); });
await page.selectOption('[data-units]', 'mm').catch(() => {});

const info = () => ev(async () => {
  const M = window.__M, m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m), si = M.solidInfo(d); return { id, name: d.name, kind: d.kind, lo: b.min, hi: b.max, closed: si.closed, volume: Math.abs(si.volume) }; });
});

// the dome on its plate, one solid
await ev(async () => {
  const S = await window.__load('solids\\.js'), PS = await window.__load('print-solid\\.js'), mc = window.modelcraft;
  const M = await S.manifold();
  const box = M.Manifold.cube([0.06, 0.06, 0.003], false).translate([-0.03, -0.03, 0]);
  const cap = M.Manifold.intersection([M.Manifold.sphere(0.025, 96).translate([0, 0, -0.012]), M.Manifold.cube([0.05, 0.05, 0.012], false).translate([-0.025, -0.025, 0.0029])]);
  const g = M.Manifold.union([box, cap]).getMesh(), P = (i) => [0, 1, 2].map((k) => Math.round(g.vertProperties[i * g.numProp + k] * 1e6) / 1e6);
  const tris = [];
  for (let i = 0; i < g.triVerts.length; i += 3) tris.push([P(g.triVerts[i]), P(g.triVerts[i + 1]), P(g.triVerts[i + 2])]);
  mc.model.change('dome', (m) => {
    const r = PS.solidFromTris(m, tris, 'Dome');
    if (!r.def) throw new Error('dome not solid ' + r.why);
    m.place(m.root, r.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });
  mc.afterHistory(); mc.view.invalidate();
});
let list = await info();
ok(list.length === 1 && list[0].closed, 'a dome on a plate as one closed solid', JSON.stringify(list));
const dome = list[0];
const D = 'dialog[data-dialog="mold"]';
const open = async (id) => {
  await ev((id) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel([{ t: 'i', id }]); window.ccInput.run('edit.mold'); }, id);
  await page.waitForSelector(D + '[open]', { timeout: 20000 });
};
const red = () => page.evaluate(() => document.querySelectorAll('dialog[data-dialog="mold"] svg [data-red]').length);
const text = (k) => page.textContent(D + ' [data-mold="' + k + '"]');
const setv = (k, v) => page.fill(D + ' [data-mold="' + k + '"]', v);
const val = (k) => page.inputValue(D + ' [data-mold="' + k + '"]');
const sel = (k, v) => page.selectOption(D + ' [data-mold="' + k + '"]', v);
const labels = () => page.evaluate(() => [...document.querySelectorAll('dialog[data-dialog="mold"] .mc-row')].filter((r) => !r.hidden).map((r) => r.querySelector('.k').textContent));
const apply = async () => { await page.click(D + ' [data-mold="apply"]'); await page.waitForSelector(D, { state: 'detached', timeout: 90000 }); await frame(); };

// 1: the kind and its rows
await ev(() => localStorage.removeItem('mc-mold-stamp'));
await open(dome.id);
await sel('mode', 'stamp');
await frame();
const rows = await labels();
console.log('  rows: ' + rows.join(' | '));
ok(['Press direction', 'Gap (the sheet)', 'Wall round the shape', 'Base thickness', 'Guide pegs', 'Grip on the stamp', 'Detail (sampling step)'].every((r) => rows.includes(r)), 'the stamp rows are there');
ok(!rows.some((r) => /Pour|Vent|Shrink|Parting|Key/.test(r)) && rows.includes('Peg diameter') && rows.includes('Blocks'), 'the mold rows that do not apply are hidden, the pegs are called pegs');
ok(rows.indexOf('Press direction') < rows.indexOf('Gap (the sheet)') && rows.indexOf('Guide pegs') < rows.indexOf('Peg diameter') && rows.indexOf('Detail (sampling step)') < rows.indexOf('Blocks'), 'the rows stand in order');
console.log('  gap ' + (await val('sgap')) + ', wall ' + (await val('swall')) + ', base ' + (await val('sbase')) + ', step ' + (await val('sstep')));
console.log('  line: ' + (await text('line')) + ' / ' + (await text('under')));
ok(/at most [\d,]+ triangles/.test(await text('line')) && /0[.,]4/.test(await val('sstep')), 'the step is 0.4 mm and the count of triangles is shown');
ok(await red() === 0 && /reaches every face/.test(await text('under')), 'dome: nothing red');
await setv('sstep', '0.1 mm');
await frame();
const refusal = await text('err');
ok(/600,000/.test(refusal) && await page.isDisabled(D + ' [data-mold="apply"]'), 'too fine a step is refused in words: ' + refusal);
await setv('sstep', '0.4 mm');
await frame();
await shot('1172-1-dialog');

// 2: make: two closed solids, side by side, backs at one level
let t0 = Date.now();
await apply();
console.log('  made in ' + (Date.now() - t0) + ' ms');
list = await info();
const die = list.find((x) => / die/.test(x.name)), stamp = list.find((x) => / stamp/.test(x.name));
console.log('  ' + JSON.stringify(list.map((x) => [x.name, x.kind, x.closed, +(x.volume * 1e6).toFixed(2), x.lo.map((v) => +(v * 1000).toFixed(3)), x.hi.map((v) => +(v * 1000).toFixed(3))])));
ok(!!die && !!stamp && die.closed && stamp.closed, 'two new closed solids named die and stamp');
ok(list.length === 3 && Math.abs(list.find((x) => x.id === dome.id).volume - dome.volume) < 1e-12, 'the dome is untouched');
ok(die && stamp && [0, 1].some((k) => stamp.lo[k] > die.hi[k] + 1e-4 || die.lo[k] > stamp.hi[k] + 1e-4) && Math.abs(die.lo[2] - stamp.lo[2]) < 3e-6, 'side by side, both backs at one level (5 mm under the lowest point)');
const msg = await page.evaluate(() => document.body.innerText.match(/Stamp and die made[^\n]*/)?.[0] || '');
ok(!!msg, 'the message: ' + msg);
// Entity info says Solid for each
for (const part of [die, stamp]) {
  await ev((id) => { window.modelcraft.host.setSel([{ t: 'i', id }]); window.modelcraft.scheduleInfo?.(); }, part.id);
  await page.waitForTimeout(900);
  const s = await page.evaluate(() => document.body.innerText.match(/\bSolid\s*[:\n\t ]\s*(Yes|No)\b/)?.[1] || '');
  ok(s === 'Yes', 'Entity info: ' + part.name + ' Solid: ' + s);
}
await ev(async () => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.persp = false; mc.cam.target = [0, -0.05, 0]; mc.cam.eye = [0.22, -0.2, 0.22]; mc.view.invalidate(); });
await frame(); await shot('1172-2-made');
await ev(() => window.modelcraft.model.undo()); await frame();
list = await info();
ok(list.length === 1 && Math.abs(list[0].volume - dome.volume) < 1e-12, 'undo once: die and stamp gone, the dome unchanged');

// 3: the figures come back; gap 0 and a bar, closed in place
await open(dome.id);
await sel('mode', 'stamp');
await setv('sgap', '2 mm'); await setv('sstep', '1 mm'); await sel('sgrip', 'bar'); await sel('skey', 'round'); await sel('layout', 'place');
await apply();
await ev(() => window.modelcraft.model.undo()); await frame();
await open(dome.id);
await sel('mode', 'stamp');
await frame();
ok(/^2([.,]0+)? ?mm/.test(await val('sgap')) && /^1([.,]0+)? ?mm/.test(await val('sstep')) && await val('sgrip') === 'bar' && await val('skey') === 'round', 'the figures are kept for next time (' + [await val('sgap'), await val('sstep'), await val('sgrip'), await val('skey')].join(', ') + ')');
await setv('sgap', '0 mm'); await sel('layout', 'place');
await apply();
list = await info();
const d0 = list.find((x) => / die/.test(x.name)), s0 = list.find((x) => / stamp/.test(x.name));
ok(!!d0 && !!s0 && d0.closed && s0.closed && s0.hi[1] - s0.lo[1] > 0.1 - 1e-6 || (s0 && s0.hi[0] - s0.lo[0] > 0.1 - 1e-6), 'gap 0 with a bar, closed in place: both closed, the bar out past two sides');
await ev(async () => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.persp = false; mc.cam.target = [0, 0, 0]; mc.cam.eye = [0.2, -0.22, 0.14]; mc.view.invalidate(); });
await frame(); await shot('1172-3-place');
await ev(() => window.modelcraft.model.undo()); await frame();

// 4: a mushroom: red where the press cannot reach, the share, and it builds
await ev(async () => {
  const PS = await window.__load('print-solid\\.js'), mc = window.modelcraft, n = 48;
  const prof = [[0, 0], [0.008, 0], [0.008, 0.03], [0.02, 0.03], [0.02, 0.04], [0, 0.04]], tris = [];
  const P = (i, k) => { const a = 2 * Math.PI * (k % n) / n; return [0.2 + prof[i][0] * Math.cos(a), prof[i][0] * Math.sin(a), prof[i][1]]; };
  for (let i = 0; i + 1 < prof.length; i++) for (let k = 0; k < n; k++) {
    const a = P(i, k), b = P(i, k + 1), c = P(i + 1, k + 1), d = P(i + 1, k);
    if (i === 0) tris.push([a, c, d]); else if (i + 2 === prof.length) tris.push([a, b, c]); else tris.push([a, b, c], [a, c, d]);
  }
  mc.model.change('mushroom', (m) => {
    const r = PS.solidFromTris(m, tris, 'Mushroom');
    if (!r.def) throw new Error('mushroom not solid ' + r.why);
    m.place(m.root, r.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });
  mc.afterHistory(); mc.view.invalidate();
});
list = await info();
const mush = list.find((x) => /Mushroom/.test(x.name));
await open(mush.id);
await sel('mode', 'stamp');
await setv('sgap', '1 mm'); await setv('sstep', '0.5 mm'); await sel('sgrip', 'none'); await sel('skey', 'cone'); await sel('layout', 'open');
await frame();
ok(await red() > 0 && /\d+\.\d %/.test(await text('under')), 'mushroom: ' + (await red()) + ' red polygons, ' + (await text('under')));
await shot('1172-4-mushroom');
await apply();
list = await info();
const md = list.find((x) => / die/.test(x.name)), ms = list.find((x) => / stamp/.test(x.name));
ok(!!md && !!ms && md.closed && ms.closed, 'mushroom: die and stamp are closed solids');
// the two-part mold is still there
await ev(() => window.modelcraft.model.undo()); await frame();
await open(dome.id);
await sel('mode', 'mold');
await frame();
ok((await labels()).includes('Pour hole') && (await labels()).includes('Pull direction'), 'the two-part mold rows are back');
await page.click(D + ' [data-key="cancel"]');
await finish('browser-mw-1172-stamp');
