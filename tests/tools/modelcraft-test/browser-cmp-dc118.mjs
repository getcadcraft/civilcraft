#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cmp-dc118.mjs — DC.118 (0.12 comparison build, lane model-detail): ModelCraft's Loop cut in the real /lab page. A
 * cylinder is made with the Circle and Push/pull tools by mouse, the Loop cut button is pressed, the pointer is put on the
 * side, the dashed preview is read from the tool, and clicks, the wheel, the value box (40%, a distance, 3s) and undo are used
 * as a person would. A band is then pushed out. Results read back from the model.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/modelcraft-test/browser-cmp-dc118.mjs [--row DC.118] [--shots dir]
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = flag('--shots', null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', locale: 'en-GB' });   // millimeters; lengths are typed with their unit anyway
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* private window */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|429|Too Many/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
const mc = (fn, arg) => page.evaluate(fn, arg);
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
/** A model point to page pixels (the view's own camera, so a click lands where the point is drawn). */
const scr = (p) => mc((p) => { const r = window.modelcraft.ui.over.getBoundingClientRect(), q = window.modelcraft.cam.project(p); return { x: r.left + q[0], y: r.top + q[1] }; }, p);
const hover = async (p, dx = 0) => { const s = await scr(p); await page.mouse.move(s.x + dx - 6, s.y + 2); await page.mouse.move(s.x + dx, s.y, { steps: 3 }); await wait(150); return s; };
const click = async (p, dx = 0) => { const s = await hover(p, dx); await page.mouse.down(); await page.mouse.up(); await wait(250); return s; };
const tool = async (name) => { await mc((n) => document.querySelector('[data-tool="' + n + '"]').click(), name); await wait(150); };
const typeValue = async (text) => { await mc(() => window.modelcraft.ui.over.focus()); await page.keyboard.type(text); await page.keyboard.press('Enter'); await wait(300); };
const faces = () => mc(() => window.modelcraft.model.root.faces.size);
/** Closed solid: every edge has exactly two faces (the model's own test, computed here from the page's model). */
const closed = () => mc(() => {
  const d = window.modelcraft.model.root, n = new Map();
  for (const f of d.faces.values()) for (const l of f.loops) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], k = a < b ? a + ',' + b : b + ',' + a; n.set(k, (n.get(k) || 0) + 1); }
  return n.size > 0 && [...n.values()].every((c) => c === 2);
});
const zLevels = () => mc(() => [...new Set([...window.modelcraft.model.root.verts.values()].map((p) => +p[2].toFixed(5)))].sort((a, b) => a - b));
const cutState = () => mc(() => { const t = window.modelcraft.tools.tool; return { name: window.modelcraft.tools.name, lines: t.plan ? t.plan.lines.length : 0, cuts: window.modelcraft.tools.loopCuts || 1, t: t.t, target: t.target }; });
const undo = async () => { await mc(() => document.querySelector('[data-act="undo"]').click()); await wait(250); };

