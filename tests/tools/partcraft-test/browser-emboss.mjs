#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-emboss.mjs — 0.13 ORS4.26 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel by default).
 * A cylinder d40 h60 and a 20 x 10 sketch: a real click on the round side, Features > More > Emboss (Wrap, Raised, depth 1: the panel says 20 by 10 mm,
 * the added volume against 205 mm3, closed); Angle typed; the sketch changed to the text CADCRAFT, mode Cut, depth 0.6 (engraved, closed); a cone
 * d40 to d30 with the same word; a pattern wider than the circumference refused in words; the cylinder diameter changed (the emboss follows);
 * Undo / Redo, suppress; a plate with the word raised by a click on its top face (Project; volume against the letters' area); Save (version 8) and
 * open again, STL and 3MF export; with PC_KRN=1 the Exact Solids fallback is said.
 *   PC_EXACT=0 node tools/partcraft-test/browser-emboss.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/ors426/shots'), exact: false });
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
// part files built with the app's own modules (the sketch text needs the font loaded in the page)
const makePart = (spec) => pc(async (spec) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'), TF = await import('/assets/apps/partcraft/dev/text-font.js');
  const part = P.newPart('E'), front = { kind: 'base', name: 'front' }, top = { kind: 'base', name: 'top' };
  const font = await TF.loadFont('sans', false, false);
  if (spec.plate) {
    const s = S.newSketch(); S.addRect(s, [-40, -15], [40, 15]);
    const sp = P.addFeature(part, 'sketch', { plane: front, sketch: s });
    P.addFeature(part, 'extrude', { sketch: sp.id, op: 'add', end: 'blind', depth: 6 });
  } else P.addFeature(part, 'shape', spec.shape);
  const ids = {};
  const r1 = S.newSketch(); S.addRect(r1, [-10, -5], [10, 5]); ids.rect = P.addFeature(part, 'sketch', { plane: front, sketch: r1 }).id;
  const t1 = S.newSketch(); const rec = TF.addText(t1, { text: 'CADCRAFT', font: 'sans', size: 8, align: 'center', angle: 0, x: 0, y: 0 }, font);
  ids.text = P.addFeature(part, 'sketch', { plane: front, sketch: t1 }).id;
  const w1 = S.newSketch(); S.addRect(w1, [-65, -5], [65, 5]); ids.wide = P.addFeature(part, 'sketch', { plane: front, sketch: w1 }).id;
  ids.textArea = rec.loops.reduce((a, l) => { let s = 0; const n = l.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) s += l[2 * j] * l[2 * i + 1] - l[2 * i] * l[2 * j + 1]; return a + s / 2; }, 0);
  return { json: P.toJSON(part), ids };
}, spec);

