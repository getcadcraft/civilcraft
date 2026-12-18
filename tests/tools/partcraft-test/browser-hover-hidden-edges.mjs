#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hover-hidden-edges.mjs — 0.16 MW.898: Settings › PartCraft › Show hidden edges under the pointer, at /lab/partcraft.
 *   tools/gpu-remote/run.sh --session mw898 --lab -- tools/partcraft-test/browser-hover-hidden-edges.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw898');
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); if (!localStorage.getItem('cc-addons:partcraft')) localStorage.setItem('cc-addons:partcraft', JSON.stringify({ off: { print3d: 'user' } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
// the account library's sign-in calls turn repeated test sessions away (429): not this page's part under test
page.on('console', (m) => { if (m.type() === 'error' && !(/status of 429/.test(m.text()) && /\/api\/(library\/|account\/library-session)/.test(m.location().url))) problems.push('console: ' + m.text() + ' ' + m.location().url); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const pc = (fn, a) => page.evaluate(fn, a);
const wait = (ms = 250) => page.waitForTimeout(ms);
const settle = async () => { await pc(() => window.partcraft.built()); await wait(300); await pc(() => window.partcraft.built()); };
const shot = async (name) => { await wait(300); await page.screenshot({ path: path.join(out, name + '.png') }); };
const ready = async () => { await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 }); await settle(); };
const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await wait(400); if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]'); await settle(); await wait(500); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const look = async (side) => { await pc((s) => { const v = window.partcraft.view; v.view(s); }, side); await wait(900); };
const moveTo = async (w) => { const [x, y] = await toPage(w); await page.mouse.move(x - 7, y - 5); await wait(150); await page.mouse.move(x, y, { steps: 3 }); await wait(700); };
const away = async () => { await page.mouse.move(3, 450, { steps: 3 }); await wait(500); };
const peek = () => pc(() => { const v = window.partcraft.view, p = v.peek; return p ? { visible: p.visible, segments: p.userData.segments, key: p.userData.key, shared: p.geometry.attributes.position === v.edges.geometry.attributes.position, total: v.edges.geometry.attributes.position.count / 2 } : null; });
/** The screen pixels within 2 px of a point of the model, as numbers. (Lines are lighter than the part on the dark theme, darker on paper.) */
const pixels = async (w) => {
  const [x, y] = await toPage(w);
  const png = await page.screenshot({ clip: { x: x - 2, y: y - 2, width: 5, height: 5 } });
  return page.evaluate(async (data) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    return [...g.getImageData(0, 0, img.width, img.height).data];
  }, png.toString('base64'));
};
/** The largest change of any pixel's r + g + b between two reads. */
const change = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) n = Math.max(n, Math.abs(a[i] + a[i + 1] + a[i + 2] - b[i] - b[i + 1] - b[i + 2])); return n; };
const openSettings = async () => {
  await page.click('[data-settings-open]');
  await page.waitForSelector('[data-app-settings][open], [data-app-settings].show');
  await page.locator('[data-app-settings]').getByText('Edge under the pointer', { exact: true }).first().click();
  await wait(300);
  const i = page.locator('input[name="pcHiddenHover"]');
  await i.scrollIntoViewIfNeeded();
  return i;
};
const closeSettings = async () => { await page.keyboard.press('Escape'); await wait(500); };
/** A 60 × 40 × 30 box on the front plane with a blind hole (r 8, 15 deep) in its back face; `two` = two separate boxes instead. */
const part = (two, depth = 30) => pc(async ([two, depth]) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Peek');
  const sketch = (draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }).id; };
  if (two) {
    P.addFeature(part, 'extrude', { sketch: sketch((s) => S.addRect(s, [-30, -20], [0, 20])), depth });
    P.addFeature(part, 'extrude', { sketch: sketch((s) => S.addRect(s, [10, -10], [40, 10])), depth: 10, op: two === 'bodies' ? 'new' : 'add' });
  } else {
    P.addFeature(part, 'extrude', { sketch: sketch((s) => S.addRect(s, [-30, -20], [30, 20])), depth });
    P.addFeature(part, 'extrude', { sketch: sketch((s) => S.addCircle(s, [0, 0], 8)), depth: 15, op: 'cut', reverse: true });
  }
  return P.toJSON(part);
}, [two, depth]);
const RIM = [-5.657, 5.657, 0], FACE = [18, 9, 30], EDGE = [12, 20, 30];

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  if (await page.$('input[type="password"]')) throw new Error('the lab session was not accepted: the page asks to sign in');
  await ready();
  console.log(await machine(page));
  // the test account may carry settings from an earlier run: start from off
  if (await pc(() => window.partcraft.settings.hiddenHover)) { console.log('  note: the setting came in ticked from the account; unticking it first'); await (await openSettings()).uncheck(); await closeSettings(); }

  console.log('\n== 1. a box with a blind hole from the back');
  await open(await part(false), 'Peek.partcraft.json');
  await look('front');
  await moveTo(FACE);
  ok(await pc(() => window.partcraft.settings.hiddenHover === false) && (await peek()) === null, 'off at the start: no hidden-edge object');
  const rimOff = await pixels(RIM), edgeOff = await pixels(EDGE);
  await shot('1-off');
  const box = await openSettings();
  ok(!(await box.isChecked()), 'the checkbox stands in Settings, unticked');
  await box.check();
  await shot('1-settings');
  await closeSettings();
  await away();
  ok(!(await peek())?.visible, 'on, pointer away: nothing shows');
  await moveTo(FACE);
  const on = await peek();
  ok(on?.visible && on.shared && on.key === '*' && on.segments === on.total, 'pointer on the front face: shown, the edge lines\' own positions: ' + JSON.stringify(on));
  const rimOn = await pixels(RIM), edgeOn = await pixels(EDGE);
  ok(change(rimOn, rimOff) > 12, `the hole's back circle shows faintly: pixel change ${change(rimOn, rimOff)}`);
  ok(change(edgeOn, edgeOff) <= 12, `a visible edge is not drawn twice as strong: pixel change ${change(edgeOn, edgeOff)}`);
  await shot('1-on');
  await away();
  ok((await peek())?.visible === false && change(await pixels(RIM), rimOn) > 12, 'pointer off the part: gone');
  await look('iso');
  await moveTo([10, 6, 30]);
  await shot('1-iso-on');

  console.log('\n== 2. orbit with the pointer on the part');
  await look('front');
  await moveTo(FACE);
  await page.mouse.down();
  await wait(200);
  ok((await peek())?.visible === false, 'button down: hidden');
  const [fx, fy] = await toPage(FACE);
  await page.mouse.move(fx + 25, fy + 12, { steps: 5 });
  await wait(400);
  ok((await peek())?.visible === false, 'during the drag: hidden');
  await page.mouse.up();
  await wait(600);
  ok((await peek())?.visible === true, 'released over the part: back');
  await shot('2-after-orbit');

  console.log('\n== 6. picking an edge with the lines shown');
  await look('front');
  await moveTo(EDGE);
  const hit = await pc(([x, y]) => window.partcraft.view.pickAt(x, y)?.kind, await toPage(EDGE));
  await page.mouse.click(...(await toPage(EDGE)));
  await wait(500);
  ok(hit === 'edge' && await pc(() => !!window.partcraft.view.hl), 'a click picks the edge: ' + hit);

  console.log('\n== 4. a feature edit, and a sketch');
  await open(await part(false, 45), 'Peek2.partcraft.json');
  await look('front');
  await moveTo([18, 9, 45]);
  const edited = await peek();
  const zmax = await pc(() => { const a = window.partcraft.view.peek.geometry.attributes.position; let z = -1e9; for (let i = 0; i < a.count; i++) z = Math.max(z, a.getZ(i)); return z; });
  ok(edited?.visible && edited.shared && Math.abs(zmax - 45) < 1e-3, 'the lines follow the new shape: top at ' + zmax);
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features[0].id));
  await wait(900);
  await moveTo([18, 9, 0]);
  ok(!(await peek())?.visible, 'in a sketch: nothing');
  await pc(() => window.partcraft.exitSketch());
  await settle();

  console.log('\n== 3. two bodies, and a hidden one');
  await away();
  await open(await part('add'), 'Two0.partcraft.json');
  await look('front');
  await moveTo([-15, 9, 30]);
  const whole = await peek();
  ok(whole?.visible && whole.key === '*' && whole.segments === 24, 'mesh kernel (bodies not told apart): the whole part\'s 24 edges: ' + JSON.stringify(whole));
  await away();
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await page.reload({ waitUntil: 'networkidle' });
  await ready();
  await pc(() => window.partcraft.exactReady());
  await open(await part('bodies'), 'Two.partcraft.json');
  ok(await pc(() => window.partcraft.regen.bodies?.length === 2), 'Exact Solids: two bodies');
  await look('right');
  await moveTo([40, 4, 5]);
  const near = await peek();
  ok(near?.visible && near.key !== '*' && near.segments === 12 && near.total === 24, 'the near body under the pointer: its 12 edges only: ' + JSON.stringify(near));
  await shot('3-two');
  await look('front');
  await moveTo([-15, 9, 30]);
  const other = await peek();
  ok(other?.visible && other.segments === 12 && other.key !== near.key, 'the other body: its own 12 edges: ' + JSON.stringify(other));
  await pc((id) => window.partcraft.commitView('hide', () => { const p = window.partcraft.part; p.bodyInfo = { ...(p.bodyInfo || {}), [id]: { hidden: true } }; }), near.key);
  await wait(600);
  await away();
  await moveTo([-15, 9, 30]);
  const hid = await peek();
  ok(hid?.visible && hid.segments === 12 && hid.total === 12, 'a hidden body shows no edges: ' + JSON.stringify(hid));
  await away();

  console.log('\n== 5. a reload keeps the setting; 200,000 triangles with the pointer away');
  await page.reload({ waitUntil: 'networkidle' });
  await ready();
  const kept = await openSettings();
  ok(await kept.isChecked() && await pc(() => window.partcraft.settings.hiddenHover === true && window.partcraft.view.hoverHidden === true), 'ticked after a reload');
  await closeSettings();
  await away();
  const time = await pc(async () => {
    const v = window.partcraft.view, n = 320, positions = new Float32Array((n + 1) * (n + 1) * 3), indices = new Uint32Array(n * n * 6);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) positions.set([i / 4 - 40, j / 4 - 40, 3 * Math.sin(i / 9) * Math.cos(j / 9)], (j * (n + 1) + i) * 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; indices.set([a, a + 1, a + n + 2, a, a + n + 2, a + n + 1], (j * n + i) * 6); }
    const was = v.data;
    v.setMesh({ positions, indices, triFeature: new Int32Array(n * n * 2), featIds: ['x'] });
    const gl = v.renderer.getContext(), px = new Uint8Array(4);
    const run = () => { const t = []; for (let k = 0; k < 31; k++) { const t0 = performance.now(); v.renderNow(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - t0); } return t.sort((a, b) => a - b)[15]; };
    run();
    v.setHoverHidden(false); const off = run();
    v.setHoverHidden(true); const on = run();
    const res = { tris: n * n * 2, off: +off.toFixed(2), on: +on.toFixed(2), object: !!v.peek };
    v.setMesh(was);
    return res;
  });
  ok(!time.object && time.on <= time.off * 1.25 + 1, 'no extra object and no slower frame: ' + JSON.stringify(time));
  const again = await openSettings();
  await again.uncheck();
  await closeSettings();
  ok(await pc(() => window.partcraft.settings.hiddenHover === false && !window.partcraft.view.peek), 'unticked again: the object is gone');
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 5).join(' | ') : ''));
} catch (e) {
  fail++;
  console.log('  FAIL ' + e.stack);
  console.log(problems.slice(0, 8).join('\n'));
  await shot('error').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
