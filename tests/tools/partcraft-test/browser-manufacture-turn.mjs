#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-manufacture-turn.mjs — MW.476 lane 3 and the brief's acceptance on a rounded body, at /lab/partcraft, by clicks: a spindle
 * (rounded on top and underneath, 80 x 30 x 30) in a 100 x 70 x 32 stock. A job is posted with one side first; then Two sides (two pins
 * proposed on the turning line), 3D roughing and parallel finishing on each side, pins dragged, added and deleted in the view, the two
 * files, the simulation with the turn (slider mark, stock after side A, then turned over, a time per side and in total, no gouge), the
 * simulation window, save and reopen, and Two sides off posting the same G-code as before.
 *   tools/gpu-remote/run.sh --session mw476 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-manufacture-turn.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';   // runs here and on the workstation

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18N = await import(pathToFileURL(DEV + 'i18n.js').href);
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const load = (f) => import(pathToFileURL(DEV + f).href);
const P = await load('part.js'), S = await load('sketch.js'), C = await load('cam.js');

const part = P.newPart('Spindle');
const sk = S.newSketch();
const cy = -(40 * 40 - 15 * 15) / 30;   // the arc through (±40, 0) and (0, 15)
S.addArc(sk, [0, cy], [40, 0], [-40, 0]);
const axis = S.addLine(sk, [-40, 0], [40, 0]);
const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
P.addFeature(part, 'revolve', { sketch: s1.id, axis: axis.id ?? axis, op: 'add', angle: 360 });
const study = C.newStudy();
study.setup.stock = { ...study.setup.stock, mode: 'fixed', kind: 'box', size: [100, 70, 32], top: 1 };
part.studies = { manufacture: study };

