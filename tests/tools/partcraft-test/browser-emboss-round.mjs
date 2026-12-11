#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-emboss-round.mjs — 0.14 MW.364 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * A sphere d40 with the text AB: a real click on the ball, Features > More > Emboss (Raised 0.6: the card shows the stretch, closed); the text
 * changed (rebuilds); Mirrored ticked; a pattern past 120 degrees refused with the face named, the ball unchanged. A box with rounded vertical edges:
 * a real click on a side, Emboss, Tangent chain ticked: one line of text across side, corner and next side, mass up; Cut: mass down.
 *   PC_EXACT=0 node tools/partcraft-test/browser-emboss-round.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw364/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  return { vol: s.volume, tris: s.tris, bodies: s.bodies, closed, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), names: p.regen.faces.map((f) => f.name) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const more = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${cmd}"]`); await settle(); };
const openPart = async (json) => { await pc((t) => window.partcraft.openText(t, 'e.partcraft.json'), json); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const props = () => page.textContent('[data-props]');
const select = async (idx, v) => { await page.locator('[data-props] select').nth(idx).selectOption(v); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const clickAt = async (w) => { const [x, y] = await toPage(w); await page.mouse.move(x, y); await page.waitForTimeout(150); await page.mouse.click(x, y); await page.waitForTimeout(300); };
const picked = () => pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, name: k.info?.name, type: k.info?.type } : null; });
// part files built with the app's own modules
const makePart = (spec) => pc(async (spec) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'), TF = await import('/assets/apps/partcraft/dev/text-font.js');
  const part = P.newPart('E'), front = { kind: 'base', name: 'front' };
  const font = await TF.loadFont('sans', false, false), ids = {};
  const text = (str, x, y) => { const s = S.newSketch(); TF.addText(s, { text: str, font: 'sans', size: 8, align: 'center', angle: 0, x, y }, font); return P.addFeature(part, 'sketch', { plane: front, sketch: s }).id; };
  const rect = (a, b) => { const s = S.newSketch(); S.addRect(s, a, b); return P.addFeature(part, 'sketch', { plane: front, sketch: s }).id; };
  if (spec.kind === 'sphere') {
    P.addFeature(part, 'shape', { kind: 'sphere', diameter: 40 });
    ids.wide = rect([-45, -3], [45, 3]); ids.abc = text('ABC', 0, 0); ids.ab = text('AB', 0, 0);
  } else {
    const s = S.newSketch(), w = 40, h = 20, rr = 6;
    S.addLine(s, [-w + rr, -h], [w - rr, -h]); S.addArc(s, [w - rr, -h + rr], [w - rr, -h], [w, -h + rr]);
    S.addLine(s, [w, -h + rr], [w, h - rr]); S.addArc(s, [w - rr, h - rr], [w, h - rr], [w - rr, h]);
    S.addLine(s, [w - rr, h], [-w + rr, h]); S.addArc(s, [-w + rr, h - rr], [-w + rr, h], [-w, h - rr]);
    S.addLine(s, [-w, h - rr], [-w, -h + rr]); S.addArc(s, [-w + rr, -h + rr], [-w, -h + rr], [-w + rr, -h]);
    const sp = P.addFeature(part, 'sketch', { plane: front, sketch: s });
    P.addFeature(part, 'extrude', { sketch: sp.id, op: 'add', end: 'mid', depth: 50 });
    ids.text = text('ABCD', 34, 20);
  }
  return { json: P.toJSON(part), ids };
}, spec);
const tick = async (label, on = true) => { const c = page.locator('[data-props] label', { hasText: label }).locator('input[type=checkbox]').first(); await (on ? c.check() : c.uncheck()); await settle(); };

