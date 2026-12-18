#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-emboss-free.mjs — MW.944 on the page as it ships: https://getcadcraft.com/lab/partcraft (the default mesh kernel).
 * An ellipsoid and a text sketch: a real click on the curved face, Features > More > Emboss (the clicked point is kept, Wrap, Raised 1: heights,
 * stretch line, closed); Mode Cut (engraved); the words changed in the sketch panel (the emboss follows); a click on an ellipsoid with no
 * room (letters too large) refused in words.
 *   tools/gpu-remote/run.sh --session mw944 --lab -- tools/partcraft-test/browser-emboss-free.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw944/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
// the classic toolbar layout (the Features > More menu), the page opened again so it takes
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-workspace', 'standard'); localStorage.removeItem('cc-workspace-app'); localStorage.setItem('cc-hint-closed:partcraft', '1'); } catch { /* no storage */ } });
await h.open();
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const state1 = () => pc(() => {
  const p = window.partcraft, I = p.regen.mesh?.indices, e = new Map();
  let closed = !!I;
  for (let i = 0; I && i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } }
  return { vol: p.regen.stats.volume, closed, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + (r.message || '')) };
});
const feat = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.at(-1))));
const props = () => page.textContent('[data-props]');
// the distance of every corner of the named emboss faces from the face as it was before the Emboss
const heights = (suffix) => pc(async (suffix) => {
  const F = await import('/assets/apps/partcraft/dev/emboss-free.js');
  const p = window.partcraft, R = p.regen, m = R.mesh, id = p.part.features.at(-1).id, B = window.__base;
  const S = F.faceSurface(B.verts, B.tris), seen = new Set();
  let lo = Infinity, hi = -Infinity;
  for (let ti = 0; ti < m.indices.length / 3; ti++) {
    if (R.faces[m.triFace[ti]]?.name !== id + suffix) continue;
    for (let k = 0; k < 3; k++) { const v = m.indices[ti * 3 + k]; if (seen.has(v)) continue; seen.add(v); const d = F.nearestSpot(S, [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]]).dist; lo = Math.min(lo, d); hi = Math.max(hi, d); }
  }
  return { lo, hi, n: seen.size };
}, suffix);