const out = process.env.CC_OUT || path.join(REPO, 'tmp/mw476'); fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('pc.mfg.simwin'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') });
const downloads = [];
page.on('download', (d) => downloads.push(d));

const man = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)));
const pins = async () => (await man()).setup.sides.pins || [];
/** Wait until the toolpaths of the study as it is now are made. */
const settled = async () => {
  await page.waitForTimeout(600);
  await page.waitForFunction(() => !/Generating|Calculating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 600000 });
  await page.waitForTimeout(400);
};
const waitCard = () => page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating|Calculating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 600000 });
const post = async (n, name) => {
  downloads.length = 0;
  await page.click('[data-mpost]');
  // 0.16 MW.901: when the check has open findings Post holds the program: say what, and post anyway
  await page.waitForTimeout(900);
  if (await page.locator('dialog [data-mhold]').count()) { console.log('  note held: ' + (await page.textContent('dialog [data-mhold]'))); await page.click('dialog button[data-key="anyway"]'); }
  const t0 = Date.now(); while (downloads.length < n && Date.now() - t0 < 30000) await page.waitForTimeout(200);
  await page.waitForTimeout(600);
  const texts = [];
  for (let i = 0; i < downloads.length; i++) { const f = path.join(out, `${name}-${i}.nc`); await downloads[i].saveAs(f); texts.push({ name: downloads[i].suggestedFilename(), text: fs.readFileSync(f, 'utf8') }); }
  return texts;
};
const addOp = async (type) => {
  const n = (await man()).ops.length;
  await page.click('[data-mtab="ops"]');
  if (type === 'parallel') await page.click('.pc-tools [data-cmd="manufacture-parallel"]');
  else {
    if (!(await page.isVisible(`[data-madd="${type}"]`))) await page.click('.pc-tools [data-cmd="manufacture-more"]');
    await page.click(`[data-madd="${type}"]`);
  }
  await page.waitForFunction((n) => window.partcraft.part.studies.manufacture.ops.length === n + 1, n);
  await settled();
};
/** Screen point of pin handle i (its world position is in the overlay). */
const pinScreen = (i) => pc((i) => {
  const v = window.partcraft.view, g = v.overlays.get('manufacture-pins');
  const dots = [];
  g.traverse((o) => { if (o.isPoints) { const a = o.geometry.getAttribute('position'); for (let k = 0; k < a.count; k++) dots.push([a.getX(k), a.getY(k), a.getZ(k)]); } });
  v.camera.updateMatrixWorld(true);
  const V3 = v.camera.position.constructor, r = v.canvas.getBoundingClientRect();
  return dots.map((p) => { const q = new V3(...p).project(v.camera); return { world: p, at: [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height] }; });
}, i);
const screenOf = (w) => pc((w) => { const v = window.partcraft.view; v.camera.updateMatrixWorld(true); const V3 = v.camera.position.constructor, q = new V3(...w).project(v.camera), r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, w);
const ax = C.AXES['+y'];
const shifted = (w, dx, dy) => [0, 1, 2].map((k) => w[k] + ax.x[k] * dx + ax.y[k] * dy);
/** The handle of the pin whose work [x, y] is p (handles are drawn selected ones last). */
const handleOf = async (p) => {
  const list = await pins(), h = await pinScreen(0);
  const zero = h.map((d) => d.world);
  // the world position of work (0,0) on the top, from the first pin: every handle is a pin
  let best = null;
  for (const d of zero) {
    const wx = d[0] * ax.x[0] + d[1] * ax.x[1] + d[2] * ax.x[2], wy = d[0] * ax.y[0] + d[1] * ax.y[1] + d[2] * ax.y[2];
    for (const q of list) {
      const offx = wx - q[0], offy = wy - q[1];
      const fits = list.every((o) => zero.some((z) => Math.abs(z[0] * ax.x[0] + z[1] * ax.x[1] + z[2] * ax.x[2] - offx - o[0]) < 0.05 && Math.abs(z[0] * ax.y[0] + z[1] * ax.y[1] + z[2] * ax.y[2] - offy - o[1]) < 0.05));
      if (fits && !best) best = { offx, offy };
    }
  }
  const i = zero.findIndex((z) => Math.abs(z[0] * ax.x[0] + z[1] * ax.x[1] + z[2] * ax.x[2] - best.offx - p[0]) < 0.05 && Math.abs(z[0] * ax.y[0] + z[1] * ax.y[1] + z[2] * ax.y[2] - best.offy - p[1]) < 0.05);
  return h[i];
};
const drag = async (from, to) => {
  await page.mouse.move(from[0], from[1]); await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(from[0] + (to[0] - from[0]) * k / 12, from[1] + (to[1] - from[1]) * k / 12);
  await page.mouse.up();
  await settled();   // the paths of the edited study are made again before the next step reads the view or the status
};
const statusNow = () => page.textContent('[data-status]');
const near = (a, b, e = 0.6) => Math.abs(a - b) <= e;

try {
  console.log('\n== MW.476: a rounded body cut from both sides');
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await pc(() => window.partcraft.built());
  await pc((t) => window.partcraft.openText(t, 'Spindle.partcraft.json'), JSON.stringify(part));
  await pc(() => window.partcraft.built());
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.waitForSelector('[data-mtab="setup"]');

  // one side first: the job to compare with at the end
  await addOp('parallel');
  await waitCard();
  ok((await page.locator('[data-mtimeside]').count()) === 0 && (await page.locator('[data-mturn]').count()) === 0, 'Two sides off: one time, no turn mark');
  const before = await post(1, 'before');
  ok(before.length === 1, 'one-side job posts one file: ' + before.map((f) => f.name).join());

  // 1. two sides
  await page.click('[data-mtab="setup"]');
  await page.check('[data-msides="on"]');
  await page.waitForFunction(() => !!window.partcraft.part.studies.manufacture.setup.sides);
  let p = await pins();
  ok(p.length === 2 && near(p[0][1], 35, 0.01) && near(p[1][1], 35, 0.01) && p[0][0] < 10 && p[1][0] > 90, 'two pins proposed on the turning line outside the part: ' + JSON.stringify(p));
  ok((await man()).tools.some((t) => t.kind === 'drill' && t.d === 6), 'a 6 mm drill is added for the pin holes');
  await page.fill('[data-msides="overlap"]', '3'); await page.press('[data-msides="overlap"]', 'Enter');
  await page.waitForFunction(() => window.partcraft.part.studies.manufacture.setup.sides.overlap === 3);

  // 2. roughing and finishing on each side
  await page.click('[data-mtab="ops"]');
  await addOp('rough3d');
  await page.click('[data-mup]');   // roughing before the finishing
  await settled();
  await addOp('rough3d');
  await page.selectOption('[data-mopside]', 'b'); await settled();
  await addOp('parallel');
  await page.selectOption('[data-mopside]', 'b'); await settled();
  await waitCard();
  const ops = (await man()).ops.map((o) => o.type + ':' + (o.side || 'a'));
  ok(ops.join() === 'rough3d:a,parallel:a,rough3d:b,parallel:b', 'operations: ' + ops.join(', '));
  ok((await page.locator('[data-mside]').count()) === 2, 'the list is headed Side A and Side B');
  const turned = () => pc(() => !!window.partcraft.view.overlays.get('manufacture-turned'));
  ok(await turned(), 'with a Side B operation selected the view shows the part turned over');
  await shot('turn-1-side-b');

  // 3. pins in the view
  await page.click('[data-mtab="setup"]');
  await page.waitForTimeout(800);
  await pc(() => { const v = window.partcraft.view; const V3 = v.camera.position.constructor; v.lookAlong(new V3(0, 1, 0), new V3(0, 0, -1)); v.fit?.(); });
  await page.waitForTimeout(800);
  p = await pins();
  let h = await handleOf(p[0]);
  await drag(h.at, await screenOf(shifted(h.world, 0, 20)));
  let q = await pins();
  const off = q.filter((o) => Math.abs(o[1] - 35) > 1);
  ok(q.length === 3 && off.length === 2 && near(off[0][1] + off[1][1], 70, 0.05) && near(off[0][0], off[1][0], 0.05), 'a pin dragged off the line: a twin appears mirrored across it: ' + JSON.stringify(q));
  await shot('turn-2-twin');
  const upper = off.find((o) => o[1] > 35);
  h = await handleOf(upper);
  await drag(h.at, await screenOf(shifted(h.world, 0, 6)));
  q = await pins();
  const off2 = q.filter((o) => Math.abs(o[1] - 35) > 1);
  ok(q.length === 3 && off2.length === 2 && near(off2[0][1] + off2[1][1], 70, 0.05) && Math.max(off2[0][1], off2[1][1]) > upper[1] + 4, 'drag one, both move: ' + JSON.stringify(off2));
  h = await handleOf(off2[0]);
  await page.mouse.click(h.at[0], h.at[1]); await page.waitForTimeout(600);
  await settled();
  await page.keyboard.press('Delete'); await settled();
  q = await pins();
  ok(q.length === 1 && near(q[0][1], 35, 0.05), 'delete one, both go: ' + JSON.stringify(q));
  // onto the part
  h = await handleOf(q[0]);
  await drag(h.at, await screenOf(shifted(h.world, 50 - q[0][0], 0)));
  const after = await pins();
  const status = await statusNow();
  ok(JSON.stringify(after) === JSON.stringify(q) && /on the part/.test(status), 'a pin dragged onto the part is refused with the reason: "' + status.trim() + '"');
  // a click on the stock adds one: the other end of the turning line
  h = await handleOf(q[0]);
  await page.mouse.click(...(await screenOf(shifted(h.world, 100 - 2 * q[0][0], 0))));
  await settled();
  q = await pins();
  ok(q.length === 2 && q.every((o) => near(o[1], 35, 0.6)) && q.some((o) => o[0] > 90), 'a click on the stock adds a pin: ' + JSON.stringify(q));
  ok((await page.locator('[data-mpinwhy]').count()) === 0, 'neither pin is refused');
  await shot('turn-3-pins');
  await page.click('[data-mtab="ops"]');
  await settled(); await waitCard();

  // 4. the two files
  const two = await post(2, 'two');
  ok(two.length === 2 && /-side-a\./.test(two[0].name) && /-side-b\./.test(two[1].name), 'Post: two files: ' + two.map((f) => f.name).join(', '));
  if (two.length === 2) {
    const zs = (t) => [...t.matchAll(/^(?!\().*?\bZ(-?\d+(?:\.\d+)?)/gm)].map((m) => Number(m[1]));
    ok(/Pin holes/.test(two[0].text) && !/Pin holes/.test(two[1].text), 'the side A file has the pin holes, side B none');
    const lines = two[1].text.split('\n');
    ok(/turn the stock over about the X axis/.test(lines[0]) && lines[1] === 'M0', 'side B starts with the turn-over comment and the stop: ' + lines.slice(0, 2).join(' | '));
    // stock-top-min origin: part from -1 to -31, split -16, overlap 3: no side goes below -19
    const lowB = Math.min(...zs(two[1].text));
    // the pin drilling is meant to go through the stock: leave its block out (from its comment to the next tool change)
    const afterPins = two[0].text.slice(two[0].text.indexOf('(Tool change', two[0].text.indexOf('(Tool change', two[0].text.indexOf('Pin holes')) + 1));
    const lowA = Math.min(...zs(afterPins));
    // the meshed body is a little under 30 high, so the split is a little above -16: each side stops 3 past it (in its own frame,
    // so the two floors add up to the stock's height plus twice the overlap: 32 + 6)
    ok(lowB >= -19.15 && lowA >= -19.15 && Math.abs(lowA + lowB + 38) < 0.02, `no cut deeper than the split plus the overlap: side A ${lowA}, side B ${lowB}`);
  }

  // 5. simulate
  await page.click('.pc-tools [data-cmd="manufacture-simulate"]');
  await settled(); await waitCard();
  const card = await pc(() => ({ a: +document.querySelector('[data-mtimeside="a"]')?.dataset.seconds, b: +document.querySelector('[data-mtimeside="b"]')?.dataset.seconds, total: +document.querySelector('[data-mtime]')?.dataset.mtime, gouges: document.querySelector('[data-mgouges]')?.dataset.mgouges, sides: document.querySelector('[data-mgougesides]')?.textContent, turn: +document.querySelector('[data-mturn]')?.dataset.mturn, n: +document.querySelector('[data-mplay]').max, text: document.querySelector('[data-mprogram] dl').textContent }));
  ok(card.a > 0 && card.b > 0 && Math.abs(card.a + card.b - card.total) <= 1, `a time for Side A (${card.a} s), Side B (${card.b} s) and the total (${card.total} s)`);
  ok(card.gouges === '0', 'no gouge on this job (' + card.sides + ')');
  ok(card.turn > 0 && card.turn < card.n && await page.isVisible('[data-mturn]'), `the slider has a mark at the turn: move ${card.turn} of ${card.n}`);
  const stockOf = () => pc(() => window.partcraft.view.overlays.get('manufacture-stock')?.userData.stockOf);
  const seek = async (k) => { await pc((k) => { const s = document.querySelector('[data-mplay]'); s.value = String(k); s.dispatchEvent(new Event('input', { bubbles: true })); }, k); await page.waitForTimeout(900); };
  await pc(() => { const v = window.partcraft.view; const V3 = v.camera.position.constructor; v.lookAlong(new V3(-0.6, -0.55, -0.6), new V3(0, 1, 0)); v.fit?.(); });
  await seek(card.turn - 1);
  ok((await stockOf()) === 'a' && !(await turned()), 'in side A: the stock side A leaves, the part as it lies');
  await shot('turn-4-after-a');
  ok(/Side A/.test(await page.textContent('[data-mwhere]')), 'the playback line names Side A');
  await seek(card.n);
  ok((await stockOf()) === 'both' && await turned(), 'past the turn: turned over, the stock cut from both sides');
  ok(/Side B/.test(await page.textContent('[data-mwhere]')), 'the playback line names Side B');
  await shot('turn-5-end');
  await page.click('[data-mshowpaths]'); await page.waitForTimeout(600);
  await shot('turn-6-end-no-paths');
  await page.click('[data-mshowpaths]');

  // the window
  await page.click('[data-msimwin-open]');
  await page.waitForSelector('[data-msimwin]');
  const winTurn = await pc(() => +document.querySelector('.pc-simwin-turn').dataset.msimwinTurn);
  ok(winTurn === card.turn && await page.isVisible('.pc-simwin-turn'), 'the simulation window marks the turn too');
  const winSeek = (k) => pc((k) => { const s = document.querySelector('[data-msimwin] input[type="range"]'); s.value = String(k); s.dispatchEvent(new Event('input', { bubbles: true })); }, k);
  const winSide = () => pc(() => document.querySelector('[data-msimwin] canvas').dataset.side);
  await winSeek(card.turn); await page.waitForTimeout(500);
  const sideAtTurn = await winSide();
  await winSeek(card.n); await page.waitForTimeout(800);
  ok(sideAtTurn === 'a' && (await winSide()) === 'b', 'the window shows side A up to the turn and the turned stock after it');
  await shot('turn-7-window');
  await page.click('[data-msimwin] .pc-simwin-head button');

  // 7. save and reopen
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  const was = (await man());
  await pc((t) => window.partcraft.openText(t, 'Saved.partcraft.json'), saved);
  await pc(() => window.partcraft.built());
  const now = await man();
  ok(JSON.stringify(now.setup.sides) === JSON.stringify(was.setup.sides) && now.ops.map((o) => o.side || 'a').join('') === 'aabb', 'saved and reopened: sides, pins and each operation side are kept: ' + JSON.stringify(now.setup.sides));

  // 6. two sides off: the job as before
  await page.selectOption('[data-workspace]', 'manufacture');
  await page.click('[data-mtab="setup"]');
  await page.uncheck('[data-msides="on"]');
  await page.waitForFunction(() => !window.partcraft.part.studies.manufacture.setup.sides);
  await page.click('[data-mtab="ops"]');
  for (const keep = (await man()).ops[1].id; (await man()).ops.length > 1;) {   // back to the one finishing pass of the start
    const other = (await man()).ops.find((o) => o.id !== keep).id;
    await page.click(`[data-mop="${other}"]`);
    await page.click('[data-mdelete]');
    await page.waitForTimeout(400);
  }
  await settled(); await waitCard();
  const again = await post(1, 'after');
  const strip = (t) => t.replace(/\d{4}-\d\d-\d\d[ T0-9:.]*/g, '');
  ok(again.length === 1 && strip(again[0].text) === strip(before[0].text), 'Two sides off posts the same G-code as before the change of the setup (' + (again[0]?.text.length ?? 0) + ' characters)');
  const rate = problems.filter((p) => /status of 429/.test(p)), rest = problems.filter((p) => !/status of 429/.test(p));
  if (rate.length) console.log('  note ' + rate.length + ' rate-limit (429) console line(s) set aside');
  ok(rest.length === 0, 'no other console errors' + (rest.length ? ':\n    ' + rest.join('\n    ') : ''));
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err && err.stack ? err.stack : err));
  if (problems.length) console.log('    ' + problems.join('\n    '));
  await shot('zz-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