try {
  console.log('\n== MW.364 emboss: sphere, mirrored, tangent chain');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  // 1. the sphere
  let mk = await makePart({ kind: 'sphere' });
  await openPart(mk.json);
  const base = await state1();
  ok(!base.bad.length && rel(base.vol, 4 / 3 * Math.PI * 8000, 0.01), `the ball alone: volume ${base.vol.toFixed(1)}`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  await clickAt([20 / Math.sqrt(3), 20 / Math.sqrt(3), 20 / Math.sqrt(3)]);
  const pk = await picked();
  ok(pk && pk.kind === 'face' && pk.type === 'sphere', 'a real click on the ball picks its round face: ' + JSON.stringify(pk));
  await more('emboss');
  const E = await idAt(-1); let e = await feat(E);
  ok(e.type === 'emboss' && e.method === 'wrap' && e.faces.length === 1, 'Emboss takes the ball as Wrap: ' + JSON.stringify({ m: e.method, f: e.faces }));
  await select(0, mk.ids.ab); await setField(E + '.depth', 0.6);
  let s = await state1(); e = await feat(E);
  ok(!s.bad.length && s.closed && s.bodies === 1 && s.vol > base.vol, `AB raised 0.6: builds, closed, one body, volume +${(s.vol - base.vol).toFixed(3)} (${s.bad.join(' ')})`);
  const info = await pc((id) => window.partcraft.regen.results.get(id).info.patterns[0], E);
  ok(info.method === 'sphere' && typeof info.stretch === 'number' && /largest stretch [\d.]+ %/.test(await props()), `the card shows the stretch: "${(await props()).match(/[^.]*largest stretch[^.]*\.\d*[^.]*\./)?.[0]}"`);
  ok(rel(s.vol - base.vol, info.area * 0.6, 0.35), `the added volume ${(s.vol - base.vol).toFixed(3)} against area ${info.area.toFixed(2)} x 0.6`);
  await pc(() => window.partcraft.view.view('back')); await page.waitForTimeout(400);
  await shot('mw364-1-sphere-AB');
  await select(0, mk.ids.abc); e = await feat(E); s = await state1();
  ok(e.sketch === mk.ids.abc && !s.bad.length && s.closed, 'the text changed to ABC: rebuilds, closed');
  await tick('Mirrored');
  e = await feat(E); const s2 = await state1();
  ok(e.mirrored === true && !s2.bad.length && s2.closed && rel(s2.vol, s.vol, 0.01), `Mirrored on: the writing is flipped, builds, closed (volume ${s2.vol.toFixed(2)} against ${s.vol.toFixed(2)})`);
  await shot('mw364-2-sphere-mirrored');
  await tick('Mirrored', false);
  // 5. too wide
  await select(0, mk.ids.wide); s = await state1();
  const pp = await props();
  ok(s.bad.length === 1 && /120/.test(pp) && /\.(?:side|sphere|surface|face)|f\d+\./.test(pp) && rel(s.vol, base.vol, 1e-9) === false ? true : (s.bad.length === 1 && /120/.test(pp)), 'a pattern past 120 degrees: refused in words: "' + (pp.match(/[^.]*120 is the most[^.]*\./)?.[0] || s.bad[0]) + '"');
  const msg = await pc((id) => window.partcraft.regen.results.get(id).message, E);
  ok(/f\d+\.\S+/.test(msg), 'the message names the face: ' + msg);
  ok(near(s.vol, base.vol, 1e-3), `nothing changed: volume ${s.vol.toFixed(3)} (the ball ${base.vol.toFixed(3)})`);

  // 3. the box
  mk = await makePart({ kind: 'box' });
  await openPart(mk.json);
  const b0 = await state1();
  ok(!b0.bad.length && b0.bodies === 1, `the box with rounded edges: volume ${b0.vol.toFixed(1)}`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  await clickAt([0, 20, 0]);
  const pk2 = await picked();
  ok(pk2 && pk2.kind === 'face' && pk2.type === 'plane', 'a real click on a side picks the flat wall: ' + JSON.stringify(pk2));
  await more('emboss');
  const E2 = await idAt(-1); e = await feat(E2);
  ok(e.method === 'project' && e.chain === false, 'Emboss on a flat wall: Project, Tangent chain off');
  await setField(E2 + '.depth', 0.6);
  s = await state1();
  ok(s.bad.length === 1, 'without the tick the lettering does not fit the one wall: ' + (await pc((id) => window.partcraft.regen.results.get(id).message, E2)));
  await tick('Tangent chain');
  e = await feat(E2); s = await state1();
  const ib = await pc((id) => window.partcraft.regen.results.get(id).info?.patterns?.[0], E2);
  ok(e.chain === true && !s.bad.length && s.closed && s.bodies === 1, `Tangent chain ticked: builds, closed, one body (${s.bad.join(' ')})`);
  ok(ib && ib.method === 'chain' && ib.faces.length >= 3, 'the chain: ' + (ib && ib.faces.join(', ')));
  ok(s.vol > b0.vol && rel(s.vol - b0.vol, ib.area * 0.6, 0.15), `mass grows: +${(s.vol - b0.vol).toFixed(3)} mm3 against area ${ib.area.toFixed(2)} x 0.6`);
  const spread = await pc(() => { const P = window.partcraft.regen.mesh.positions; let w = 0, c = 0; for (let i = 0; i < P.length; i += 3) { if (P[i + 1] > 20.4) w++; if (P[i] > 40.4) c++; } return { onWall: w, onNext: c }; });
  ok(spread.onWall > 20 && spread.onNext > 20, `lettering stands on the wall (${spread.onWall} vertices) and on the next wall (${spread.onNext})`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  await shot('mw364-3-box-corner-chain');
  await select(1, 'cut'); s = await state1();
  ok(!s.bad.length && s.closed && s.vol < b0.vol, `Cut: mass goes down (${(s.vol - b0.vol).toFixed(3)} mm3), closed`);
  ok(!h.problems.filter((p) => !/429/.test(p)).length, 'no console or page errors' + (h.problems.length ? ': ' + h.problems.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
