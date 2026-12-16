#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw734-rivet-nut.mjs — 0.15 MW.734 on https://getcadcraft.com/lab/partcraft: a Rivet nut hole in a plate (the range follows
 * the wall, a typed diameter, the edge warning, the size list and refusal), the standard part, the drawing's callout and hole table,
 * save and open, then steps 1 and 2 with the Exact Solids add-on on.
 *   node tools/partcraft-test/browser-mw734-rivet-nut.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = '/assets/apps/partcraft/dev/';

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const settle = async () => { await built(); await page.waitForTimeout(350); await built(); };
  const save = async (fn) => { const dl = page.waitForEvent('download'); await fn(); const d = await dl; const f = path.join(h.OUT, d.suggestedFilename()); await d.saveAs(f); return f; };
  const plate = () => pc(async (DEV) => {
    const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
    const part = P.newPart('Plate');
    const r = S.newSketch(); S.addRect(r, [-20, -20], [20, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: r });
    const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 2 });
    const pts = S.newSketch(); S.addPoint(pts, 0, 0);
    P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: pts });
    window.partcraft.openText(P.toJSON(part), 'Plate.partcraft.json');
  }, DEV);
  const state = () => pc(() => { const fs = window.partcraft.part.features, f = fs.find((x) => x.type === 'hole'); const r = f && window.partcraft.regen.results.get(f.id); return { hole: f && JSON.parse(JSON.stringify(f)), ex: fs.find((x) => x.type === 'extrude')?.id, status: r?.status, warning: r?.warning || '', message: r?.message || '', rivet: r?.rivet, volume: window.partcraft.regen.stats?.volume, props: document.querySelector('[data-props]')?.textContent || '' }; });
  const pickRow = async (name) => { await page.locator('[data-tree]').getByText(name, { exact: true }).first().click(); await page.waitForTimeout(250); };
  const typeIn = async (key, v) => { const i = page.locator(`[data-props] input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
  const thickness = async (v) => { const s = await state(); await pickRow('Extrude1'); await typeIn(s.ex + '.depth', v); await pickRow('Hole1'); return state(); };
  const typeSel = () => page.locator('[data-props] select:has(option[value="rivetnut"])').first();
  const hole = async () => { await plate(); await settle(); await tool('hole'); await settle(); await pickRow('Hole1'); };
  const lastStatus = () => h.statusText();

  console.log('\n== 1. a 2 mm plate, Hole, Rivet nut M5');
  await hole();
  await typeSel().selectOption('rivetnut'); await settle();
  const opts0 = await page.locator('[data-props] select[data-hole-screw] option').evaluateAll((o) => o.map((x) => x.value));
  await page.locator('[data-props] select[data-hole-screw]').selectOption('M5'); await settle();
  let s = await state();
  ok(s.status === 'ok' && s.hole.through && s.hole.d === 7 && !s.warning, `a 7 mm hole through (${s.hole.d}, ${s.status} ${s.warning}${s.message})`);
  ok(s.props.includes('Grip range 0.5 to 3.0 mm chosen for a wall of 2 mm.'), 'the feature says the range 0.5 to 3.0 for a 2 mm wall');
  ok(Math.abs(s.volume - (3200 - Math.PI * 3.5 ** 2 * 2)) < 0.3, 'volume ' + s.volume);
  await shot('1-rivet-hole');
  ok(opts0.join() === 'M3,M4,M5,M6,M8,M10', '5. the size list offers M3 to M10 only: ' + opts0.join());

  console.log('\n== 2. thicker and thinner plates');
  s = await thickness(4); ok(s.props.includes('Grip range 3.0 to 5.5 mm chosen for a wall of 4 mm.') && !s.warning, '4 mm: 3.0 to 5.5');
  s = await thickness(8); ok(/thicker than the thickest grip range \(up to 5\.5 mm\) by 2\.5 mm/.test(s.warning) && s.props.includes('by 2.5 mm'), '8 mm: ' + s.warning);
  await shot('2-too-thick');
  s = await thickness(0.3); ok(/thinner than the thinnest grip range \(from 0\.5 mm\) by 0\.2 mm/.test(s.warning), '0.3 mm: ' + s.warning);
  s = await thickness(2); ok(!s.warning && s.rivet?.grip === 0, 'back to 2 mm');

  console.log('\n== 3. a typed diameter');
  await typeIn(s.hole.id + '.d', 7.2); s = await state();
  ok(s.hole.d === 7.2 && s.hole.typed?.join() === 'd' && /typed/.test(s.props), '7.2 is kept and marked');
  await page.click('[data-props] [data-hole-back="d"]'); await settle(); s = await state();
  ok(s.hole.d === 7 && !s.hole.typed, 'Back to table restores 7');
  await page.locator('[data-props] select[data-hole-grip]').selectOption('1'); await settle(); s = await state();
  ok(s.hole.grip === 1 && /picked by hand \(3\.0 to 5\.5 mm\) does not hold a wall of 2 mm/.test(s.warning), 'a range picked by hand is kept and checked');
  await page.click('[data-props] [data-hole-back="grip"]'); await settle(); s = await state();
  ok(s.hole.grip === undefined && !s.warning, 'Back to table: the range follows the wall again');

  console.log('\n== 4. near the edge');
  const movePoint = (x) => pc(async ([DEV, x]) => {
    const P = await import(DEV + 'part.js');
    const j = JSON.parse(P.toJSON(window.partcraft.part)), h = j.features.find((f) => f.type === 'hole'), sk = j.features.find((f) => f.id === h.sketch).sketch;
    sk.entities.find((e) => e.type === 'point' && e.id !== 'O' && !e.construction).x = x;
    window.partcraft.openText(JSON.stringify(j), 'Plate.partcraft.json');
  }, [DEV, x]);
  await movePoint(16); await settle(); await pickRow('Hole1'); s = await state();
  ok(/4 mm from an edge of the face, closer than one flange diameter \(10 mm\)/.test(s.warning), '4 mm from the edge: ' + s.warning);
  await shot('4-edge');
  await movePoint(0); await settle(); await pickRow('Hole1');

  console.log('\n== 5. M12 before the type');
  await typeSel().selectOption('simple'); await settle();
  await page.locator('[data-props] select[data-hole-screw]').selectOption('M12'); await settle();
  await typeSel().selectOption('rivetnut'); await settle(); s = await state();
  const said = await lastStatus();
  const shown = await typeSel().inputValue();
  ok(s.hole.kind === 'simple' && /M3 to M10 only; M12/.test(said) && shown === 'simple', `refused in words: ${said} [kind ${s.hole.kind}, screw ${s.hole.screw}, list ${shown}]`);
  await page.locator('[data-props] select[data-hole-screw]').selectOption('M5'); await settle();
  await typeSel().selectOption('rivetnut'); await settle(); s = await state();
  ok(s.hole.kind === 'rivetnut' && s.hole.d === 7 && s.hole.through, 'M5 is taken');

  console.log('\n== 7. the drawing');
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
  await page.locator('.pc-right label', { hasText: /^Hole table$/ }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::select[1]').selectOption('top');
  await page.waitForSelector('[data-hole-count]', { timeout: 20000 });
  const sheet = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((x) => x.textContent).join(' | '));
  let text = await sheet();
  ok(/Hole table/.test(text) && /Rivet nut M5, grip 0\.5 to 3\.0, Ø7 THRU/.test(text), 'the hole table names the rivet nut and its range: ' + text.slice(0, 300));
  await shot('7-drawing-table');
  const holes = await pc(async (DEV) => { const D = await import(DEV + 'drawing.js'); return D.partHoles(window.partcraft.part, window.partcraft.regen).map((x) => x.callout); }, DEV);
  ok(holes.join() === 'Rivet nut M5, grip 0.5 to 3.0, Ø7 THRU', 'the hole callout: ' + holes.join(' | '));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.partcraft.mode === 'model').catch(() => {});

  console.log('\n== 8. save and open');
  await settle(); await pickRow('Hole1');
  s = await state(); await typeIn(s.hole.id + '.d', 7.2);
  await page.locator('[data-props] select[data-hole-grip]').selectOption('1'); await settle();
  const file = await save(() => page.keyboard.press('Control+s'));
  const saved = fs.readFileSync(file, 'utf8');
  await plate(); await settle();
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), saved); await settle(); await pickRow('Hole1');
  s = await state();
  ok(s.hole.kind === 'rivetnut' && s.hole.grip === 1 && s.hole.d === 7.2 && s.hole.typed?.join() === 'd' && s.rivet?.range?.join() === '3,5.5', 'the hole, its range and the typed diameter are kept');

  console.log('\n== 6. Standard part, Rivet nut, M6, the second range');
  await pc(() => document.querySelector('.pc-tools [data-cmd="std-part"]').click());
  // the plate has unsaved changes only if something was edited since it was opened
  const discard = page.locator('dialog[open] button', { hasText: /Discard|Don.t save/ });
  await page.waitForTimeout(500); if (await discard.count()) await discard.first().click();
  await page.waitForSelector('#pc-std-fam', { timeout: 15000 });
  await page.selectOption('#pc-std-fam', 'rivet-nut');
  await page.selectOption('#pc-std-size', 'M6/1');
  await shot('6-dialog');
  await page.locator('dialog[open] button', { hasText: /^Open$/ }).click();
  await page.waitForFunction(() => window.partcraft.part.name.startsWith('Rivet nut'), null, { timeout: 15000 }); await settle();
  const part = await pc(() => { const p = window.partcraft.part, st = window.partcraft.regen.stats, r = [...window.partcraft.regen.results.values()]; return { name: p.name, vars: p.params.vars.map((v) => v.name + '=' + v.expr).join(' '), rows: p.configs.rows.length, active: p.configs.active, ok: r.every((x) => x.status === 'ok'), bb: st.bbox, volume: st.volume }; });
  ok(part.name === 'Rivet nut M6, grip 3.0 to 5.5' && part.ok && part.rows === 12, `the part opens: ${part.name}, ${part.rows} configurations`);
  ok(part.vars === 'd=6 D=13 k=1.5 b=8.9 l=16.5' && Math.abs(part.bb.max[1] - part.bb.min[1] - 18) < 1e-3 && Math.abs(part.bb.max[0] - part.bb.min[0] - 13) < 0.02, 'sizes as parameters, flange and body: ' + part.vars);
  const want = Math.PI / 4 * ((13 ** 2 - 36) * 1.5 + (8.9 ** 2 - 36) * 16.5);
  ok(Math.abs(part.volume - want) / want < 0.01, `the bore goes through (${part.volume.toFixed(1)} of ${want.toFixed(1)} mm³)`);
  await shot('6-part');

  console.log('\n== 8. Exact Solids on: steps 1 and 2');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open(); await page.waitForTimeout(1500); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close());
  await hole(); await typeSel().selectOption('rivetnut'); await settle();
  await page.locator('[data-props] select[data-hole-screw]').selectOption('M5'); await settle(); await page.waitForTimeout(1500); await settle();
  const engine = () => pc(() => ({ chip: document.querySelector('[data-kernel], .pc-chip[data-krn]')?.dataset.krn || '', text: document.querySelector('.pc-chip[data-krn]')?.textContent || '' }));
  s = await state(); let e = await engine();
  ok(e.chip === 'nurbs' && s.status === 'ok' && s.hole.d === 7 && !s.warning && s.props.includes('Grip range 0.5 to 3.0 mm chosen for a wall of 2 mm.'), `Exact Solids (${e.chip} ${e.text}): 2 mm, 0.5 to 3.0 ${s.warning}`);
  s = await thickness(4); e = await engine();
  ok(e.chip === 'nurbs' && s.props.includes('Grip range 3.0 to 5.5 mm chosen for a wall of 4 mm.') && !s.warning, `Exact Solids (${e.chip}): 4 mm, 3.0 to 5.5 ${s.warning}`);
  await shot('8-exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); if (p.on) delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ').slice(0, 800) : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-mw734');
  const h = await startHarness({ ...args, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