try {
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 40000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  ok(problems.length === 0, 'the page opens with no console or page errors', problems.slice(0, 2).join(' | '));

  // the button is in the Modify group, with a title and a name
  const btn = await mc(() => { const b = document.querySelector('[data-tool="loopcut"]'); return b ? { title: b.title, text: (b.textContent || '').trim(), group: b.closest('[role="group"]')?.getAttribute('aria-label') || '', vis: !!(b.offsetWidth || b.offsetHeight) } : null; });
  ok(btn && btn.title.length > 20 && /Loop cut/i.test(btn.title + btn.text), 'the toolbar has a Loop cut button with a tooltip', JSON.stringify(btn));
  ok(btn && /modify/i.test(btn.group), 'it sits in the Modify group', btn && btn.group);

  // a cylinder the way a person makes it: Circle, a click for the centre, the radius typed; Push/pull the disc, the height typed
  await mc(() => { const c = window.modelcraft.cam; c.eye = [0.4, -7, 3.2]; c.target = [0, 0, 1.4]; c.clip(40); window.modelcraft.view.invalidate(); });
  await wait(300);
  await tool('circle');
  await click([0, 0, 0]);
  await typeValue('0.5m');
  ok(await faces() === 1, 'Circle: one disc on the ground');
  await tool('push');
  await hover([0, 0, 0]); await hover([0.1, 0.1, 0]);
  await click([0.1, 0.1, 0]);
  await mc(() => window.modelcraft.ui.over.focus());
  await page.keyboard.type('3m'); await page.keyboard.press('Enter'); await wait(400);
  const sides = await mc(() => { const d = window.modelcraft.model.root; return { f: d.faces.size, quads: [...d.faces.values()].filter((f) => f.loops[0].length === 4).length }; });
  ok(sides.quads >= 12 && sides.f === sides.quads + 2, `Push/pull makes the cylinder: ${sides.quads} four-sided sides and two caps`);
  ok(await closed(), 'a closed solid');
  const F0 = await faces(), Q = sides.quads;
  await mc(() => window.modelcraft.view.invalidate());
  await shot('1-cylinder');

  // Loop cut: point at the side (the seams are smooth, so the face stands for them)
  await tool('loopcut');
  ok((await cutState()).name === 'loopcut', 'the Loop cut button starts the tool');
  const mid = [0.005, -0.4999, 1.9];
  await hover(mid, 3);
  let st = await cutState();
  ok(st.target !== null && st.lines === Q, `pointing at the side previews the cut through all ${Q} faces of the ring (${st.lines} dashed lines)`);
  await shot('2-preview');
  await click(mid, 3);
  ok(await faces() === F0 + Q, `a click cuts: ${F0} faces become ${await faces()}`);
  ok(await closed(), 'still one closed solid');
  const lv = await zLevels();
  ok(lv.length === 3, `one new level of corners round the cylinder (levels ${lv.join(', ')})`);
  ok(await mc(() => window.modelcraft.host.sel.length) >= Q, 'the new edges are selected');
  await shot('3-cut');
  await undo();
  ok(await faces() === F0, 'one undo takes the whole cut back');

  // the wheel: more cuts
  await tool('loopcut');
  await hover(mid, 3);
  await page.mouse.wheel(0, -120); await wait(200);
  st = await cutState();
  ok(st.cuts === 2 && st.lines === 2 * Q, `the wheel makes it 2 cuts (${st.lines} dashed lines)`);
  await click(mid, 3);
  ok(await faces() === F0 + 2 * Q && (await zLevels()).length === 4, 'a click makes the two cuts, equal parts');
  await undo();
  await mc(() => { window.modelcraft.tools.loopCuts = 1; });

  // typed: a share
  await tool('loopcut');
  await hover([0.005, -0.4999, 2.4], 3);
  await typeValue('40%');
  const zs = await zLevels();
  ok(await faces() === F0 + Q && zs.length === 3 && (Math.abs(zs[1] - 1.2) < 1e-4 || Math.abs(zs[1] - 1.8) < 1e-4), `typing 40% cuts at 40% of the height from the nearer end (levels ${zs.join(', ')})`);
  await undo();

  // typed: a distance, then a number of cuts
  await tool('loopcut');
  await hover([0.005, -0.4999, 0.5], 3);
  await typeValue('0.3m');
  const zd = await zLevels();
  ok(await faces() === F0 + Q && zd.some((z) => Math.abs(z - 0.3) < 1e-4), `typing a distance 0.3 cuts that far from the nearer end (levels ${zd.join(', ')})`);
  await undo();
  await tool('loopcut');
  await hover(mid, 3);
  await typeValue('3s');
  ok(await faces() === F0 + 3 * Q && (await zLevels()).length === 5, 'typing 3s cuts three equal parts at once');
  await shot('4-three-cuts');
  await mc(() => { window.modelcraft.tools.loopCuts = 1; });

  // a band can be pushed out
  await tool('push');
  const bandAt = [0.005, -0.4999, 1.1];
  await hover(bandAt, 3);
  await click(bandAt, 3);
  await mc(() => window.modelcraft.ui.over.focus());
  await page.keyboard.type('0.05m'); await page.keyboard.press('Enter'); await wait(400);
  ok(await closed() && await faces() > F0 + 3 * Q, `a band face pushed out with Push/pull: a closed solid with more faces (${await faces()})`);
  await shot('5-band-pushed');

  ok(problems.length === 0, 'no console or page errors in the whole run', problems.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL run stopped: ' + e.message);
  await shot('error').catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
