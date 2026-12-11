#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-named-spots.mjs — 0.14 MW.270 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, mesh
 * kernel). A person's path: More › Named spot, a click on the top face, the name; the box made taller; a pocket under the spot;
 * Put back on the surface and Undo; Hole here and the table; a right click on a face; save and open again.
 *   PC_EXACT=0 flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-named-spots.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, near } = h;
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const click = async (p, button = 'left') => { const [x, y] = await proj(p); await page.mouse.move(x, y); await page.waitForTimeout(100); await page.mouse.click(x, y, { button }); await page.waitForTimeout(200); };
const settle = async () => { await built(); await page.waitForTimeout(250); };
const spot = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.spot); if (!f) return null; const s = window.partcraft.spots.stateOf(f.id); return { id: f.id, name: f.name, at: window.partcraft.part.features.indexOf(f), n: window.partcraft.part.features.length, state: s?.state, pos: s?.pos, distance: s?.distance, since: s?.since }; });
const flag = () => pc(() => { const b = document.querySelector('.pc-spot-flag'); if (!b || b.style.display === 'none') return null; const r = b.getBoundingClientRect(); return { text: b.textContent, warn: b.classList.contains('is-warn'), title: b.title, left: r.left, bottom: r.bottom, color: getComputedStyle(b).backgroundColor }; });
const card = () => page.textContent('[data-props]');

