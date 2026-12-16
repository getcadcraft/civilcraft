#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-splitface.mjs — 0.15 MW.820 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 *  1. Box 60 x 40 x 10, a real click on the top, Features > More > Split face: two faces of 30 x 40, 24000 mm³, one body; each half picks.
 *  2. A swatch on one half: only that half changes color.
 *  3. Sketch on one half. Move face and Offset face on one half: refused in words.
 *  4. A sketched line at an angle as the cutter: two pieces adding up to the top. A side face picked as the cutter.
 *  5. A cutter that misses and a curved face: refused in words.
 *  6. A wider box: the split follows; Undo; save and open; Exact Solids on; the help topic.
 *   PC_EXACT=0 node tools/partcraft-test/browser-splitface.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw820/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices, P = p.regen.mesh?.positions;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  let lo = 1e9, hi = -1e9; if (P) for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
  return { vol: s?.volume, closed, high: hi - lo, ymax: hi, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), faces: p.regen.faces.map((f) => ({ name: f.name, type: f.type, n: f.n, at: f.at })) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i) || null)), id);
const menu = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${cmd}"]`); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const newPart = async () => { await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const faceAt = (name) => pc((n) => { const fc = window.partcraft.regen.faces.find((x) => x.name === n); return fc ? { at: fc.at, n: fc.n } : null; }, name);
const click = async (w) => { const [px, py] = await toPage(w); await page.mouse.move(px, py); await page.waitForTimeout(150); await page.mouse.click(px, py); await page.waitForTimeout(250); };
const iso = async () => { await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300); };
const props = async () => (await page.textContent('[data-props]')).replace(/\s+/g, ' ');
const addShape = (p) => pc(async (q) => { const P = await import('/assets/apps/partcraft/dev/part.js'); let f; window.partcraft.host.commit('Shape', () => { f = P.addFeature(window.partcraft.part, 'shape', q); }); return f.id; }, p);
const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };
const pick = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); await settle(); };
const redo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await settle(); };
const addBox = async () => { const id = await addShape({ kind: 'box', length: 60, width: 40, height: 10 }); await settle(); await iso(); return id; };
const tops = async () => (await state1()).faces.filter((x) => x.type === 'plane' && x.n && x.n[1] > 0.999);
const areas = () => pc(() => window.partcraft.regen.faces.filter((x) => x.type === 'plane' && x.n[1] > 0.999).map((x) => +x.area.toFixed(4)));
const picked = () => pc(() => window.partcraft.pick?.kind === 'face' ? window.partcraft.regen.faces[window.partcraft.pick.face]?.name : null);
const escape = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Escape'); await settle(); };
const statusText = async () => (await page.textContent('[data-status]').catch(() => '')) || '';
const cutter = async (v) => { await page.locator('[data-splitface-cutter]').selectOption(v); await settle(); };