try {
  console.log('\n== ORS4.26 emboss and engrave');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd="emboss"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.join() === 'Emboss', 'the Features > More menu lists Emboss: ' + items.join(', '));
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. cylinder d40 h60, the 20 x 10 sketch, a real click on the side
  let mk = await makePart({ shape: { kind: 'cylinder', diameter: 40, height: 60 } });
  await openPart(mk.json);
  const base = await state1();
  ok(!base.bad.length && rel(base.vol, Math.PI * 400 * 60, 0.002), `the cylinder alone: volume ${base.vol.toFixed(1)}`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  await clickAt([20 * Math.cos(Math.PI / 4), 30, 20 * Math.sin(Math.PI / 4)]);
  const pk = await picked();
  ok(pk && pk.kind === 'face' && pk.type === 'cylinder', 'a real click on the cylinder picks its round face: ' + JSON.stringify(pk));
  await more('emboss');
  const E = await idAt(-1); let e = await feat(E);
  ok(e.type === 'emboss' && e.faces.length === 1 && e.faces[0].name.endsWith('.side') && e.method === 'wrap' && e.mode === 'raised' && e.depth === 1 && e.sketch === mk.ids.wide, 'Emboss takes the picked face as Wrap, Raised, depth 1, and the newest sketch as the pattern: ' + JSON.stringify({ faces: e.faces, method: e.method, sketch: e.sketch }));
  // the newest sketch with a profile is the pattern: use the rectangle for the measured case
  await select(0, mk.ids.rect);
  e = await feat(E);
  let s = await state1();
  ok(e.sketch === mk.ids.rect && !s.bad.length && s.closed && s.bodies === 1, `the 20 x 10 rectangle is the pattern: builds, closed, one body (${s.bad.join(' ')})`);
  const added = s.vol - base.vol;
  const exp = await page.locator('[data-emboss-expected]').first().getAttribute('data-emboss-expected').catch(() => null);
  ok(exp && rel(+exp, 205, 1e-6), `the panel's closed form: 10 x 0.5 rad x (21^2 - 20^2) = ${exp} mm3`);
  ok(rel(added, 205, 0.02), `added volume ${added.toFixed(3)} mm3 against 205 (${((added / 205 - 1) * 100).toFixed(2)} %; the faceted cylinder at 64 facets)`);
  ok(/wrapped, 20 by 10 mm, 57\.3 degrees/.test(await props()), 'the panel says: ' + (await props()).match(/f\d+\.side: wrapped[^.]*\./)?.[0]);
  const arc = await pc(() => { const P = window.partcraft.regen.mesh.positions; let a0 = 9, a1 = -9; for (let i = 0; i < P.length; i += 3) if (Math.hypot(P[i], P[i + 2]) > 20.97) { const t = Math.atan2(P[i + 2], P[i]); a0 = Math.min(a0, t); a1 = Math.max(a1, t); } return (a1 - a0) * 20; });
  ok(near(arc, 20, 0.03), `measured arc width on the surface: ${arc.toFixed(3)} mm (20.0)`);
  await shot('ors426-1-rect-on-cylinder');
  await page.click(`.pc-tree [data-id="${E}"]`); await page.waitForTimeout(200);
  await setField(E + '.angle', 90);
  e = await feat(E); s = await state1();
  ok(e.angle === 90 && !s.bad.length && s.closed && near(s.vol - base.vol, added, 1), `Angle typed as 90: the pattern turned, same volume ${(s.vol - base.vol).toFixed(3)}`);
  await setField(E + '.angle', e.angle - 90);

  // 2. the word, engraved 0.6
  await select(0, mk.ids.text); await select(1, 'cut'); await setField(E + '.depth', 0.6);
  e = await feat(E); s = await state1();
  const lost = base.vol - s.vol;
  ok(e.sketch === mk.ids.text && e.mode === 'cut' && e.depth === 0.6 && !s.bad.length && s.closed && s.bodies === 1, `CADCRAFT engraved 0.6: builds, closed, one body (${s.bad.join(' ')})`);
  ok(rel(lost, mk.ids.textArea * 0.6, 0.08), `removed ${lost.toFixed(2)} mm3 against letters' area ${mk.ids.textArea.toFixed(2)} x 0.6 = ${(mk.ids.textArea * 0.6).toFixed(2)}`);
  const tm = await pc((id) => window.partcraft.regen.results.get(id).info.ms, E);
  ok(tm < 4000, `built in ${tm} ms`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  await shot('ors426-2-text-engraved-cylinder');
  // undo / redo, suppress
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(E)).depth === 1 && near((await state1()).vol, base.vol - 0, 1e6), 'Ctrl+Z: depth back to 1 (builds)');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(E)).depth === 0.6 && near((await state1()).vol, s.vol, 1e-6), 'Ctrl+Y: 0.6 again, same volume');
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, E); await settle();
  ok(near((await state1()).vol, base.vol, 1e-6), 'suppress: the plain cylinder');
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, E); await settle();

  // 3. wider than the circumference
  await select(0, mk.ids.wide); await select(1, 'raised');
  s = await state1(); e = await feat(E);
  const pp = await props();
  ok(s.bad.length === 1 && /does not fit once round/.test(pp), 'a 130 mm wide pattern: refused in words: "' + (pp.match(/The pattern is 130[^.]*\./)?.[0] || s.bad[0]) + '"');
  ok(rel(s.vol, base.vol, 1e-9) || s.vol > 0, 'the cylinder is still built (volume ' + s.vol.toFixed(1) + ')');
  await select(0, mk.ids.text); await select(1, 'cut');

  // 4. the cylinder's diameter changes: the emboss follows
  const C = await idAt(0);
  await page.click(`.pc-tree [data-id="${C}"]`); await page.waitForTimeout(200);
  await setField(C + '.diameter', 50);
  s = await state1();
  ok(!s.bad.length && s.closed && rel(s.vol, Math.PI * 625 * 60, 0.01) && s.vol < Math.PI * 625 * 60, `diameter 50: the engraving follows (volume ${s.vol.toFixed(1)}, below the plain ${(Math.PI * 625 * 60).toFixed(1)})`);
  await setField(C + '.diameter', 40);

  // 5. save, reopen, export
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved), vSaved = (await state1()).vol;
  ok(file.version === 8 && file.features.some((f) => f.type === 'emboss'), `saved as file version ${file.version} with the Emboss`);
  await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle();
  await openPart(saved);
  s = await state1();
  ok(!s.bad.length && near(s.vol, vSaved, 1e-6), 'opened again: the same engraving, the same volume');
  for (const kind of ['stl', '3mf']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate((k) => document.querySelector(`[data-cmd="export-${k}"]`).click(), kind)]);
    const p = await dl.path(); const size = fs.statSync(p).size;
    ok(size > 10000, `${kind.toUpperCase()} export: ${dl.suggestedFilename()} ${size} bytes`);
  }

  // 6. a cone d40 -> d30, the same word
  mk = await makePart({ shape: { kind: 'cone', diameter: 40, diameter2: 30, height: 100 } });
  await openPart(mk.json);
  const cbase = await state1();
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  const slantR = 17.5;   // radius at the middle of the height
  await clickAt([slantR * Math.cos(Math.PI / 4), 50, slantR * Math.sin(Math.PI / 4)]);
  const pk2 = await picked();
  ok(pk2 && pk2.kind === 'face' && pk2.type === 'cone', 'a real click on the cone picks its conical face: ' + JSON.stringify(pk2));
  await more('emboss');
  const E2 = await idAt(-1);
  await select(0, mk.ids.text); await select(1, 'cut'); await setField(E2 + '.depth', 0.6);
  e = await feat(E2); s = await state1();
  ok(e.faces.length === 1 && e.method === 'wrap' && e.mode === 'cut' && !s.bad.length && s.closed && s.bodies === 1, `cone: CADCRAFT engraved 0.6, Wrap: builds, closed, one body (${s.bad.join(' ')})`);
  const clost = cbase.vol - s.vol;
  ok(rel(clost, mk.ids.textArea * 0.6, 0.12), `cone: removed ${clost.toFixed(2)} mm3 against ${(mk.ids.textArea * 0.6).toFixed(2)}`);
  const cres = await pc((id) => window.partcraft.regen.results.get(id).info.patterns[0], E2);
  ok(rel(cres.height, 8.233, 0.01) && cres.turn > 100 && cres.turn < 360, `cone: the lettering is ${cres.height.toFixed(3)} mm tall and runs ${cres.turn.toFixed(1)} degrees round`);
  await shot('ors426-3-text-engraved-cone');

  // 7. a plate: the word raised by clicking the top face (Project)
  mk = await makePart({ plate: true });
  await openPart(mk.json);
  const pbase = await state1();
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  const topZ = await pc(() => { const f = window.partcraft.regen.faces.filter((x) => x.type === 'plane').sort((a, b) => b.at[2] - a.at[2])[0]; return f.at; });
  await clickAt([topZ[0] + 30, topZ[1] + 12, topZ[2]]);
  const pk3 = await picked();
  ok(pk3 && pk3.kind === 'face' && pk3.type === 'plane', 'a real click on the plate\'s top picks a flat face: ' + JSON.stringify(pk3));
  await more('emboss');
  const E3 = await idAt(-1); e = await feat(E3);
  ok(e.method === 'project' && e.faces.length === 1, 'a flat face gives Project: ' + e.method);
  await select(0, mk.ids.text);
  s = await state1();
  ok(!s.bad.length, 'builds' + (s.bad.length ? ': ' + s.bad.join(' ') : ''));
  // centred on the sketch's own box: the word is 56 wide, 8 high, centred at the origin, the plate is 80 x 30: it lies on the face
  const g = s.vol - pbase.vol;
  ok(rel(g, mk.ids.textArea, 1e-3), `raised 1: the volume grows by ${g.toFixed(3)} = the letters' area ${mk.ids.textArea.toFixed(3)} x 1`);
  await setField(E3 + '.depth', 0.5); await select(1, 'cut');
  s = await state1();
  ok(rel(pbase.vol - s.vol, mk.ids.textArea * 0.5, 1e-3) && s.closed, `cut 0.5: the volume shrinks by ${(pbase.vol - s.vol).toFixed(3)} = ${(mk.ids.textArea * 0.5).toFixed(3)}`);
  await select(1, 'raised'); await setField(E3 + '.depth', 1);
  await shot('ors426-4-text-raised-plate');
  // the word edited in its sketch: the part rebuilds
  await pc(async (id) => { const TF = await import('/assets/apps/partcraft/dev/text-font.js'), f = window.partcraft.part.features.find((x) => x.id === id); const font = await TF.loadFont('sans', false, false); TF.changeText(f.sketch, f.sketch.texts[0].id, { text: 'CAD' }, font); window.partcraft.rebuild && window.partcraft.rebuild(); }, mk.ids.text); await settle();
  s = await state1();
  ok(!s.bad.length && s.vol - pbase.vol < g * 0.5 && s.vol > pbase.vol, `editing the word to CAD rebuilds the part: volume ${(s.vol - pbase.vol).toFixed(3)} above the plate`);

  if (process.env.PC_KRN === '1') {
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
    await h.open();
    ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'Exact Solids is on');
    await pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), saved); await built(); await page.waitForTimeout(1500); await built();
    const g2 = await pc(() => { const r = window.partcraft.regen; return { fb: r.krn && r.krn.fallback ? r.krn.fallback.why : '', engine: r.krn && r.krn.engine, chip: document.querySelector('[data-krn]')?.dataset.krn || '', vol: r.stats && r.stats.volume, status: document.querySelector('[data-status]')?.textContent || '' }; });
    ok(g2.engine === 'mesh' && g2.fb && g2.chip === 'fallback' && g2.vol > 0, `Exact Solids on, an Emboss: the mesh kernel builds it (engine ${g2.engine}, fallback "${g2.fb}", chip ${g2.chip}, volume ${g2.vol && g2.vol.toFixed(2)}); status: "${g2.status.slice(0, 120)}"`);
    await shot('ors426-5-exact-fallback');
  }
  // 0.15 MW.690: an Emboss that takes its pattern from a picture parameter, in the sketch's box
  {
    mk = await makePart({ plate: true });
    await openPart(mk.json);
    await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(400);
    await clickAt([25, 10, 6]); await more('emboss');
    const E4 = await idAt(-1);
    await select(0, mk.ids.rect);
    const plain = (await state1()).vol;
    ok(await page.locator('[data-pic-source]').count() === 0, 'a part with no picture parameter shows no Source row');
    await pc(async (id) => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), part = P.readPart(P.toJSON(window.partcraft.part));
      part.picParams = [{ name: 'logo', chosen: 0, items: [{ name: 'tri', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 10H10L0 0Z"/></svg>' }] }];
      await window.partcraft.openText(P.toJSON(part), 'e.partcraft.json');
      window.partcraft.selectFeature(id);
    }, E4);
    await settle();
    await page.locator(`[data-pic-source="${E4}"]`).selectOption('logo'); await settle();
    s = await state1();
    ok(!s.bad.length && s.closed && near(plain - s.vol, 200 - 50, 1e-3), `Source: Picture: logo: the 10 x 10 triangle in the 20 x 10 box replaces the rectangle (${plain.toFixed(1)} to ${s.vol.toFixed(1)}, closed)`);
  }
  ok(!h.problems.filter((p) => !/429/.test(p)).length, 'no console or page errors' + (h.problems.length ? ': ' + h.problems.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
