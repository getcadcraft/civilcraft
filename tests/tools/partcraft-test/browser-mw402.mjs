#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw402.mjs — Record steps (0.14 MW.402) in the lab: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * A box with a hole; Parameters › Script › Record; a sketch on the top face, a boss, a fillet: the mark reads 3 steps; Stop: three
 * script lines and a needs comment, no line for the hole or the box; Copy; Save steps, then Open script on that file; Record, a chamfer,
 * Undo, a pattern: only the pattern; the box height changed: listed as changed; a parameter added: its line; another part opened:
 * recording ends with no error; the old Save as script button gives the same text as the script writer does.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw402.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw402/browser'); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw402/shots');
const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot } = h;
h.page.on('response', (r) => { if (r.status() === 429) console.log('  note 429 from ' + r.url()); });
const wait = (ms = 250) => page.waitForTimeout(ms);
await import('./fixtures.mjs');
const [P, SC] = await Promise.all(['part.js', 'script.js'].map((f) => import(DEV + f)));

const live = () => page.getAttribute('[data-rec-live]', 'data-rec-live').catch(() => null);
const boxText = () => page.inputValue('[data-rec-text]');
const names = () => pc(() => window.partcraft.part.features.map((f) => f.name).join());
const add = (kind, props) => pc(([k, p]) => window.partcraft.commit(k, () => window.partcraft.P.addFeature(window.partcraft.part, k, p)).id, [kind, props]);
const addSketchOn = (name, plane, circle) => pc(([n, pl, c]) => window.partcraft.commit('sketch', () => { const { P, S, part } = window.partcraft; const sk = S.newSketch(); S.addCircle(sk, c[0], c[1]); return P.addFeature(part, 'sketch', { name: n, plane: pl, sketch: sk }); }).id, [name, plane, circle]);
const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await wait(250); };
const openParams = async () => { await page.click('[data-tab="params"]'); await page.waitForSelector('[data-rec-toggle]'); await wait(200); };
const openText = async (t, n = 'Block.partcraft.json') => { await pc(([x, m]) => window.partcraft.openText(x, m), [t, n]); await built(); await wait(300); };