try {
  console.log('\n== MW.820 split face');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Split face'), 'the Features > More menu lists Split face');
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. box, click the top, Split face
  const B = await addBox();
  let s = await state1();
  ok(near(s.vol, 24000, 1e-6), 'the box is 60 x 40 x 10: 24000 mm³');
  const n0 = s.faces.length, top0 = await faceAt(B + '.end');
  await click(top0.at); await menu('splitface');
  const SF = await idAt(-1); let f = await feat(SF);
  ok(f?.type === 'splitface' && f.faces.length === 1 && f.faces[0].name === B + '.end' && f.tool.name === 'right', 'Split face takes the picked top face, cut by the Right plane: ' + JSON.stringify(f));
  s = await state1();
  const two = await areas();
  ok(!s.bad.length && s.closed && near(s.vol, 24000, 0.01) && s.faces.length === n0 + 1, `volume ${s.vol.toFixed(3)} (24000), closed, one face more (${n0} to ${s.faces.length}) ${s.bad.join()}`);
  ok(two.length === 2 && two.every((a) => near(a, 1200, 0.01)), 'the top is two faces of 30 x 40: ' + two);
  const bodies = await pc(() => window.partcraft.regen.bodies?.length ?? 1);
  ok(bodies === 1, 'still one body: ' + bodies);
  const pr = await props();
  ok(/Cut with/.test(pr) && /1200 mm²/.test(pr), 'Properties show Cut with and the two areas: ' + (pr.match(/[^.]*1200 mm²[^.]*\./) || [''])[0]);
  await shot('mw820-1-split');
  await escape(); await iso();
  const A = await faceAt(B + '.end'), N = await faceAt(SF + '.flat:1');
  await click(N.at); const p1 = await picked();
  const head = (await props()).slice(0, 200);
  await click(A.at); const p2 = await picked();
  ok(p1 === SF + '.flat:1' && p2 === B + '.end', `each half picks as its own face: ${p1}, ${p2}`);
  ok(/new half 1/.test(head), 'the new half is named in words: ' + head);

  // 2. color one half
  await click(N.at);
  await page.click('[data-face-color] [data-face-swatch]'); await settle();
  const col = await pc(async () => { const F = await import('/assets/apps/partcraft/dev/face-colors.js'); const g = window.partcraft.regen; const m = F.matchFaces(window.partcraft.part.faceColors, g.faces); return { list: window.partcraft.part.faceColors, on: m.of.flatMap((c, i) => (c ? [g.faces[i].name] : [])) }; });
  ok(col.list?.length === 1 && col.on.length === 1 && col.on[0] === SF + '.flat:1', 'only that half is colored: ' + JSON.stringify(col));
  await escape(); await iso(); await shot('mw820-2-color');

  // 3. a sketch on one half
  await click(N.at);
  const before = await pc(() => window.partcraft.part.features.length);
  await page.click('.pc-tools [data-cmd="sketch"]'); await page.waitForTimeout(600); await settle();
  const sk = await pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features[window.partcraft.part.features.length - 1])));
  const fy = await pc((id) => window.partcraft.regen.frames.get(id)?.o?.[1], sk.id);
  ok(sk.type === 'sketch' && (await pc(() => window.partcraft.part.features.length)) === before + 1 && near(fy, N.at[1], 1e-4) && sk.plane.kind === 'face' && sk.plane.feature === SF, `Sketch on the new half sits on the face (y = ${fy}): ${JSON.stringify(sk.plane)}`);
  await shot('mw820-3-sketch');
  await newPart();
  const B2 = await addBox();
  await click((await faceAt(B2 + '.end')).at); await menu('splitface');
  const S2 = await idAt(-1); await escape(); await iso();
  for (const [cmd, half] of [['moveface', S2 + '.flat:1'], ['moveface', B2 + '.end'], ['offsetface', S2 + '.flat:1']]) {
    await escape(); await iso();
    await click((await faceAt(half)).at); await menu(cmd);
    const id = await idAt(-1); const x = await feat(id); s = await state1();
    ok(x.type === cmd && x.faces[0]?.name === half && s.bad.some((m) => m.startsWith(id + ':error') && /same plane/.test(m)) && near(s.vol, 24000, 0.01), `${cmd} on ${half} is refused in words: ${s.bad.join(' | ')}`);
    await shot('mw820-3-' + cmd);
    await undo();
  }

  // 4. a sketched line at an angle
  await newPart();
  const B4 = await addBox();
  const K4 = await pc(async (b) => { const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'); let id; window.partcraft.host.commit('Line', () => { const g = P.addFeature(window.partcraft.part, 'sketch', { plane: { kind: 'face', feature: b, face: 'end' } }); S.addLine(g.sketch, S.addPoint(g.sketch, -20, -25), S.addPoint(g.sketch, 15, 25)); id = g.id; }); return id; }, B4);
  await settle(); await escape(); await iso();
  await click((await faceAt(B4 + '.end')).at); await menu('splitface');
  const S4 = await idAt(-1);
  await cutter('sketch:' + K4);
  f = await feat(S4); s = await state1(); let a = await areas();
  ok(f.tool.kind === 'sketch' && f.sketch === K4 && !s.bad.length && a.length === 2 && near(a[0] + a[1], 2400, 0.01) && near(s.vol, 24000, 0.01), `the slanted line: ${a} add up to ${a[0] + a[1]} (2400) ${s.bad.join()}`);
  await escape(); await iso(); await shot('mw820-4-line');

  // a face as the cutter: the button, then a real click on a side wall
  await pick(S4);
  await page.click('[data-splitface-pick]'); await settle(); await iso();
  const wall = (await state1()).faces.find((x) => x.type === 'plane' && x.n[0] > 0.999);
  await click(wall.at);
  f = await feat(S4);
  ok(f.tool.kind === 'face' && f.tool.face.name === wall.name && !f.sketch, 'the clicked wall is the cutter: ' + JSON.stringify(f.tool));
  await escape();   // the face-picking mode stays open after the cutter is clicked (the step shows rolled back); Esc ends it and the step builds
  s = await state1();
  ok(s.bad.some((m) => /does not cross/.test(m)), 'and its plane only touches the edge of the top, refused in words: ' + s.bad.join(' | '));

  // 5. refusals
  await pick(S4); await cutter('base:top');
  s = await state1();
  ok(s.bad.some((m) => /does not cross/.test(m)) && (await areas()).length === 1 && near(s.vol, 24000, 0.01), 'a cutter that misses is refused in words, the part is as before: ' + s.bad.join(' | '));
  await shot('mw820-5-miss');
  await newPart();
  const C = await addShape({ kind: 'cylinder', diameter: 20, height: 10 }); await settle(); await iso();
  const side = await faceAt(C + '.side'); await click([side.at[0] + 7.07, side.at[1], side.at[2] + 7.07]); await menu('splitface');
  const SC = await idAt(-1); f = await feat(SC);
  await escape();
  ok(f.type === 'splitface' && f.faces.length === 0, 'a round wall is not taken: ' + JSON.stringify(f.faces));
  await pick(SC); await page.click('[data-props] button:has-text("Pick faces")'); await settle(); await iso();
  await click([side.at[0] + 7.07, side.at[1], side.at[2] + 7.07]);
  const said = await statusText();
  ok(/not flat/.test(said) && (await feat(SC)).faces.length === 0, 'clicking it while picking says why: ' + said);
  await escape();

  // 6. a wider box, undo, save and open
  await newPart();
  const B6 = await addBox();
  await click((await faceAt(B6 + '.end')).at); await menu('splitface');
  const S6 = await idAt(-1); await escape();
  await pick(B6); await setField(B6 + '.length', 90);
  s = await state1(); a = await areas();
  ok(!s.bad.length && a.length === 2 && a.every((x) => near(x, 1800, 0.01)) && near(s.vol, 36000, 0.01), 'length 90: the split follows, two of 45 x 40: ' + a);
  await undo(); a = await areas();
  ok(a.length === 2 && a.every((x) => near(x, 1200, 0.01)), 'Ctrl+Z: 30 x 40 again: ' + a);
  await undo(); a = await areas();
  ok(a.length === 1 && near(a[0], 2400, 0.01), 'Ctrl+Z again: the split is gone: ' + a);
  await redo(); a = await areas();
  ok(a.length === 2, 'Redo: back');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const ver = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).VERSION);
  const file = JSON.parse(saved);
  ok(file.version === 117 && ver >= 117 && file.features.some((x) => x.type === 'splitface'), `saved as file version ${file.version} with the Split face`);
  await newPart();
  await pc((t) => window.partcraft.openText(t, 'sf.partcraft.json'), saved); await settle();
  s = await state1();
  const names = (await tops()).map((x) => x.name).sort();
  ok(!s.bad.length && names.join() === [B6 + '.end', S6 + '.flat:1'].sort().join(), 'reopened: both face names kept: ' + names);

  // the help topic is in the compiled help
  const help = await pc(async () => { const r = await fetch('/assets/apps/partcraft/dev/help/help.en.js', { cache: 'no-store' }); return (await r.text()).includes('split-face'); });
  ok(help, 'the help index lists the Split face topic');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));

  // Exact Solids on: the part is built by the default kernel and the page says why
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await page.waitForFunction(() => window.partcraft, null, { timeout: 60000 });
  await pc((t) => window.partcraft.openText(t, 'sf.partcraft.json'), saved);
  await page.waitForFunction(() => window.partcraft.regen?.krn, null, { timeout: 90000 }).catch(() => {});
  await settle();
  const r7 = await pc(() => { const g = window.partcraft.regen; return { krn: g.krn ? { engine: g.krn.engine, why: g.krn.fallback?.why } : null, vol: g.stats?.volume, faces: g.faces?.length, bad: [...g.results].filter(([, x]) => x.status !== 'ok').map(([, x]) => x.status + ':' + x.message), warn: [...g.results].map(([, x]) => x.warning || '').filter(Boolean), said: document.querySelector('[data-status]')?.textContent }; });
  ok(r7.krn && r7.krn.why === 'feature_type', 'Exact Solids on: the add-on hands the part to the default kernel: ' + JSON.stringify(r7.krn));
  ok(!r7.bad.length && near(r7.vol, 24000, 0.01) && r7.faces === 7, `the part still builds with 7 faces: ${r7.vol}, ${r7.faces}`);
  ok(/exact kernel did not build this/i.test(r7.warn.join(' ') + r7.said), 'and says so: ' + (r7.warn[0] || r7.said));
  await shot('mw820-6-exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete p.on?.['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
} catch (e) { await h.failed(e); }
await h.finish();
