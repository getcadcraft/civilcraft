#!/usr/bin/env node
// gpu-with: public_html/assets/apps/partcraft/dev
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-notes-body-mw1148.mjs — 0.16 MW.1148 goal 4 and 6 for bodies, on the page as it ships (/lab/partcraft, headless Chromium,
 * Exact Solids add-on on, set the way browser-mw175.mjs sets it): a part of two bodies; each body row has Add note; the note reads
 * "Body: <name>"; a click on it marks that body; the body deleted: the note is Lost, undo: found; a one-body part shows no button.
 *   PC_EXACT=0 node tools/partcraft-test/browser-notes-body-mw1148.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
const wait = (ms = 200) => page.waitForTimeout(ms);
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'MW1148.partcraft.json'), text); await built(); await wait(400); };
const partPanel = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await wait(80); } };
const notes = () => pc(() => (window.partcraft.part.notes || []).map((n) => ({ n: n.n, kind: n.on.kind, ref: n.on.ref, lost: n.lost, at: n.at })));

try {
  await setAddon(true);
  await h.open();
  await page.waitForFunction(() => window.ccExactSolids, null, { timeout: 30000 }).catch(() => {});
  ok(await pc(() => !!window.ccExactSolids), 'Exact Solids is on');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Two bodies');
    const add = (draw, depth, extra = {}) => { const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, depth, ...extra }); };
    const a = add((sk) => S.addRect(sk, [0, 0], [80, 60]), 40);
    const b = add((sk) => S.addRect(sk, [100, 0], [130, 30]), 20, { op: 'new' });
    part.bodyInfo = { [a.id]: { name: 'Cover' }, [b.id]: { name: 'Block' } };
    return JSON.stringify(part);
  });
  await open(json);
  const ids = await pc(() => window.partcraft.regen.bodies.map((b) => b.id));
  const [A, B] = ids;
  ok(ids.length === 2, `two bodies built (${ids.join(', ')})`);
  await partPanel();
  ok((await page.locator('[data-props] [data-body-note]').count()) === 2, 'each body in the list has Add note');
  await page.click(`[data-props] [data-body-note="${B}"]`);
  await page.waitForSelector('[data-note-input]');
  await page.fill('[data-note-input]', 'check the block');
  await page.press('[data-note-input]', 'Enter'); await wait(300);
  let nn = await notes();
  ok(nn.length === 1 && nn[0].kind === 'body' && nn[0].ref.body === B && nn[0].at === undefined && !nn[0].lost, 'a body note with no place');
  ok((await page.textContent('[data-note-row="1"]')).includes('Body: Block'), 'the Notes panel reads Body: Block');
  await partPanel();
  await page.click('[data-note-row="1"]'); await wait(300);
  ok((await pc(() => window.partcraft.ST?.bodyFocus ?? null)) === B || (await page.locator(`[data-props] [data-body-row="${B}"].is-focus`).count()) === 1, 'a click on the note marks that body');
  await shot('mw1148-body-note');
  // the body is gone: lost; undo: found again
  const maker = await pc((id) => id.match(/f\d+/)[0], B);
  await page.click(`[role="treeitem"][data-id="${maker}"]`); await page.keyboard.press('Delete'); await built(); await wait(300);
  for (const b of await page.$$('[data-confirm-ok], [data-dialog-ok]')) await b.click().catch(() => {});
  await built(); await wait(400);
  nn = await notes();
  ok(nn[0].lost === true, 'the body deleted: its note reads Lost');
  await page.keyboard.press('Control+z'); await built(); await wait(400);
  nn = await notes();
  ok(nn[0].lost === false, 'undo: found again');
  // one body only: the choice is not shown
  const one = await pc(() => { const { P, S } = window.partcraft; const part = P.newPart('One'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 }); return JSON.stringify(part); });
  await open(one); await partPanel();
  ok((await page.locator('[data-props] [data-body-note]').count()) === 0, 'one body only: no Add note on a body');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
