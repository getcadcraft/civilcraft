#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
/**
 * browser-sweep-outline.mjs — 0.15 ORS4.24 on the page (mesh kernel): the outline a body sweeps about a line, from the sketch's More menu.
 * A block x 10..40, y 0..20, z 0..10 and a sketch on the Front plane with a line along its y axis: with nothing selected the command says what to
 * select; with the line selected it draws the band the block sweeps (radius 10 to 41.23, length 20) as fixed curves that follow the part;
 * Undo takes them away. No console errors.
 *   node tools/partcraft-test/browser-sweep-outline.mjs [--state <file>] [--out <dir>]
 *   (run one at a time: flock /var/www/CADCRAFT/getcadcraft.com/tmp/pf11-browser.lock nice -n 10 node …)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, tool, shot } = h;

const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const I18N = await import('../../public_html/assets/apps/partcraft/dev/i18n.js');
const SC = await import('../../public_html/assets/apps/partcraft/dev/script.js');
const fs = await import('node:fs');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL('../../public_html/assets/apps/partcraft/dev/lang/en.json', import.meta.url), 'utf8')) });
const text = 'pcscript 1\npart "Block"\nsketch S1\n  on front\n  point p1 10, 0\n  point p2 40, 0\n  point p3 40, 20\n  point p4 10, 20\n  line l1 p1 p2\n  line l2 p2 p3\n  line l3 p3 p4\n  line l4 p4 p1\nextrude E1\n  sketch S1\n  depth 10\n';
const { part } = SC.scriptToPart(text);
const status = async () => (await page.textContent('[data-status]')).trim();
const menu = async (cmd) => { await page.click('[data-sketch-menu] > summary'); await page.click(`[data-sketch-menu] [data-cmd="${cmd}"]`); await page.waitForTimeout(400); };
try {
  await page.keyboard.press('Escape');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), P.toJSON(part));
  await built();
  await page.click('[data-plane="front"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 20, cy: 10, s: 6 }));
  await page.click('[data-sketch-menu] > summary');
  ok(await page.$('[data-sketch-menu] [data-cmd="tool-swept"]') !== null, 'Sketch More lists Swept outline');
  await page.click('[data-sketch-menu] > summary');

  const axisId = await pc(() => { const w = window.partcraft, e = w.editor, id = w.S.addLine(e.sk, [0, -5], [0, 45], { construction: true }).id; e.host.changed(); e.draw(); return id; });
  await menu('tool-swept');
  ok(/Select one line first/.test(await status()), 'with nothing selected it says what to select: ' + await status());

  await pc((id) => { const e = window.partcraft.editor; e.setTool('select'); e.sel = new Set([id]); e.host.changed(); e.draw(); }, axisId);
  await menu('tool-swept');
  const said = await status();
  ok(/^Swept outline: \d+ curves?, within/.test(said), 'it draws the outline: ' + said);
  const curves = await pc(() => window.partcraft.editor.sk.entities.filter((e) => e.cut?.kind === 'sweep').map((e) => ({ type: e.type, axis: e.cut.axis })));
  ok(curves.length >= 4 && curves.every((c) => c.axis.join() === '0,-5,0,50'), 'the curves are fixed curves of a sweep group that remember the axis: ' + curves.length);
  const box = await pc(() => { const w = window.partcraft, sk = w.editor.sk; const pts = sk.entities.filter((e) => e.cut?.kind === 'sweep').flatMap((e) => (e.type === 'line' ? [e.p1, e.p2] : [e.s, e.e].filter(Boolean)).map((id) => w.S.pointXY(sk, id))); const xs = pts.map((p) => Math.abs(p[0])), ys = pts.map((p) => p[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; });
  ok(Math.abs(box.x0 - 10) < 0.1 && Math.abs(box.x1 - Math.hypot(40, 10)) < 0.2 && Math.abs(box.y0) < 0.1 && Math.abs(box.y1 - 20) < 0.1, 'the band is radius 10 to ' + Math.hypot(40, 10).toFixed(2) + ', y 0 to 20: ' + JSON.stringify(box));
  await shot('so-1-band');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  const left = await pc(() => window.partcraft.editor.sk.entities.filter((e) => e.cut?.kind === 'sweep').length);
  ok(left === 0, 'Undo takes the outline away in one step', left);
  const noisy = h.problems.filter((p) => !/429/.test(p));
  ok(noisy.length === 0, 'no console errors' + (noisy.length ? ': ' + noisy.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
