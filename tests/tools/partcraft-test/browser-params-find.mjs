#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-params-find.mjs — MW.1033: the parameter search box, Model sizes and Add parameter on a group's head, on the page as it ships:
 * https://getcadcraft.com/lab/partcraft. Run on the workstation:
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1033 --lab --timeout 600 -- tools/partcraft-test/browser-params-find.mjs --remote
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
const OUT = path.join(REPO, 'tmp/mw1033/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
await page.evaluate(() => window.partcraft.built());

const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(250); await pc(() => window.partcraft.built()); };
const shot = async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => { document.querySelector('dialog[data-autosave-dialog]')?.close(); }); };
const table = () => page.$$eval('[data-vars] tbody tr', (l) => l.filter((r) => r.offsetParent !== null).map((r) => (r.dataset.mainHead !== undefined ? '#Main' : r.dataset.groupHead !== undefined ? '#' + r.dataset.groupHead + (r.dataset.open === '1' ? '+' : '-') : r.dataset.var || '')).filter(Boolean).join(' '));
const count = () => page.$eval('[data-find-count]', (e) => e.textContent.trim()).catch(() => '');
const depth = () => pc(() => window.partcraft.undoDepth);
const status = () => page.$eval('[data-status]', (e) => e.textContent).catch(() => '');
const find = async (text) => { await page.fill('[data-find]', text); await page.waitForTimeout(450); };
const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };
const sizeKeys = () => page.$$eval('[data-msize]', (l) => l.map((e) => e.dataset.msize));
const ids = {};

