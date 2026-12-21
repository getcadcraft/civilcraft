#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-display-style.mjs — 0.16 ORS4.33 on https://getcadcraft.com/lab/partcraft: View > Shaded with edges / Shaded, no edges / Hidden line /
 * Wireframe / See-through. A box in the isometric view; each style is chosen with a real click on the View menu; the pixels in the middle of a
 * face say what is drawn (the face color, the background, a see-through mix) and the edges are looked for along the outline; a click in the
 * middle of the box picks its face in every style (picking is unchanged).
 *   node tools/partcraft-test/browser-display-style.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/ors433/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, shot } = h;
const part = { format: 'partcraft', version: 2, name: 'Block', units: 'mm', resolution: 64, seq: 3, rollback: null, features: [{ id: 'f1', type: 'shape', kind: 'box', name: 'Box1', plane: { kind: 'base', name: 'top' }, at: [0, 0], op: 'add', length: 60, width: 40, height: 30, centred: false }] };
const style = async (cmd) => { await page.evaluate((c) => { const m = [...document.querySelectorAll('details.pc-menu')].find((d) => d.querySelector(`[data-cmd="${c}"]`)); m.open = true; m.querySelector(`[data-cmd="${c}"]`).click(); m.open = false; }, cmd); await page.waitForTimeout(250); };
/** What the render says: the center pixel of the canvas and how many pixels differ from the background (edge lines count). */
const look = () => pc(() => {
  const v = window.partcraft.view; v.render();
  const c = v.canvas, g = document.createElement('canvas'); g.width = c.width; g.height = c.height;
  const x = g.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, g.width, g.height).data, cx = Math.floor(g.width / 2), cy = Math.floor(g.height / 2);
  const px = (X, Y) => { const i = (Y * g.width + X) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const bg = px(4, 4); let diff = 0, dark = 0;
  for (let i = 0; i < d.length; i += 4) { if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 24) diff++; if (d[i] + d[i + 1] + d[i + 2] < 150) dark++; }
  return { mid: px(cx, cy), bg, diff, dark, style: c.dataset.displayStyle, meshVisible: v.mesh.visible, edgesVisible: v.edges.visible };
});
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
try {
  await pc((t) => window.partcraft.openText(t, 'T.partcraft.json'), JSON.stringify(part)); await pc(() => window.partcraft.built());
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit?.(); }); await page.waitForTimeout(300);
  const cmds = await page.$$eval('[data-cmd^="view-style-"]', (b) => b.map((x) => x.dataset.cmd + ':' + x.textContent.trim()).join(' | '));
  console.log('   ' + cmds);
  ok(/view-style-shaded:Shaded with edges/.test(cmds) && /view-style-wire:Wireframe/.test(cmds) && /view-style-hidden:Hidden line/.test(cmds) && /view-style-see:See-through/.test(cmds) && /view-style-plain:Shaded, no edges/.test(cmds), 'the View menu lists the five display styles');
  const A = await look(); await shot('style-1-shaded');
  ok(A.style === 'shaded' && dist(A.mid, A.bg) > 40 && A.meshVisible && A.edgesVisible, 'Shaded with edges: the face is drawn (' + A.mid + ' on ' + A.bg + ')');
  await style('view-style-plain'); const B = await look(); await shot('style-2-plain');
  ok(B.style === 'plain' && !B.edgesVisible && B.dark < A.dark, 'Shaded, no edges: no edge lines (' + B.dark + ' dark pixels, were ' + A.dark + ')');
  await style('view-style-wire'); const W = await look(); await shot('style-3-wire');
  ok(W.style === 'wire' && !W.meshVisible && dist(W.mid, W.bg) < 12 && W.edgesVisible && W.dark > 100, 'Wireframe: the face is not drawn (middle = background) and the edges are (' + W.dark + ' dark pixels)');
  await style('view-style-hidden'); const H1 = await look(); await shot('style-4-hidden');
  ok(H1.style === 'hidden' && dist(H1.mid, H1.bg) < 12 && H1.dark > 100 && H1.dark < W.dark, 'Hidden line: faces hide the back edges without being drawn (' + H1.dark + ' dark pixels < ' + W.dark + ' of the wireframe)');
  await style('view-style-see'); const S = await look(); await shot('style-5-see');
  ok(S.style === 'see' && dist(S.mid, S.bg) > 6 && dist(S.mid, S.bg) < dist(A.mid, A.bg) - 10, 'See-through: the face is a lighter mix (' + S.mid + ' between ' + S.bg + ' and ' + A.mid + ')');
  // picking is unchanged in every style
  for (const [cmd, nm] of [['view-style-wire', 'wireframe'], ['view-style-hidden', 'hidden line'], ['view-style-see', 'see-through'], ['view-style-shaded', 'shaded']]) {
    await style(cmd);
    const hit = await pc(() => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = v.pickAt(r.left + r.width / 2, r.top + r.height / 2, {}); return p ? p.kind : null; });
    ok(hit === 'face', 'picking in ' + nm + ': the middle of the box picks a face (' + hit + ')');
  }
  // a rebuild keeps the style
  await style('view-style-wire'); await pc(() => window.partcraft.part && window.partcraft.regen && window.partcraft.commit?.call); 
  await pc(() => { const f = window.partcraft.part.features[0]; f.length = 70; window.partcraft.rebuild?.(); }); await pc(() => window.partcraft.built()); await page.waitForTimeout(300);
  const R = await look(); ok(R.style === 'wire' && !R.meshVisible, 'a rebuild of the part keeps Wireframe');
  await style('view-style-shaded');
  ok(h.problems.length === 0, 'no console errors ' + h.problems.join(' / '));
} catch (e) { await h.failed(e); }
await h.finish();