try {
  console.log('\n== MW.402: Record steps');
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Block');
    const s0 = S.newSketch(); S.addRect(s0, [0, 0], [40, 30]);
    const b = P.addFeature(part, 'sketch', { name: 'Base sketch', plane: { kind: 'base', name: 'front' }, sketch: s0 });
    const box = P.addFeature(part, 'extrude', { name: 'Box', sketch: b.id, depth: 20 });
    const s1 = S.newSketch(); S.addCircle(s1, [20, 15], 4);
    const hs = P.addFeature(part, 'sketch', { name: 'Hole sketch', plane: { kind: 'face', feature: box.id, face: 'end' }, sketch: s1 });
    P.addFeature(part, 'extrude', { name: 'Hole', sketch: hs.id, op: 'cut', depth: 10 });
    return P.toJSON(P.readPart(P.toJSON(part)));
  });
  await openText(json);
  await openParams();
  ok(await page.isVisible('[data-rec-toggle="start"]') && /Record/.test(await page.textContent('[data-rec-toggle]')), 'the Script block has a Record button');
  const boxId = await pc(() => window.partcraft.part.features.find((f) => f.name === 'Box').id);

  // 8 (first, before any recording): the old button
  const [dl0] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save]')]);
  const oldText = fs.readFileSync(await dl0.path(), 'utf8');
  const nodePart = P.readPart(await pc(() => window.partcraft.P.toJSON(window.partcraft.part)));
  ok(oldText === SC.partToScript(nodePart, { inlineStep: true }).text && !/needs:/.test(oldText) && oldText.includes('Hole'), '8: Save as script gives the whole history, as the script writer does');

  // 1
  await page.click('[data-rec-toggle="start"]'); await wait(200);
  ok(await live() === '0' && await page.isVisible('[data-rec-toggle="stop"]') && /Stop/.test(await page.textContent('[data-rec-toggle]')), '1: Record reads Stop, the mark says no steps yet');
  const bSk = await addSketchOn('Boss sketch', { kind: 'face', feature: boxId, face: 'end' }, [[20, 15], 6]);
  const boss = await add('extrude', { name: 'Boss', sketch: bSk, depth: 8 });
  await built();
  const edge = await pc((id) => { const e = window.partcraft.regen.edges.find((x) => x.faces.every((n) => n.startsWith(id + '.')) && x.faces[0] !== x.faces[1]); return e ? { faces: e.faces, at: e.at } : null; }, boss);
  await add('fillet', { name: 'Boss edge', edges: edge ? [edge] : [], r: 1 });
  await built(); await wait(300);
  ok(await live() === '3', `1: the mark reads 3 steps (${await live()})`);
  ok(/3 steps/.test(await page.textContent('[data-rec-live]')) && await page.getAttribute('[data-rec-live]', 'aria-live') === 'polite' && await page.getAttribute('[data-rec-live] [role=img]', 'aria-label') === 'Recording', 'the mark has words and aria-live polite');
  await shot('01-recording');

  // 2
  await page.click('[data-rec-toggle="stop"]'); await wait(300);
  const text = await boxText();
  const lines = text.split('\n').filter((l) => /^(sketch|extrude|fillet) /.test(l));
  ok(lines.length === 3 && /^sketch "?Boss sketch/.test(lines[0]) && /^extrude Boss/.test(lines[1]) && /^fillet/.test(lines[2]), `2: three step lines (${lines.join(' | ')})`);
  ok(/^# needs: Box$/m.test(text) && !/Hole/.test(text) && !/^extrude Box/m.test(text), '2: a needs comment for the box; no line for the hole or the box');
  ok(await page.evaluate(() => { const t = document.querySelector('[data-rec-text]'); return t.readOnly && t.spellcheck === false; }), 'the box is read-only with spellcheck off');
  await shot('02-stopped');

  // 3
  await ctxGrant();
  await page.click('[data-rec-copy]'); await wait(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  ok(clip === text || /copy/i.test(await h.statusText()), `3: Copy: ${clip === text ? 'the clipboard holds the text' : 'status: ' + (await h.statusText())}`);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-rec-save]')]);
  const saved = path.join(TMP, 'steps.pcscript'); await dl.saveAs(saved);
  const fileText = fs.readFileSync(saved, 'utf8');
  ok(/needs them: Box/.test(fileText) === false && /^# Recorded steps: Boss sketch, Boss, Boss edge$/m.test(fileText), '3: Save steps: a file with the top comments');
  await page.click('[data-rec-discard]'); await wait(200);
  ok(!(await page.isVisible('[data-rec-box]')), 'Discard closes the box');
  await page.setInputFiles('[data-script-file]', saved); await built(); await wait(600);
  const opened = await names();
  ok(opened === 'Base sketch,Box,Boss sketch,Boss,Boss edge', `3: Open script builds the box with the boss and fillet; the hole is left out (${opened})`);
  await shot('03-opened');

  // 4: back to the block
  await openText(json); await openParams();
  const boxId2 = await pc(() => window.partcraft.part.features.find((f) => f.name === 'Box').id);
  await page.click('[data-rec-toggle="start"]'); await wait(200);
  await add('chamfer', { name: 'Chamfer 1', edges: [], d: 1 }); await wait(300);
  ok(await live() === '1', '4: a chamfer counts as 1');
  await undo();
  ok(await live() === '0' && (await names()) === 'Base sketch,Box,Hole sketch,Hole', `4: Undo takes it out (${await live()})`);
  const lp = await add('lpattern', { name: 'Row', seeds: [boxId2], count: 3 }); await wait(300);
  await page.click('[data-rec-toggle="stop"]'); await wait(300);
  const t4 = await boxText();
  ok(/^lpattern Row/m.test(t4) && !/chamfer/i.test(t4) && /^# needs: Box$/m.test(t4), '4: only the pattern is listed');
  await page.click('[data-rec-discard]');

  // 5: height changed
  await page.click('[data-rec-toggle="start"]'); await wait(200);
  await pc((id) => window.partcraft.commit('Box depth', () => { window.partcraft.part.features.find((f) => f.id === id).depth = 35; }), boxId2);
  await built(); await wait(300);
  await page.click('[data-rec-toggle="stop"]'); await wait(300);
  const t5 = await boxText();
  ok(/^extrude Box/m.test(t5) && /depth 35/.test(t5) && !/Hole/.test(t5), '5: the box step is listed with its new line');
  await page.click('[data-rec-discard]');

  // 6: a parameter
  await page.click('[data-rec-toggle="start"]'); await wait(200);
  await pc(() => window.partcraft.commit('Parameter', () => { const { part, P } = window.partcraft; part.params = part.params || { vars: [], links: [] }; part.params.vars.push({ name: 'wall', expr: '3' }); }));
  await wait(300);
  ok(await live() === '1', '6: a parameter counts as a step');
  await page.click('[data-rec-toggle="stop"]'); await wait(300);
  ok(/^param wall = 3$/m.test(await boxText()), '6: the parameter line is in the text');
  await page.click('[data-rec-discard]');

  // 7: another part
  await page.click('[data-rec-toggle="start"]'); await wait(200);
  const nProblems = h.problems.length;
  await openText(json.replace('"Block"', '"Other"'), 'Other.partcraft.json'); await openParams();
  ok(await page.isVisible('[data-rec-toggle="start"]') && !(await page.isVisible('[data-rec-box]')) && !(await page.isVisible('[data-rec-live]')), '7: opening another part ends the recording, no box');
  ok(h.problems.length === nProblems, '7: no error');
  await shot('07-ended');
} catch (err) { await h.failed(err); }
async function ctxGrant() { await h.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: h.BASE }).catch(() => {}); }
if (h.problems.length) { console.log('  FAIL console problems:\n    ' + h.problems.join('\n    ')); }
await h.finish();