try {
  await noRecover();
  // the part: sketch1 + extrude1, sketch2 + extrude2, a hole on extrude1's end face, a fillet
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Lidded');
    const sk = S.newSketch(); const r = S.addRect(sk, [3, 4], [95, 53]);
    const l0 = sk.entities.find((e) => e.id === r.lines[0]);
    S.addConstraint(sk, 'coincident', [l0.p1, 'O']); S.addConstraint(sk, 'distance', [r.lines[0]], 100); S.addConstraint(sk, 'distance', [r.lines[1]], 50);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const sk2 = S.newSketch(); S.addRect(sk2, [10, 10], [30, 30]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk2 });
    const e2 = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 8 });
    const sk3 = S.newSketch(); S.addPoint(sk3, 60, 30);
    const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk3 });
    P.addFeature(part, 'hole', { sketch: s3.id, d: 6, through: true });
    part.params = { vars: [{ name: 'wall', expr: '4', from: { kind: 'guess', how: 'eyeballed' } }, { name: 'width', expr: 'wall * 10' }, { name: 'note_me', expr: '2', note: 'lid clearance' }, { name: 'lid_gap', expr: '0.3', group: 'Lid' }], links: [] };
    part.paramGroups = [{ name: 'Lid', folded: true }];
    window.partcraft.openText(P.toJSON(part), 'Lidded.partcraft.json');
  });
  await settle(); await noRecover();
  await pc(async () => {   // the fillet on a vertical edge of the block
    const P = await import('/assets/apps/partcraft/dev/part.js'), B = await import('/assets/apps/partcraft/dev/brep.js');
    const part = window.partcraft.part;
    const e = window.partcraft.regen.edges.map((x) => ({ faces: x.faces, at: x.at, type: x.type, a: x.a, b: x.b }));
    const up = e.find((x) => x.type === 'line' && Math.abs(x.a[0] - x.b[0]) < 1e-6 && Math.abs(x.a[1] - x.b[1]) < 1e-6 && Math.abs(x.a[2] - x.b[2]) > 15);
    P.addFeature(part, 'fillet', { edges: [B.edgeRef(up)], r: 3 });
    window.partcraft.openText(P.toJSON(part), 'Lidded.partcraft.json');
  });
  await settle(); await noRecover();
  Object.assign(ids, await pc(() => { const f = window.partcraft.part.features; const by = (t) => f.filter((x) => x.type === t); return { e1: by('extrude')[0].id, e2: by('extrude')[1].id, hole: by('hole')[0].id, fillet: by('fillet')[0]?.id }; }));
  ok(!!ids.fillet, 'the part has two extrudes, a hole and a fillet: ' + JSON.stringify(ids));
  await page.click('#pc-tab-params');
  ok(await page.locator('[data-find]').count() === 1 && (await page.getAttribute('[data-find]', 'type')) === 'search', 'the search box is there, a search input');
  ok(/wall width note_me/.test(await table()), 'the table as before: ' + await table());

  console.log('\n== 1. wall');
  await find('wall');
  ok(await table() === '#Main wall width', 'rows wall and width (its formula holds it): ' + await table());
  ok(/^2 of 4 shown$/.test(await count()), 'count: ' + await count());
  await shot('mw1033-1-wall');
  await find('');
  ok(/wall width note_me/.test(await table()) && await page.locator('[data-find-count]').count() === 0, 'cleared: the rows are back: ' + await table());
  const fold1 = await pc(async () => JSON.parse((await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part)).paramGroups);
  ok(fold1[0].folded === true, 'the fold state of Lid in the saved file is unchanged: ' + JSON.stringify(fold1));

  console.log('\n== 2. lid');
  await find('lid');
  ok(await table() === '#Main note_me #Lid+ lid_gap', 'note_me (note) and lid_gap (group) show, Lid open: ' + await table());
  ok((await pc(() => window.partcraft.part.paramGroups[0].folded)) === true, 'Lid is still folded in the part');
  await shot('mw1033-2-lid');

  console.log('\n== 3. zzz, Esc, fast typing');
  await find('zzz');
  ok(/Nothing matches/.test(await page.textContent('[data-find-none]')), 'Nothing matches');
  await page.focus('[data-find]'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(await page.inputValue('[data-find]') === '' && /wall width note_me/.test(await table()), 'Esc clears the box and the table is back');
  await page.focus('[data-find]'); await page.keyboard.type('wal', { delay: 10 }); await page.waitForTimeout(500);
  const caret = await pc(() => { const b = document.querySelector('[data-find]'); return { focus: document.activeElement === b, v: b.value, s: b.selectionStart, e: b.selectionEnd }; });
  ok(caret.focus && caret.v === 'wal' && caret.s === 3, 'three letters typed fast: focus and caret stay in the box ' + JSON.stringify(caret));
  await page.keyboard.type('l', { delay: 10 }); await page.waitForTimeout(500);
  ok(await pc(() => document.querySelector('[data-find]').value) === 'wall' && await table() === '#Main wall width', 'and the fourth letter lands too');

  console.log('\n== 4. Guesses only and the search together');
  await page.check('[data-guess-only]'); await page.waitForTimeout(300);
  ok(await table() === '#Main wall', 'wall is the guess, width is not: ' + await table());
  await find('lid');
  ok(/Nothing matches/.test(await page.textContent('[data-find-none]')), 'Guesses only with "lid": nothing');
  await find(''); await page.uncheck('[data-guess-only]'); await page.waitForTimeout(300);

  console.log('\n== 5. Model sizes');
  ok(await page.locator('[data-msize]').count() === 0 && await page.getAttribute('[data-msizes-toggle]', 'aria-expanded') === 'false', 'folded at first: no rows built');
  await page.click('[data-msizes-toggle]'); await page.waitForTimeout(300);
  const names = await page.$$eval('[data-msize-feature]', (l) => l.map((e) => e.textContent.trim()));
  ok(names.join('|') === 'Sketch1|Extrude1|Sketch2|Extrude2|Sketch3|Hole1|Fillet1' || /Sketch1\|Extrude1/.test(names.join('|')), 'features in history order: ' + names.join(', '));
  const keys = await sizeKeys();
  ok(keys.includes(ids.e1 + '.depth') && keys.includes(ids.e2 + '.depth') && keys.includes(ids.hole + '.d') && keys.includes(ids.fillet + '.r') && keys.filter((k) => /\.k\d+$/.test(k)).length >= 2, 'depths, diameter, radius and the sketch dimensions are listed: ' + keys.join(' '));
  await shot('mw1033-5-sizes');
  const d0 = await depth();
  const box = `[data-msize="${ids.e1}.depth"] input`;
  ok(await page.inputValue(box) === '20', 'Extrude1 depth shows 20');
  await page.fill(box, '12'); await page.press(box, 'Enter'); await settle();
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).depth, ids.e1) === 12 && await depth() === d0 + 1, 'typed 12: the part holds 12, one undo step');
  await page.click(`[data-msize-select="${ids.e1}"]`); await page.waitForTimeout(300);
  ok(await page.inputValue(`input[data-param-key="${ids.e1}.depth"]`) === '12', 'Properties shows 12');
  ok(await pc((id) => window.partcraft.sel?.id === id, ids.e1) && await page.getAttribute(`.pc-node[data-id="${ids.e1}"]`, 'aria-selected') === 'true', '9. clicking the feature name selected it in the history');
  await undo();
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).depth, ids.e1) === 20 && await depth() === d0, 'one Undo puts it back to 20');
  await page.click('#pc-tab-params'); await page.waitForTimeout(300);
  ok(await page.getAttribute('[data-msizes-toggle]', 'aria-expanded') === 'true', 'Model sizes stays open after the tab change (kept in the window)');

  console.log('\n== 6. =wall*2 in the fillet radius');
  const rbox = `[data-msize="${ids.fillet}.r"] input`;
  await page.fill(rbox, '=wall*2'); await page.press(rbox, 'Enter'); await settle(); await page.waitForTimeout(300);
  ok(await page.locator(`[data-msize="${ids.fillet}.r"] input.is-driven`).count() === 1 && await page.locator(`[data-msize="${ids.fillet}.r"] .pc-fx`).count() === 1, 'the fillet radius shows as a linked box with the ƒ button');
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).r, ids.fillet) === 8, 'the radius is 8 (wall 4 × 2)');
  ok(/Fillet1/.test(await page.textContent('tr[data-uses-of="wall"]')), 'under wall, "used by" names the fillet: ' + (await page.textContent('tr[data-uses-of="wall"]')).trim());
  ok(await page.locator(`[data-msize="${ids.fillet}.r"] .pc-guess`).count() === 1, 'the guess mark shows (wall is a guess)');
  await shot('mw1033-6-linked');
  await page.click(`[data-msize="${ids.fillet}.r"] .pc-fx`); await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Unlink', exact: true }).last().click(); await settle(); await page.waitForTimeout(300);
  ok(await page.locator(`[data-msize="${ids.fillet}.r"] input.is-driven`).count() === 0, 'the ƒ button unlinks it');

  console.log('\n== 7. refused values');
  const d1 = await depth();
  await page.fill(box, '0'); await page.press(box, 'Enter'); await page.waitForTimeout(400);
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).depth, ids.e1) === 20 && await depth() === d1 && /depth/i.test(await status()), 'a depth of 0 is not made and says why: ' + await status());
  await page.fill(box, 'abc'); await page.press(box, 'Enter'); await page.waitForTimeout(300);
  ok(await depth() === d1, 'text that is no number is not made: ' + await status());

  console.log('\n== 8. search inside Model sizes');
  await find('depth');
  let k2 = await sizeKeys();
  ok(k2.length >= 2 && k2.every((k) => /depth$/i.test(k)) && k2.includes(ids.e1 + '.depth'), 'only depth rows stay: ' + k2.join(' '));
  await find('Hole1');
  k2 = await sizeKeys();
  ok(k2.length >= 1 && k2.every((k) => k.startsWith(ids.hole + '.')) && await page.locator('[data-msize-feature]').count() === 1, 'a feature name keeps all its sizes: ' + k2.join(' '));
  await find('');

  console.log('\n== 10. Add parameter on the Lid head');
  const d2 = await depth();
  await page.click('[data-group-head="Lid"] [data-group-add-param]'); await page.waitForTimeout(500);
  const added = await pc(() => window.partcraft.part.params.vars.map((v) => v.name + ':' + (v.group || '')));
  ok(added.includes('param1:Lid') && await depth() === d2 + 1, 'param1 is in Lid, one undo step: ' + added.join(' '));
  ok(await pc(() => document.activeElement?.closest('[data-var]')?.dataset.var) === 'param1', 'its name box has the focus');
  await undo(); await page.click('#pc-tab-params');
  ok(!(await pc(() => window.partcraft.part.params.vars.some((v) => v.name === 'param1'))) && await depth() === d2, 'Undo takes it out');

  console.log('\n== 11. no parameters; 400 sizes');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Bare'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 6 });
    window.partcraft.openText(P.toJSON(part), 'Bare.partcraft.json');
  });
  await settle(); await noRecover(); await page.click('#pc-tab-params');
  ok(await page.locator('[data-find]').count() === 1, 'a part with no parameters shows the search box');
  ok(await page.locator('[data-msize]').count() >= 1, 'and Model sizes (kept open) lists its sizes');
  await find('depth');
  ok((await sizeKeys()).length === 1, 'the search works on it');
  await find('');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Many'); const sk = S.newSketch();
    for (let i = 0; i < 400; i++) { const a = S.addLine(sk, [i * 3, 0], [i * 3 + 2, 0]); S.addConstraint(sk, 'distance', [a.id ?? a.line ?? a], 2 + (i % 5)); }
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    window.partcraft.openText(P.toJSON(part), 'Many.partcraft.json');
  });
  await settle(); await noRecover(); await page.click('#pc-tab-params'); await page.waitForTimeout(500);
  const total = await pc(() => { let n = 0; for (const f of window.partcraft.part.features) n += (f.sketch?.constraints || []).filter((c) => c.type === 'distance').length; return n; });
  ok(total >= 400, 'the part holds ' + total + ' sizes');
  ok(await page.locator('[data-msize]').count() === 300 && /100 more/.test(await page.textContent('[data-msize-more]')), '300 rows drawn and the "more" line: ' + (await page.textContent('[data-msize-more]')).trim());
  const time = (label) => pc((l) => { const n = 5; const t0 = performance.now(); for (let i = 0; i < n; i++) window.partcraft.commit('t' + l, () => {}); return (performance.now() - t0) / n; }, label);
  await page.click('[data-msizes-toggle]'); await page.waitForTimeout(200);
  const tFolded = await time('a'); const dd = await depth();
  await page.click('[data-msizes-toggle]'); await page.waitForTimeout(300);
  const tOpen = await time('b');
  console.log(`  numbers: one commit with the Parameters tab showing, Model sizes folded ${tFolded.toFixed(0)} ms, open (300 rows) ${tOpen.toFixed(0)} ms (dd ${dd})`);
  ok(tOpen > 0, 'timed');
  await page.click('[data-msizes-toggle]');

  console.log('\n== 12. an inch part');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Inch'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [50.8, 25.4]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 25.4 });
    part.sizeUnits = { unit: 'in' };
    window.partcraft.openText(P.toJSON(part), 'Inch.partcraft.json');
  });
  await settle(); await noRecover(); await page.click('#pc-tab-params'); await page.click('[data-msizes-toggle]'); await page.waitForTimeout(300);
  const ek = await pc(() => window.partcraft.part.features.find((f) => f.type === 'extrude').id);
  ok(await page.inputValue(`[data-msize="${ek}.depth"] input`) === '1', 'depth 25.4 mm reads 1 in the box: ' + await page.inputValue(`[data-msize="${ek}.depth"] input`));
  await shot('mw1033-12-inch');
  const errs = problems.filter((p) => !/favicon|404|status of 429/.test(p));
  ok(errs.length === 0, 'no console errors ' + errs.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message)); await shot('mw1033-stopped').catch(() => {}); }
console.log('machine: ' + await machine(await browser.newPage()));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