try {
  console.log('\n== MW.270: named spots');
  const text = await pc(() => {
    const { P } = window.partcraft;
    const part = P.newPart('Housing');
    P.addFeature(part, 'shape', { kind: 'box', length: 60, width: 40, height: 20 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'housing.partcraft.json'), text);
  await settle();
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(300);
  const top = () => pc(() => { const f = window.partcraft.regen.faces.find((x) => x.name === 'f1.end'); return f && { at: [...f.at], n: [...f.n] }; });
  let t0 = await top();
  const up = t0.n.findIndex((v) => Math.abs(v) > 0.5);
  const mid = (z) => { const p = [0, 0, 0]; p[up] = z * Math.sign(t0.n[up]); return p; };
  ok(near(Math.abs(t0.at[up]), 20, 1e-6), `the box is 60 × 40 × 20, top face at ${t0.at.join(', ')}`);

  console.log('-- 1. Named spot on the middle of the top face');
  await page.click('[data-features-menu] summary');
  ok(await page.locator('[data-features-menu] [data-cmd="named-spot"]').isVisible(), 'More menu: Named spot is beside Point');
  await page.click('[data-features-menu] [data-cmd="named-spot"]');
  await click(mid(20));
  await page.fill('[data-note-input]', 'pin');
  await page.press('[data-note-input]', 'Enter');
  await settle();
  let s = await spot(), f = await flag();
  ok(s && s.name === 'pin' && s.state === 'on' && near(Math.abs(s.pos[up]), 20, 1e-6) && Math.hypot(...s.pos) < 20.1, `spot "pin" on the top face at ${s?.pos?.join(', ')} (${s?.state})`);
  ok(f && f.text === 'pin' && !f.warn, `a flag "pin" shows in the view, not in the warning color`);
  ok(await page.isVisible('.pc-tree-sep ~ .pc-folder-li [data-spots-folder]') && /pin/.test(await page.textContent('[data-spot-item]')) && /Named spots/.test(await page.textContent('[data-spots-folder]')), 'the tree lists pin under Named spots');
  ok(/On the surface/.test(await card()), 'the card says it is on the surface');
  await shot('mw270-1-spot');
  const y20 = f.bottom;

  console.log('-- 2. The box made 30 high');
  await page.click('.pc-node[data-id="f1"]');
  const hbox = page.locator('[data-props] [data-param-key="f1.height"]');
  await hbox.fill('30'); await hbox.press('Enter');
  await settle();
  s = await spot(); f = await flag();
  ok(s.state === 'on' && near(Math.abs(s.pos[up]), 30, 1e-6) && f && !f.warn && f.bottom < y20 - 5, `the flag rides up with the top face (z ${s.pos[up]}, screen ${y20.toFixed(0)} → ${f.bottom.toFixed(0)}) and stays normal`);
  await shot('mw270-2-rides');

  console.log('-- 3. A pocket takes the face away from under it');
  await pc(() => {
    const { P, S } = window.partcraft, part = JSON.parse(P.toJSON(window.partcraft.part)), p = P.readPart(JSON.stringify(part));
    const sk = S.newSketch(); S.addRect(sk, [-10, -10], [10, 10]);
    const sf = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: 'f1', face: 'end' }, sketch: sk });
    P.addFeature(p, 'extrude', { name: 'Pocket', sketch: sf.id, depth: 5, op: 'cut' });
    return window.partcraft.openText(P.toJSON(p), 'housing.partcraft.json');
  });
  await settle();
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(300);
  s = await spot(); f = await flag();
  ok(s.state === 'moved' && near(s.distance, 5, 1e-4), `state ${s.state}, ${s.distance} mm to the surface`);
  ok(f && f.warn && f.color === 'rgb(255, 191, 0)', `the flag turns to the warning color (${f?.color})`);
  const mark = await pc(() => ({ item: document.querySelector('[data-spot-item]').textContent, warn: document.querySelector('[data-spot-item]').classList.contains('is-warn'), row: document.querySelector('.pc-node[data-id]:not([data-spot-item]).is-warn')?.textContent || '' }));
  ok(mark.warn && /⚠/.test(mark.item) && /pin/.test(mark.row), `the tree marks it, in Named spots and in the history (${mark.row.trim()})`);
  await page.click('[data-spot-item]');
  await page.waitForTimeout(200);
  let c = await card();
  ok(/Surface moved/.test(c) && /5 mm/.test(c) && /Since\s*Pocket/.test(c), 'the card says the surface moved, 5 mm away, since Pocket');
  await shot('mw270-3-moved');

  console.log('-- 4. Put back on the surface, then Undo');
  await page.click('[data-spot-back]');
  await settle();
  s = await spot(); f = await flag();
  ok(s.state === 'on' && near(Math.abs(s.pos[up]), 25, 1e-4) && f && !f.warn && s.at === s.n - 1, `the flag sits on the pocket floor (z ${s.pos[up]}) and is normal again; the spot is after the pocket in the history`);
  await shot('mw270-4-back');
  await page.keyboard.press('Control+z');
  await settle();
  s = await spot(); f = await flag();
  ok(s.state === 'moved' && f.warn && near(s.distance, 5, 1e-4), 'Undo restores the warning');
  await page.keyboard.press('Control+y');
  await settle();
  s = await spot();
  ok(s.state === 'on', 'Redo puts it back again');

  console.log('-- 5. Hole here, and the table');
  await page.click('[data-spot-item]');
  await page.waitForTimeout(200);
  ok(await page.isEnabled('[data-spot-hole]'), 'Hole here is offered for a spot on a flat face');
  await page.click('[data-spot-hole]');
  await settle();
  const hole = () => pc(() => { const g = window.partcraft.part.features.find((x) => x.type === 'hole'); if (!g) return null; const r = window.partcraft.regen; return { status: r.results.get(g.id).status, message: r.results.get(g.id).message, o: r.holeAxes.get(g.id)?.[0]?.o }; });
  let g = await hole(); s = await spot();
  const off = (a, b) => Math.hypot(...[0, 1, 2].filter((k) => k !== up).map((k) => a[k] - b[k]));
  ok(g && g.status === 'ok' && off(g.o, s.pos) < 1e-6 && s.state === 'on', `a through hole at the spot (${g?.status} ${g?.message || ''}), the spot stays normal`);
  // move the spot with Pick again: the hole goes with it
  await page.click('[data-spot-item]');
  await page.click('[data-spot-pick]');
  await pc(() => window.partcraft.view.view('top'));
  await page.waitForTimeout(300);
  const target = mid(25); target[(up + 1) % 3] = 6; target[(up + 2) % 3] = 4;
  const moved = await (async () => { await click(target); await settle(); return spot(); })();
  g = await hole();
  ok(off(moved.pos, target) < 1 && g.status === 'ok' && off(g.o, moved.pos) < 1e-6, `Pick again moves the spot to ${moved.pos.join(', ')} and the hole follows to ${g.o.join(', ')}`);
  await page.click('[data-spot-item]');
  await page.waitForTimeout(200);
  const table = await pc(() => [...document.querySelectorAll('[data-spots-table] tr')].map((tr) => [...tr.children].map((x) => x.textContent)));
  ok(table.length === 2 && table[1][0] === 'pin' && [1, 2, 3].every((k) => Math.abs(Number(table[1][k]) - moved.pos[k - 1]) < 1e-3) && table[1][4] === 'On the surface', `the table: ${table.map((r) => r.join(' | ')).join(' // ')}`);
  await h.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('[data-spot-copy]');
  await page.waitForTimeout(200);
  const clip = await pc(() => navigator.clipboard.readText());
  ok(/^Name\tX\tY\tZ\tState\npin\t/.test(clip), `Copy table: ${JSON.stringify(clip)}`);
  await shot('mw270-5-hole');

  console.log('-- right click on a face, tolerance, a face that goes, save and open again');
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(300);
  const side = mid(30); side[(up + 1) % 3] = 14; side[(up + 2) % 3] = 21;
  await click(side, 'right');
  await page.waitForSelector('[data-spot-menu]', { timeout: 5000 });
  await page.getByText('Name this spot').click();
  await page.fill('[data-note-input]', 'cable exit');
  await page.press('[data-note-input]', 'Enter');
  await settle();
  ok(await page.locator('[data-spot-item]').count() === 2 && await page.locator('.pc-spot-flag').count() === 2, 'right click › Name this spot adds a second spot');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 36, 'the file says version 36');
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), saved);
  await settle();
  ok(await page.locator('.pc-spot-flag').count() === 2 && await page.locator('.pc-spot-flag.is-warn').count() === 0, 'saved and opened again: both flags, both normal');
  await pc(() => { const { P } = window.partcraft; const p = P.readPart(P.toJSON(window.partcraft.part)); p.features.find((x) => x.name === 'Pocket').suppressed = true; return window.partcraft.openText(P.toJSON(p), 'again.partcraft.json'); });
  await settle();
  const states = await pc(() => window.partcraft.spots.list().map((r) => r.name + ': ' + r.state));
  ok(states.includes('pin: Face gone'), `with the pocket suppressed its floor is gone: ${states.join('; ')}`);
  await shot('mw270-6-lost');
  const errs = h.problems.filter((p) => !/429|Too Many Requests/.test(p));
  ok(!errs.length, `no console or page errors ${errs.join(' | ')}`);
} catch (e) { await h.failed(e); }
await h.finish();
