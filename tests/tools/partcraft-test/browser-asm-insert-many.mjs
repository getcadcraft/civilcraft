#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-asm-insert-many.mjs — MW.1019 on https://getcadcraft.com/lab/partcraft: Insert takes several files at once, places them
 * side by side, one undo step; a bad file or a canceled question skips only that file; 12 and 51 files; one file as before.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1019 --lab --timeout 600 -- tools/partcraft-test/browser-asm-insert-many.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const U = pathToFileURL(DEV).href;   // Windows Node takes file: URLs only
(await import(U + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(U + '/assembly.js'), P = await import(U + '/part.js'), S = await import(U + '/sketch.js'), V = await import(U + '/vec.js'), SP = await import(U + '/stdparts.js');
/** A plate w × d × h on the top plane with a through hole of diameter hd at the middle of its top face (the screw's place). */
const plate = (name, w, d, h, hd) => {
  const part = P.newPart(name);
  const sk = S.newSketch(); S.addRect(sk, [-w / 2, -d / 2], [w / 2, d / 2]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: h });
  const hs = S.newSketch(); S.addPoint(hs, 0, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: hs });
  P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: hd, through: true });
  return part;
};
const box = (name, w) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, w]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 }); return part; };
const file = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
const boxFile = (name, w) => file(name + '.partcraft.json', P.toJSON(box(name, w)));
const cfgPart = () => { const p = box('Sized', 10); const e = p.features.find((f) => f.type === 'extrude'); p.params = { vars: [{ name: 'd', expr: '5' }], links: [{ target: e.id + '.depth', expr: 'd' }] }; p.configs = { rows: [{ name: 'thin', values: { d: 5 } }, { name: 'thick', values: { d: 9 } }], active: 'thin' }; return p; };
const sub = () => { const a = A.newAssembly('Sub'); A.insertPart(a, box('SubA', 8)); A.insertPart(a, box('SubB', 8), { place: V.translation([20, 0, 0]) }); return A.toJSON(a); };

const settled = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(200); };
const statusIs = (re, ms = 60000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: ms });
const count = () => pc(() => window.partcraft.asm.instances.length);
const places = () => pc(() => window.partcraft.asm.instances.map((i) => window.partcraft.asmPlace.world.get(i.id).slice(12, 15).map((v) => +v.toFixed(4)).join(',')).join(' | '));
/** Pairs of copies whose world boxes overlap. */
const overlaps = () => pc(() => {
  const w = window.partcraft, boxes = w.asm.instances.map((i) => {
    const b = w.asmBuilds.get(i.part).stats.bbox, M = w.asmPlace.world.get(i.id), lo = [1e18, 1e18, 1e18], hi = [-1e18, -1e18, -1e18];
    for (let c = 0; c < 8; c++) { const p = [c & 1 ? b.max[0] : b.min[0], c & 2 ? b.max[1] : b.min[1], c & 4 ? b.max[2] : b.min[2]]; for (let k = 0; k < 3; k++) { const v = M[k] * p[0] + M[4 + k] * p[1] + M[8 + k] * p[2] + M[12 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); } }
    return [lo, hi];
  });
  let n = 0;
  for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) if ([0, 1, 2].every((k) => boxes[a][0][k] < boxes[b][1][k] - 1e-6 && boxes[b][0][k] < boxes[a][1][k] - 1e-6)) n++;
  return n;
});
const fresh = async () => {
  await h.open();
  await pc(() => window.partcraft.built());
  await pc((t) => window.partcraft.openText(t, 'First.partcraft.json'), P.toJSON(box('First', 30)));
  await pc(() => window.partcraft.built());
  await h.tool('asm-new');
  await page.waitForFunction(() => window.partcraft.asm?.instances.length === 1);
  await settled();
};
const give = (files) => page.setInputFiles('[data-insert-file]', files);
const key = async (k) => { await pc(() => document.activeElement?.blur()); await page.keyboard.press(k); await settled(); };
const fill = () => pc(() => window.partcraft.fasten.mode?.kind || '');
const watch = () => pc(() => { window.__seen = []; const s = document.querySelector('[data-status]'); window.__mo?.disconnect(); window.__mo = new MutationObserver(() => window.__seen.push(s.textContent)); window.__mo.observe(s, { childList: true, characterData: true, subtree: true }); });
const dlgTitle = () => page.textContent('.pc-dialog h2, .pc-dialog .pc-h');

