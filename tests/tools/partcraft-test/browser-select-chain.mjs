#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
/**
 * browser-select-chain.mjs — 0.15 ORS4.34 on the page (mesh kernel): Select tangent chain, Select loop edges and Select sharp edges, with real
 * clicks in the 3D view and in the Edit group's More menu, on a box with rounded uprights and a hole:
 *   a top rim line -> the whole rim (8 edges); a side face -> the 8 faces that run on smoothly; the hole rim -> a loop of one, a border edge -> 8;
 *   Select sharp edges opens the rule box on "edges where sharp > 30" (18 edges) and `tangent` finds the 8 smooth uprights; no console errors.
 *   node tools/partcraft-test/browser-select-chain.mjs [--state <file>] [--out <dir>]
 *   (run one at a time: flock /var/www/CADCRAFT/getcadcraft.com/tmp/pf11-browser.lock nice -n 10 node …)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;

const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const I18N = await import('../../public_html/assets/apps/partcraft/dev/i18n.js');
const SC = await import('../../public_html/assets/apps/partcraft/dev/script.js');
const fs = await import('node:fs');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL('../../public_html/assets/apps/partcraft/dev/lang/en.json', import.meta.url), 'utf8')) });
const text = 'pcscript 1\npart "Round"\nsketch S1\n  on top\n  point p1 0, 0\n  point p2 40, 0\n  point p3 40, 30\n  point p4 0, 30\n  line l1 p1 p2\n  line l2 p2 p3\n  line l3 p3 p4\n  line l4 p4 p1\n  point pc 20, 15\n  circle c1 pc 4\nextrude E1\n  sketch S1\n  depth 20\nfillet F1\n  edges where vertical and not inner\n  r 5\n';
const { part } = SC.scriptToPart(text);
await page.keyboard.press('Escape');
await pc((t) => window.partcraft.openText(t, 'Round.partcraft.json'), P.toJSON(part));
await built();
await pc(() => { window.partcraft.view.setView?.('iso'); window.partcraft.view.fit(); });
await page.waitForTimeout(800);

const edges = () => pc(() => window.partcraft.regen.edges.map((e, i) => ({ i, type: e.type, a: e.a, b: e.b, at: e.at, circ: e.circ ? { c: e.circ.c, n: e.circ.n, r: e.circ.r } : null })));
const faces = () => pc(() => window.partcraft.regen.faces.map((f, i) => ({ i, type: f.type, n: f.n, at: f.at, name: f.name })));
const picked = (kind) => pc((k) => window.partcraft.multi.filter((m) => m.kind === k).map((m) => (k === 'edge' ? m.edge : m.face)), kind);
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const status = async () => (await h.statusText()).trim();
const menu = async (cmd) => { await page.click('.pc-tools [data-edit-menu] > summary'); await page.click(`.pc-tools [data-cmd="${cmd}"]`); await page.waitForTimeout(300); };
const state2 = (cmd) => pc((c) => { const b = document.querySelector(`.pc-tools [data-cmd="${c}"]`); return b ? { disabled: b.disabled, title: b.title } : null; }, cmd);
async function clickAt(p, kind, i) {
  const at = await proj(p);
  await page.mouse.move(at[0], at[1]); await page.waitForTimeout(150);
  const hit = await pc(([x, y]) => { const r = window.partcraft.view.pickAt?.(x, y); return r ? { kind: r.kind, edge: r.edge, face: r.face } : null; }, at);
  if (!hit || hit.kind !== kind || (kind === 'edge' ? hit.edge : hit.face) !== i) return false;
  await page.mouse.click(at[0], at[1]); await page.waitForTimeout(250);
  return true;
}
async function pickEdge(i) {
  const e = (await edges())[i];
  for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) {
    let p;
    if (e.type === 'circle' && e.circ) { const c = e.circ, u = Math.abs(c.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const x = [c.n[1] * u[2] - c.n[2] * u[1], c.n[2] * u[0] - c.n[0] * u[2], c.n[0] * u[1] - c.n[1] * u[0]]; const l = Math.hypot(...x), X = x.map((v) => v / l); const Y = [c.n[1] * X[2] - c.n[2] * X[1], c.n[2] * X[0] - c.n[0] * X[2], c.n[0] * X[1] - c.n[1] * X[0]]; const a = f * 2 * Math.PI; p = c.c.map((v, k) => v + c.r * (Math.cos(a) * X[k] + Math.sin(a) * Y[k])); }
    else p = e.a.map((v, k) => v + (e.b[k] - v) * f);
    if (await clickAt(p, 'edge', i)) return true;
  }
  return false;
}
async function pickFace(i) {
  const f = (await faces())[i];
  for (const [dx, dy, dz] of [[0, 0, 0], [0, 4, 0], [0, -4, 0], [3, 0, 0], [0, 0, 3], [0, 0, -3]]) if (await clickAt(f.at.map((v, k) => v + [dx, dy, dz][k]), 'face', i)) return true;
  return false;
}

try {
  const E = await edges(), F = await faces();
  ok(F.filter((f) => f.type === 'cylinder').length === 5, 'the part has 4 rounded uprights and a hole: 5 round faces', F.filter((f) => f.type === 'cylinder').length);
  const topLines = E.filter((e) => e.type === 'line' && Math.abs(e.a[1] - 20) < 1e-6 && Math.abs(e.b[1] - 20) < 1e-6).map((e) => e.i);
  const topArcs = E.filter((e) => e.type === 'circle' && e.circ && Math.abs(e.a[1] - 20) < 1e-6 && e.circ.r > 4.5).map((e) => e.i);
  ok(topLines.length === 4 && topArcs.length === 4, 'the top rim is 4 lines and 4 arcs', [topLines.length, topArcs.length]);

  console.log('\n== Select tangent chain: an edge');
  let st = await state2('select-tangent');
  ok(st && st.disabled && /Pick an edge or a face first/.test(st.title), 'with nothing picked the command is off and says why: ' + JSON.stringify(st));
  let seed = null; for (const i of topLines) if (await pickEdge(i)) { seed = i; break; }
  ok(seed !== null, 'a top rim line picked by clicking it');
  st = await state2('select-tangent');
  ok(st && !st.disabled, 'with an edge picked the command is on');
  await menu('select-tangent');
  const chain = await picked('edge');
  ok(chain.length === 8 && [...topLines, ...topArcs].every((i) => chain.includes(i)), 'the whole top rim is picked: ' + JSON.stringify(chain));
  ok(/^7 edges of the tangent chain added/.test(await status()), 'status: ' + await status());
  await shot('sc-1-rim');
  await menu('select-tangent');
  ok((await picked('edge')).length === 8 && /already picked/.test(await status()), 'again: nothing doubles; ' + await status());
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('\n== Select tangent chain: a face');
  const sides = F.filter((f) => f.type === 'plane' && Math.abs(f.n[1]) < 0.01).map((f) => f.i);
  let fseed = null; for (const i of sides) if (await pickFace(i)) { fseed = i; break; }
  ok(fseed !== null, 'a side face picked by clicking it');
  await menu('select-tangent');
  const fc = await picked('face');
  ok(fc.length === 8 && fc.every((i) => F[i].type === 'cylinder' || (F[i].type === 'plane' && Math.abs(F[i].n[1]) < 0.01)), 'the 4 sides and 4 rounds are picked (not the hole wall): ' + JSON.stringify(fc));
  await shot('sc-2-faces');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('\n== Select loop edges');
  st = await state2('select-loop');
  ok(st && st.disabled && /Pick an edge first/.test(st.title), 'nothing picked: off and says why');
  const holeTop = E.filter((e) => e.type === 'circle' && e.circ && e.circ.r < 4.5 && Math.abs(e.a[1] - 20) < 1e-6).map((e) => e.i);
  let hs = null; for (const i of holeTop) if (await pickEdge(i)) { hs = i; break; }
  ok(hs !== null, 'the hole rim picked');
  await menu('select-loop');
  ok(/whole loop on its own/.test(await status()), 'the hole rim is a loop of one: ' + await status());
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  let bs = null; for (const i of topLines) if (await pickEdge(i)) { bs = i; break; }
  ok(bs !== null, 'a border edge picked');
  await menu('select-loop');
  const lp = await picked('edge');
  ok(lp.length === 8 && !lp.includes(holeTop[0]), 'the border of the top face is 8 edges, without the hole: ' + JSON.stringify(lp));
  ok(/^7 edges of the loop added/.test(await status()), 'status: ' + await status());
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('\n== Select sharp edges (the rule box)');
  await menu('select-sharp');
  const box = await pc(() => { const b = document.querySelector('.pc-rule-box'); return b ? { value: b.querySelector('input').value, count: b.querySelector('[data-rule-count]').textContent } : null; });
  ok(box && box.value === 'edges where sharp > 30', 'the rule box opens on "edges where sharp > 30": ' + JSON.stringify(box));
  ok(box && /^18 edges/.test(box.count), 'it counts 18 sharp edges (8 + 8 on the rims, 2 round the hole): ' + box?.count);
  await shot('sc-3-sharp');
  await pc(() => { const i = document.querySelector('.pc-rule-box input'); i.value = 'edges where sharp > 95'; i.dispatchEvent(new Event('input')); });
  ok(/^0 edges|No edge/i.test(await pc(() => document.querySelector('.pc-rule-box [data-rule-count]').textContent)), 'sharp > 95 finds none');
  await pc(() => { const i = document.querySelector('.pc-rule-box input'); i.value = 'edges where tangent'; i.dispatchEvent(new Event('input')); });
  ok(/^8 edges/.test(await pc(() => document.querySelector('.pc-rule-box [data-rule-count]').textContent)), 'tangent finds the 8 smooth uprights');
  await pc(() => { const i = document.querySelector('.pc-rule-box input'); i.value = 'edges where sharp = 30'; i.dispatchEvent(new Event('input')); });
  ok(/sharp > 45/.test(await pc(() => document.querySelector('.pc-rule-box [data-rule-count]').textContent)), 'sharp = 30 says how to write it');
  await pc(() => { const i = document.querySelector('.pc-rule-box input'); i.value = 'edges where sharp > 30'; i.dispatchEvent(new Event('input')); });
  await pc(() => document.querySelector('.pc-rule-box [data-rule-select]').click());
  await page.waitForTimeout(300);
  ok((await picked('edge')).length === 18, 'Select makes them the selection: 18');
  await pc(() => document.querySelector('.pc-rule-box [data-rule-close]')?.click());
  const noisy = h.problems.filter((p) => !/429/.test(p));
  ok(noisy.length === 0, 'no console errors' + (noisy.length ? ': ' + noisy.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