try {
  console.log('\n== MW.944 emboss on a free-form face');
  const mk = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'), TF = await import('/assets/apps/partcraft/dev/text-font.js');
    const part = P.newPart('Free');
    P.addFeature(part, 'shape', { kind: 'ellipsoid' });
    const s = S.newSketch(); TF.addText(s, { text: 'LOGO', font: 'sans', size: 3, align: 'center', angle: 0, x: 0, y: 0 }, await TF.loadFont('sans', false, false));
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
    return { json: P.toJSON(part), sk: sk.id };
  });
  await pc((t) => window.partcraft.openText(t, 'free.partcraft.json'), mk.json); await settle();
  const base = await state1();
  await pc(() => { const R = window.partcraft.regen, m = R.mesh, verts = [], tris = []; for (let q = 0; q < m.positions.length; q += 3) verts.push([m.positions[q], m.positions[q + 1], m.positions[q + 2]]); for (let t = 0; t < m.indices.length / 3; t++) tris.push([m.indices[t * 3], m.indices[t * 3 + 1], m.indices[t * 3 + 2]]); window.__base = { verts, tris }; });
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(500);
  const [x, y] = await pc(() => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(0.4, 0.7, 10).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; });
  await page.mouse.move(x, y); await page.waitForTimeout(150); await page.mouse.click(x, y); await page.waitForTimeout(300);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, type: k.info?.type, point: k.point } : null; });
  ok(pk && pk.kind === 'face' && pk.type === 'other', 'a real click picks the curved face: ' + JSON.stringify(pk));
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="emboss"]'); await settle();
  let e = await feat(), s = await state1();
  ok(e.type === 'emboss' && e.method === 'wrap' && e.sketch === mk.sk && Array.isArray(e.spot) && Math.hypot(e.spot[0] - 0.4, e.spot[1] - 0.7) < 0.3, 'Emboss: Wrap, the clicked point kept: ' + JSON.stringify(e.spot));
  ok(!s.bad.length && s.closed && s.vol > base.vol, `raised 1 mm builds, closed, +${(s.vol - base.vol).toFixed(2)} mm3 ${s.bad.join(' ')}`);
  const txt = await props();
  ok(/largest stretch [\d.]+ %/.test(txt) && /free-form face/.test(txt), 'the panel says: ' + txt.match(/f\d+\.side: [^%]*%/)?.[0]);
  ok(!/Tangent chain/.test(txt), 'no Tangent chain tick on a free-form face');
  ok(/Angle about the point/.test(txt) && /Shift up the face/.test(txt) && !/round the axis/.test(txt), 'Angle and Shift are worded for the picked point');
  let hs = await heights('.top:0');
  ok(hs.n > 50 && hs.lo > 0.95 && hs.hi < 1.05, `letter tops ${hs.lo.toFixed(4)} to ${hs.hi.toFixed(4)} mm above the face (${hs.n} corners)`);
  const added = s.vol - base.vol;
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw944-1-raised');
  // Cut
  await page.locator('[data-props] select').nth(1).selectOption('cut'); await settle();
  e = await feat(); s = await state1(); hs = await heights('.floor:0');
  const lost = base.vol - s.vol;
  ok(e.mode === 'cut' && !s.bad.length && s.closed && lost > 0 && Math.abs((lost + added) / 2 / added - 1) < 0.25, `engraved, closed: -${lost.toFixed(2)} mm3 (raised +${added.toFixed(2)})`);
  ok(hs.n > 50 && hs.lo > 0.95 && hs.hi < 1.05, `floor ${hs.lo.toFixed(4)} to ${hs.hi.toFixed(4)} mm below the face`);
  await shot('mw944-2-cut');
  // the words changed in the sketch panel
  await page.locator('[data-props] select').nth(1).selectOption('raised'); await settle();
  await pc((id) => window.partcraft.editSketch(id), mk.sk); await page.waitForFunction(() => window.partcraft.mode === 'sketch'); await page.waitForTimeout(600);
  const box = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  const at = await pc(() => { const w = window.partcraft, t = w.editor.sk.texts[0]; return w.editor.toScreen([t.x + t.loops[0][0], t.y + t.loops[0][1]]); });
  await page.mouse.click(box.x + at[0], box.y + at[1]);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1, null, { timeout: 8000 });
  await page.locator('[data-text-words]').fill('LOGO 22'); await page.locator('[data-text-words]').dispatchEvent('change'); await page.waitForTimeout(400);
  await pc(() => window.partcraft.exitSketch()); await settle();
  s = await state1();
  ok(!s.bad.length && s.closed && s.vol - base.vol > added * 1.15, `the words changed to LOGO 22: the emboss follows, +${(s.vol - base.vol).toFixed(2)} mm3 ${s.bad.join(' ')}`);
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot('mw944-3-new-words');
  // Emboss with nothing picked, then the face clicked while picking: that click's point is kept
  await pc((t) => window.partcraft.openText(t, 'free.partcraft.json'), mk.json); await settle();
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(500);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="emboss"]'); await settle();
  const [x2, y2] = await pc(() => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(-1, -0.5, 10).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; });
  await page.mouse.move(x2, y2); await page.waitForTimeout(200); await page.mouse.click(x2, y2); await settle();
  await page.click('.pc-tools [data-cmd="pick-done"]'); await settle();   // Done picking: the Emboss builds
  e = await feat(); s = await state1();
  ok(e.faces.length === 1 && e.method === 'wrap' && Array.isArray(e.spot) && Math.hypot(e.spot[0] + 1, e.spot[1] + 0.5) < 0.6 && !s.bad.length && s.closed && s.vol > base.vol, 'a face clicked while picking: Wrap, the point kept, built: ' + JSON.stringify(e.spot) + ' ' + s.bad.join(' '));
  // too large: refused in words
  await pc((id) => window.partcraft.editSketch(id), mk.sk); await page.waitForFunction(() => window.partcraft.mode === 'sketch'); await page.waitForTimeout(600);
  const at2 = await pc(() => { const w = window.partcraft, t = w.editor.sk.texts[0]; return w.editor.toScreen([t.x + t.loops[0][0], t.y + t.loops[0][1]]); });
  await page.mouse.click(box.x + at2[0], box.y + at2[1]);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1, null, { timeout: 8000 });
  await page.locator('[data-text-field="size"]').fill('20'); await page.locator('[data-text-field="size"]').dispatchEvent('change'); await page.waitForTimeout(500);
  await pc(() => window.partcraft.exitSketch()); await settle();
  s = await state1();
  ok(s.bad.length === 1 && /face f\d+\.side/.test(s.bad[0]) && Math.abs(s.vol - base.vol) < 1e-6, 'letters 20 mm high are refused in words, the shape unchanged: ' + s.bad[0]);
  // a spline turned round an axis (a vase): its side is a face of its own and takes the letters
  const vase = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'), TF = await import('/assets/apps/partcraft/dev/text-font.js');
    const part = P.newPart('Vase'), q = S.newSketch();
    S.addLine(q, [0, 0], [15, 0]); S.addSpline(q, [[15, 0], [20, 12], [20, 24], [15, 36]]); S.addLine(q, [15, 36], [0, 36]); S.addLine(q, [0, 36], [0, 0]); S.addLine(q, [0, -5], [0, 40], { construction: true });
    const profile = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: q });
    P.addFeature(part, 'revolve', { sketch: profile.id, angle: 360 });
    const s = S.newSketch(); TF.addText(s, { text: 'LOGO', font: 'sans', size: 3, align: 'center', angle: 0, x: 0, y: 0 }, await TF.loadFont('sans', false, false));
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'vase.partcraft.json'), vase); await settle();
  const vbase = await state1();
  const vfaces = await pc(() => window.partcraft.regen.faces.map((f) => f.type + ' ' + Math.round(f.area)));
  ok(vfaces.length === 3 && vfaces.filter((x) => x.startsWith('other')).length === 1 && vfaces.filter((x) => x === 'plane 707' || x === 'plane 706').length === 2, 'vase: the spline side and two round ends: ' + vfaces.join(', '));
  await pc(() => { const R = window.partcraft.regen, m = R.mesh, side = R.faces.findIndex((f) => f.type === 'other'), verts = [], tris = []; for (let q = 0; q < m.positions.length; q += 3) verts.push([m.positions[q], m.positions[q + 1], m.positions[q + 2]]); for (let t = 0; t < m.indices.length / 3; t++) if (m.triFace[t] === side) tris.push([m.indices[t * 3], m.indices[t * 3 + 1], m.indices[t * 3 + 2]]); window.__base = { verts, tris }; });
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  const [x3, y3] = await pc(() => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(0.4, 18.7, 20.6).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; });
  await page.mouse.move(x3, y3); await page.waitForTimeout(150); await page.mouse.click(x3, y3); await page.waitForTimeout(300);
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="emboss"]'); await settle();
  e = await feat(); s = await state1(); hs = await heights('.top:0');
  ok(e.method === 'wrap' && Array.isArray(e.spot) && !s.bad.length && s.closed && s.vol > vbase.vol, `vase: a click on the side, Emboss builds, +${(s.vol - vbase.vol).toFixed(2)} mm3 ${JSON.stringify(e.spot)} ${s.bad.join(' ')}`);
  ok(hs.n > 50 && hs.lo > 0.95 && hs.hi < 1.05, `vase letter tops ${hs.lo.toFixed(4)} to ${hs.hi.toFixed(4)} mm above the face`);
  await shot('mw944-4-vase');
  ok(!h.problems.length, 'no console errors ' + h.problems.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
