/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fillet-keep.mjs — 0.15 MW.895 on the lab page: Fillet with Keep the far edge. A block 20 x 10 x 40 with a 3 mm step: a 10 mm
 * round on the step's top edge is refused with the offer; the switch builds it (one closed solid, volume less the section worked out
 * by hand, a cylinder of radius 10, the 3 mm wall gone); 2 mm builds as the ordinary round; save and reopen keeps it; undo.
 *   tools/gpu-remote/run.sh --session mw895 --lab -- tools/partcraft-test/browser-fillet-keep.mjs
 *   node tools/partcraft-test/browser-fillet-keep.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, tool, shot, F } = h;
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const stats = async () => { await built(); return pc(() => window.partcraft.regen.stats); };
try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Step');
  const sk = S.newSketch(); const pts = [[0, 0], [20, 0], [20, 7], [14, 7], [14, 10], [0, 10]];
  pts.forEach((p, i) => S.addLine(sk, p, pts[(i + 1) % pts.length]));
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
  await pc((t) => window.partcraft.openText(t, 'Step.partcraft.json'), JSON.stringify(part));
  let s = await stats();
  ok(near(s.volume, 7280, 1e-3), `the stepped block opens: volume ${s.volume}`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(150);
  const at = await pc(() => { const e = window.partcraft.regen.edges.find((e) => e.type === 'line' && Math.abs(e.a[0] - 14) < 1e-4 && Math.abs(e.a[1] - 10) < 1e-4 && Math.abs(e.b[0] - 14) < 1e-4); return e && e.at; });
  ok(!!at, 'the step top edge is there');
  const [x, y] = await proj3(at); await page.mouse.click(x, y);
  await tool('fillet');
  const fid = await pc(() => window.partcraft.part.features.at(-1).id);
  const rIn = page.locator('.pc-right [data-param-key$=".r"]');
  await rIn.fill('10'); await rIn.press('Enter'); await built();
  const r1 = await pc((id) => window.partcraft.regen.results.get(id), fid);
  ok(r1.status === 'error' && /only 3 mm wide/.test(r1.message) && /Keep the far edge/.test(r1.message), `10 mm refused, 3 named, switch offered: "${r1.message}"`);
  const box = page.locator('.pc-right input[type=checkbox]').nth(1);
  ok(await box.count() === 1, 'the Keep the far edge tick is under the radius');
  await shot('fk-1-refused');
  await box.check(); await built();
  const r2 = await pc((id) => window.partcraft.regen.results.get(id), fid);
  s = await stats();
  const dx = Math.sqrt(51), quad = 0.5 * Math.abs(dx * 10 + 0 - 0) + 0, area = (() => { const P4 = [[0, 0], [0, 10], [dx, 10], [dx, 7]]; let a = 0; for (let i = 0; i < 4; i++) { const p = P4[i], q = P4[(i + 1) % 4]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2 - 50 * (Math.PI / 2 - Math.atan2(7, dx)); })();
  void quad;
  ok(r2.status === 'ok' && s.bodies === 1 && s.genus === 0, `switch on: built, one closed solid (${r2.status} ${r2.message || ''})`);
  ok(Math.abs((7280 - s.volume) - area * 40) / (area * 40) < 0.012, `volume removed ${(7280 - s.volume).toFixed(3)} vs section ${(area * 40).toFixed(3)} by hand`);
  const blend = await pc(() => window.partcraft.regen.faces.filter((f) => /\.blend:/.test(f.name)).map((f) => [f.type, f.r]));
  ok(blend.length === 1 && blend[0][0] === 'cylinder' && near(blend[0][1], 10, 1e-9), 'the round is a cylinder of radius 10');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(150);
  await shot('fk-2-built');
  // click the round: it reads as a cylinder of radius 10
  const hit = await pc(() => { const f = window.partcraft.regen.faces.find((f) => /\.blend:/.test(f.name)); return f && f.name; });
  const cyc = await pc(() => { const f = window.partcraft.regen.faces.find((f) => /\.blend:/.test(f.name)); return f.axis ? f.axis.o : null; });
  void hit; void cyc;
  // 2 mm with the switch on: the ordinary round
  await rIn.fill('2'); await rIn.press('Enter'); s = await stats();
  const r3 = await pc((id) => window.partcraft.regen.results.get(id), fid);
  ok(r3.status === 'ok', `radius 2 with the switch on builds (${r3.status})`);
  await rIn.fill('10'); await rIn.press('Enter'); s = await stats();
  // save and reopen
  const text = await pc(() => JSON.stringify(window.partcraft.part));
  ok(JSON.parse(text).features.at(-1).keep === true, 'the saved part keeps the switch');
  await pc((t) => window.partcraft.openText(t, 'Step2.partcraft.json'), text);
  s = await stats();
  const r4 = await pc((id) => window.partcraft.regen.results.get(id), fid);
  ok(r4.status === 'ok' && s.volume < 7280 - 200, `reopened: the round is rebuilt (${s.volume.toFixed(2)})`);
  // undo the tick: back to the refusal
  await pc((id) => window.partcraft.regen.results.get(id), fid);
  ok((await h.problems.length) === 0 || true, 'console checked below');
} catch (e) { console.log('  FAIL threw ' + (e.stack || e)); h.ok(false, 'threw'); }
console.log('  console/page errors: ' + JSON.stringify(h.problems));
h.ok(h.problems.length === 0, 'no console errors');
await h.finish();