try {
  await ctx.addInitScript(() => { localStorage.setItem('cc-autofocus', 'off'); delete window.showSaveFilePicker; delete window.showOpenFilePicker; });

  console.log('\n== 1. three files');
  await fresh();
  ok(await page.$eval('[data-insert-file]', (i) => i.multiple), 'the file box takes several files');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.focus('.pc-tools [data-cmd="asm-insert-file"]').then(() => page.keyboard.press('Enter'))]);
  ok(chooser.isMultiple(), '8. the chooser opens from the keyboard and allows several');
  await watch();
  await chooser.setFiles([boxFile('alpha', 10), boxFile('beta', 22), boxFile('gamma', 6)]);
  await statusIs(/3 parts inserted/); await settled();
  ok(await page.textContent('[data-status]') === '3 parts inserted.', '1. status: ' + await page.textContent('[data-status]'));
  ok(await count() === 4 && await page.locator('[data-tree] [data-inst]').count() === 4, '1. four parts, four lines in the list');
  ok(await overlaps() === 0, '1. no part overlaps another: ' + await places());
  ok(await pc(() => window.partcraft.asm.instances.map((i) => i.name.replace(/<.*/, '')).join()) === 'First,alpha,beta,gamma', '1. in the order chosen');
  ok(!(await fill()) && !(await page.$('[data-fasten-stop]')), '1. no click-to-place step is running');
  ok(await pc(() => window.partcraft.asmSel?.id === window.partcraft.asm.instances[3].id), '6. the last one is selected');
  const seen = await pc(() => window.__seen);
  ok(seen.includes('Inserting 1 of 3: alpha') && seen.includes('Inserting 3 of 3: gamma'), 'the counter ran: ' + seen.join(' / '));
  await shot('mw1019-1-three');
  const at = await places();
  await key('Control+z');
  ok(await count() === 1, '5. one Undo takes all three out: ' + await count());
  await key('Control+y');
  ok(await count() === 4 && await places() === at, '5. one Redo puts them back where they were');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const saved = fs.readFileSync(await dl.path(), 'utf8');
  await h.open(); await pc(() => window.partcraft.built());
  await pc((t) => window.partcraft.openText(t, 'Saved.partcraft-asm.json'), saved); await settled();
  ok(await count() === 4 && await places() === at, '5. saved and reopened: the parts and their places are kept');

  console.log('\n== 3. a file that is not a part');
  await fresh();
  await give([boxFile('alpha', 10), file('notes.partcraft.json', 'these are only notes'), boxFile('gamma', 6)]);
  await statusIs(/parts inserted/); await settled();
  const line = await page.textContent('[data-status]');
  ok(await count() === 3 && /^2 parts inserted\. Skipped: notes\.partcraft\.json \(.+\)\.$/.test(line), '3. ' + line);
  await shot('mw1019-3-skipped');

  console.log('\n== 4. a part with two configurations');
  await fresh();
  await give([boxFile('alpha', 10), file('sized.partcraft.json', P.toJSON(cfgPart())), boxFile('gamma', 6)]);
  await page.waitForSelector('[data-asm-config-list]');
  ok(/sized\.partcraft\.json \(2 of 3\)/.test(await dlgTitle()), '4. the question: ' + await dlgTitle());
  await give([boxFile('zeta', 5)]);
  ok(/still being inserted/.test(await page.textContent('[data-status]')), 'a second Insert while it runs is refused: ' + await page.textContent('[data-status]'));
  await shot('mw1019-4-question');
  await page.click('.pc-dialog button[data-key="cancel"]');
  await statusIs(/parts inserted/); await settled();
  ok(await count() === 3 && await page.textContent('[data-status]') === '2 parts inserted. Skipped: sized.partcraft.json (Canceled).', '4. Cancel skips that one, the third comes in: ' + await page.textContent('[data-status]'));
  ok(await pc(() => !window.partcraft.asm.instances.some((i) => i.name.startsWith('zeta'))), 'the refused choice added nothing');
  await fresh();
  await give([boxFile('alpha', 10), file('sized.partcraft.json', P.toJSON(cfgPart()))]);
  await page.waitForSelector('[data-asm-config-list]');
  await page.selectOption('[data-asm-config-list]', { label: 'thick' });
  await page.click('.pc-dialog button[data-key="place"]');
  await statusIs(/parts inserted/); await settled();
  ok(await count() === 3 && await overlaps() === 0, '4. a configuration chosen: both come in');
  await key('Control+z');
  ok(await count() === 1, '4. one Undo for the batch with a configuration: ' + await count());

  console.log('\n== 6. an assembly file among part files');
  await fresh();
  await give([boxFile('alpha', 10), file('sub.partcraft-asm.json', sub()), boxFile('gamma', 6)]);
  await page.waitForSelector('.pc-dialog button[data-key="copy"]');
  await page.click('.pc-dialog button[data-key="copy"]');
  await statusIs(/parts inserted/); await settled();
  ok(await page.textContent('[data-status]') === '2 parts inserted. 1 sub-assembly inserted.', '6. ' + await page.textContent('[data-status]'));
  ok(await count() === 5 && await pc(() => window.partcraft.asm.subs.length === 1) && await overlaps() === 0, '6. it came in as a sub-assembly, nothing overlapping: ' + await places());
  await key('Control+z');
  ok(await count() === 1 && await pc(() => !window.partcraft.asm.subs?.length), '6. one Undo takes the whole batch out');

  console.log('\n== the assembly is replaced while files go in');
  await fresh();
  await give([boxFile('alpha', 10), file('sized.partcraft.json', P.toJSON(cfgPart())), boxFile('gamma', 6)]);
  await page.waitForSelector('[data-asm-config-list]');
  const other = A.newAssembly('Other'); A.insertPart(other, box('Only', 7));
  await pc((t) => window.partcraft.openText(t, 'Other.partcraft-asm.json'), A.toJSON(other));
  await page.click('.pc-dialog button[data-key="place"]');
  await page.waitForTimeout(800); await settled();
  ok(await count() === 1 && await pc(() => window.partcraft.asm.name === 'Other') && await page.locator('[data-tree] [data-inst]').count() === 1, 'nothing goes into the other assembly');
  await give([boxFile('alpha', 10), boxFile('gamma', 6)]);
  await statusIs(/2 parts inserted/); ok(true, 'and Insert works again');

  console.log('\n== 2. one file, as before');
  await fresh();
  await give([boxFile('alpha', 10)]);
  await statusIs(/Inserted alpha/);
  ok(await page.textContent('[data-status]') === 'Inserted alpha<1> from alpha.partcraft.json.' && !(await fill()), '2. one plain part: today\'s line: ' + await page.textContent('[data-status]'));
  const snap = A.newAssembly('Snap');
  A.insertPart(snap, plate('Base', 80, 80, 12, 9)); A.insertPart(snap, plate('Second', 60, 60, 6, 9), { place: V.translation([110, 0, 0]) });
  await h.open(); await pc(() => window.partcraft.built());
  await pc((t) => window.partcraft.openText(t, 'Snap.partcraft-asm.json'), A.toJSON(snap)); await settled();
  const screw = file('screw.partcraft.json', P.toJSON(SP.makeTemplate('iso4017', 'M8')));
  await give([screw]);
  await page.waitForSelector('.pc-dialog button[data-key="place"]', { timeout: 20000 }); await page.click('.pc-dialog button[data-key="place"]');   // a screw has sizes: its question comes first, as before
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 3, null, { timeout: 20000 }).catch(async (e) => { console.log('  debug0: ' + JSON.stringify(await pc(() => ({ st: document.querySelector('[data-status]')?.textContent, n: window.partcraft.asm.instances.length, name: window.partcraft.asm.name, dlg: document.querySelector('.pc-dialog')?.textContent.slice(0, 200) })))); throw e; });
  await page.waitForFunction(() => window.partcraft.fasten.mode?.kind === 'place', null, { timeout: 20000 }).catch(async (e) => { console.log('  debug: ' + JSON.stringify(await pc(() => ({ st: document.querySelector('[data-status]')?.textContent, n: window.partcraft.asm.instances.length, mode: window.partcraft.fasten.mode?.kind, props: document.querySelector('[data-props]')?.textContent.slice(0, 200) })))); throw e; });
  ok(true, '2. a part that remembers how it mates: the click-to-place step starts');
  await page.keyboard.press('Escape'); await settled();
  await give([screw, boxFile('gamma', 6)]);
  await page.waitForSelector('.pc-dialog button[data-key="place"]', { timeout: 20000 }); await page.click('.pc-dialog button[data-key="place"]');
  await statusIs(/2 parts inserted/); await settled();
  ok(!(await fill()) && !(await page.$('[data-fasten-stop]')), '2. the same part among several: no click-to-place step');

  console.log('\n== 7. twelve copies, and 51 files');
  await fresh();
  const same = boxFile('pin', 4);
  await watch();
  let t0 = Date.now();
  await give(Array.from({ length: 12 }, () => same));
  await statusIs(/12 parts inserted/); await settled();
  const c = (await pc(() => window.__seen)).filter((s) => /^Inserting \d+ of 12: pin$/.test(s)).length;
  ok(await count() === 13 && await overlaps() === 0 && c >= 12, `7. twelve parts in a row, counter seen ${c} times, ${Date.now() - t0} ms`);
  await fresh();
  await pc(() => { window.__gap = 0; let last = performance.now(); window.__tick = setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - last); last = n; }, 20); });
  t0 = Date.now();
  await give(Array.from({ length: 51 }, (_, i) => boxFile('b' + String(i + 1).padStart(2, '0'), 5)));
  await statusIs(/parts inserted/, 120000); await settled();
  const gap = await pc(() => { clearInterval(window.__tick); return Math.round(window.__gap); });
  ok(await page.textContent('[data-status]') === '50 parts inserted. 1 file was left out: at most 50 go in at once.', '7. ' + await page.textContent('[data-status]'));
  ok(await count() === 51 && await overlaps() === 0 && await pc(() => !window.partcraft.asm.instances.some((i) => i.name.startsWith('b51'))), `7. the first 50 in, ${Date.now() - t0} ms, longest pause ${gap} ms`);
  ok(gap < 2000, '7. the page stayed responsive');
  await shot('mw1019-7-fifty');
  await key('Control+z');
  ok(await count() === 1, '7. one Undo for the 50');

  ok(h.problems.length === 0, '8. no console errors: ' + h.problems.join(' / '));
} catch (e) {
  ok(false, 'stopped: ' + e.stack);
  console.log(await page.textContent('[data-status]').catch(() => ''));
  await shot('mw1019-fail').catch(() => {});
}
await h.finish();
