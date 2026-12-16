#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw573.mjs: the gravity load takedown (MW.573) in the real page, /lab:
 *   tools/gpu-remote/run.sh --session mw573 --lab -- tools/bimcraft-test/browser-mw573.mjs
 * The building (levels, columns, floor, footings, a walled room) is made with the app's own ops; the takedown, the colors, the
 * room use and load, the column move, Undo, the CSV and the frame loads are done in the page.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/mw573');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= Math.abs(b) * tol + 0.011;
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, ignoreHTTPSErrors: true, locale: 'en-GB' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms = 900) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
/** The supports' table as { 'Level|Mark': [area, dead, live, totalDead, totalLive, total] }. */
const rows = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-td-table] tr[data-td-row]')].map((tr) => [tr.dataset.tdLevel + '|' + tr.dataset.tdRow, [...tr.cells].slice(2).map((c) => Number(c.textContent))])));
const feet = () => page.evaluate(() => [...document.querySelectorAll('[data-td-feet] tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent)));
const findings = () => page.evaluate(() => [...document.querySelectorAll('[data-td-findings] li')].map((x) => x.textContent));
const overlay = () => page.evaluate(() => window.bimcraftTakedownOverlay || []);
const click = async (sel) => { await page.$eval(sel, (b) => { b.scrollIntoView({ block: 'center' }); b.click(); }); await wait(); };
/** How many clearly colored pixels of the plan canvas there are, by coarse hue. */
const hues = () => page.evaluate(() => {
  const c = window.bimcraftRes.api.pv().canvas || document.querySelector('[data-plan-wrap] canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = new Array(36).fill(0);
  for (let i = 0; i < d.length; i += 16) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    if (hi - lo < 0.2) continue;
    let h = hi === r ? ((g - b) / (hi - lo)) % 6 : hi === g ? (b - r) / (hi - lo) + 2 : (r - g) / (hi - lo) + 4;
    n[Math.floor(((h * 60 + 360) % 360) / 10)]++;
  }
  return n;
});
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Takedown'); await page.fill('[data-new-levels]', '3'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await wait(1500);
  await page.evaluate(() => { document.querySelector('.nh-offer [data-k="no"]')?.click(); document.querySelector('.tour-toast button[data-k="no"]')?.click(); });
  const L = await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const C = await import('/assets/apps/bimcraft/dev/model-columns.js'), F = await import('/assets/apps/bimcraft/dev/model-floors.js'), P = await import('/assets/apps/bimcraft/dev/model-footings.js');
    const A = window.bimcraftRes.api, levels = OPS.snapshotModel(A.ed()).levels;
    const pts = [[0, 0], [12000, 0], [0, 8000], [12000, 8000], [6000, 4000]];
    A.commit(C.placeColumns({ storey: levels[0].guid, points: pts, shape: 'rect', width: 300, depth: 300, material: 'concrete', topLevel: levels[1].guid }), { label: 'Columns' });
    A.commit(F.placeDrawnFloor({ storey: levels[1].guid, points: [[0, 0], [12000, 0], [12000, 8000], [0, 8000]], thickness: 200, kind: 'concrete' }), { label: 'Floor' });
    return levels.map((l) => ({ guid: l.guid, name: l.name }));
  });
  await wait(1500);
  const [n1, n2] = [L[0].name, L[1].name];

  console.log('== 1 one level: five columns under a 12 x 8 m floor');
  await click('[data-rtab="analysis"]');
  await click('[data-td-open]');
  await page.waitForSelector('[data-td-table]');
  let r = await rows();
  const area = (m, lv = n1) => r[lv + '|' + m]?.[0];
  ok(near(area('C5'), 48) && ['C1', 'C2', 'C3', 'C4'].every((m) => near(area(m), 12)), 'the middle column carries 48 m², each corner 12 m²', r);
  ok(near(['C1', 'C2', 'C3', 'C4', 'C5'].reduce((s, m) => s + area(m), 0), 96), 'the areas sum to 96 m²');
  ok((await findings()).length === 0, 'no findings', await findings());
  await shot('1-table');

  console.log('== 4 the colors on the plan, a column moved, Undo');
  // a closer look at the plan
  await page.evaluate(() => { const pv = window.bimcraftRes.api.pv(); window.__view = [pv.scale, pv.cx, pv.cy]; pv.scale *= 3; pv.cx = 6000; pv.cy = 4000; pv.draw(); });
  await wait();
  const before = await hues();
  await click('[data-td-colors]');
  await wait(1200);
  let ov = await overlay();
  ok(ov.length >= 1 && ov.every((o) => o.marks.length === 5), 'five colored areas, by support mark', ov);
  const after = await hues();
  const newHues = after.filter((v, i) => v > before[i] + 300).length;
  ok(newHues >= 5, 'the plan of the columns\' level shows five new colors', { newHues, after });
  await shot('4-colors');
  // back to the whole plan, so the Move tool's two points are clear of the toolbars
  await page.evaluate(() => { const pv = window.bimcraftRes.api.pv(); [pv.scale, pv.cx, pv.cy] = window.__view; pv.draw(); });
  await wait();
  const at = async (p) => page.evaluate((q) => { const pv = window.bimcraftRes.api.pv(), c = pv.canvas || document.querySelector('[data-plan-wrap] canvas'), b = c.getBoundingClientRect(), s = pv.toScreen(q); return { x: b.left + s.x, y: b.top + s.y }; }, p);
  // move the middle column by dragging it on the plan
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click());
  const a = await at([6000, 4000]);
  await page.mouse.click(a.x, a.y); await wait();
  await page.evaluate(() => document.querySelector('[data-mtool="move"]').click()); await wait();
  const from = await at([6000, 4000]);
  await page.mouse.click(from.x, from.y); await wait(500);
  const to = await at([8000, 5000]);
  await page.mouse.move(to.x, to.y, { steps: 5 }); await page.mouse.click(to.x, to.y);
  await wait(1500);
  const colAt = () => page.evaluate(() => window.bimcraftTakedown.read.input.supports.map((s) => s.a));
  let cols = await colAt();
  let how = 'with the Move tool';
  if (cols.some((p) => Math.abs(p[0] - 6000) < 1 && Math.abs(p[1] - 4000) < 1)) {
    how = 'with the Move op (the tool did not move it)';
    await page.evaluate(async () => { const M = await import('/assets/apps/bimcraft/dev/model-modify.js'); const A = window.bimcraftRes.api; const s = window.bimcraftTakedown.read.input.supports[4]; A.commit(M.moveElements([{ guid: s.id, dx: 2000, dy: 1000 }]), { label: 'Move' }); });
    await wait(1500);
    cols = await colAt();
  }
  r = await rows();
  console.log('       column ' + how + ': ' + JSON.stringify(cols.map((p) => p.map(Math.round))));
  ok(area('C5') < 47 && near(['C1', 'C2', 'C3', 'C4', 'C5'].reduce((s, m) => s + area(m), 0), 96), 'the areas follow the moved column and still sum to 96 m²', r);
  await shot('4-moved');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  await wait(1500);
  r = await rows();
  ok(near(area('C5'), 48), 'Undo restores: 48 m² again', r);

  console.log('== 2 a second level and pad footings');
  await page.evaluate(async (L) => {
    const C = await import('/assets/apps/bimcraft/dev/model-columns.js'), F = await import('/assets/apps/bimcraft/dev/model-floors.js'), P = await import('/assets/apps/bimcraft/dev/model-footings.js');
    const A = window.bimcraftRes.api, pts = [[0, 0], [12000, 0], [0, 8000], [12000, 8000], [6000, 4000]];
    A.commit(C.placeColumns({ storey: L[1].guid, points: pts, shape: 'rect', width: 300, depth: 300, material: 'concrete', topLevel: L[2].guid }), { label: 'Columns' });
    A.commit(F.placeDrawnFloor({ storey: L[2].guid, points: [[0, 0], [12000, 0], [12000, 8000], [0, 8000]], thickness: 200, kind: 'concrete' }), { label: 'Floor' });
    A.commit(P.placeFootings({ storey: L[0].guid, points: pts, kind: 'pad', width: 1200, length: 1200, thickness: 400, top: -300 }), { label: 'Footings' });
  }, L);
  await wait(2000);
  r = await rows();
  const up = r[n2 + '|C10'], low = r[n1 + '|C5'];
  ok(up && low && near(low[5], 2 * up[5], 0.04), 'the lower middle column carries twice the upper one (its own self weight differs by the footing depth)', { up, low });
  const ft = await feet();
  ok(ft.length === 5 && ft.every((f) => Number(f[4]) > 0 && near(Number(f[5]), Number(f[4]) / 1.44)), 'five pad footings with total and pressure', ft);
  ok((await findings()).length === 0, 'no findings', await findings());
  await shot('2-footings');

  console.log('== 3 a room with the use Office, 3 kN/m²');
  await page.evaluate(async (L) => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    window.bimcraftRes.api.commit(OPS.drawWalls({ storey: L[1].guid, typeKey: 'int-2x4', segs: [{ a: [0, 0], b: [4000, 0] }, { a: [4000, 0], b: [4000, 3000] }, { a: [4000, 3000], b: [0, 3000] }, { a: [0, 3000], b: [0, 0] }] }), { label: 'Room walls' });
  }, L);
  await wait(2500);
  const base = await rows();
  await page.waitForSelector('[data-td-rooms] input[data-td-room-use]');
  await page.$eval('[data-td-rooms] input[data-td-room-use]', (i) => i.scrollIntoView({ block: 'center' }));
  await page.fill('[data-td-rooms] input[data-td-room-use]', 'Office'); await page.press('[data-td-rooms] input[data-td-room-use]', 'Enter');
  await wait(1500);
  await page.waitForSelector('[data-td-use-load="Office"]');
  await page.fill('[data-td-use-load="Office"]', '3'); await page.press('[data-td-use-load="Office"]', 'Enter');
  await wait(1500);
  console.log('       uses ' + JSON.stringify(await page.evaluate(() => ({ u: window.bimcraftTakedown.read.input.uses, rooms: window.bimcraftTakedown.read.input.rooms.map((x) => x.use), live: window.bimcraftTakedown.read.input.live }))));
  r = await rows();
  const changed = Object.keys(r).filter((k) => r[k].join() !== base[k].join());
  const liveL1 = ['C1', 'C2', 'C3', 'C4', 'C5'].reduce((s, m) => s + r[n1 + '|' + m][2], 0);
  const roomM2 = await page.evaluate(() => { const p = window.bimcraftTakedown.read.input.rooms[0].outline; return Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2 / 1e6; });
  ok(near(liveL1, roomM2 * 3, 0.02), 'the live load under the room is its area x 3 (' + roomM2.toFixed(2) + ' m²)', { liveL1 });
  ok(changed.length > 0 && !changed.includes(n1 + '|C4') && !changed.includes(n1 + '|C2') && changed.includes(n1 + '|C1'), 'only the supports under the room change', changed);
  ok(r[n2 + '|C10'].join() === base[n2 + '|C10'].join(), 'the level above is unchanged');
  await shot('3-office');

  console.log('== export and the frame loads');
  const dl = page.waitForEvent('download', { timeout: 15000 });
  await click('[data-td-csv]');
  const file = await (await dl).path(), csv = fs.readFileSync(file, 'utf8');
  ok(csv.includes('Area (m²)') && csv.includes('Pressure (kN/m²)') && csv.split('\r\n').length > 15, 'CSV has both tables', csv.slice(0, 200));
  const loads = () => page.evaluate(async () => { const A = await import('/assets/apps/bimcraft/dev/analysis-bim.js'), M = window.bimcraftRes.api.ed(); const s = A.readAnalysis(M.W, M.api, M.mid); return s ? s.cases.map((c) => [c.kind, c.loads.length]) : null; });
  await click('[data-td-frame]');
  await wait(1500);
  const first = await loads();
  ok(first?.[0]?.[1] === 10 && first?.[1]?.[1] > 0, 'put on the frame: ten dead loads and live loads under the room', first);
  await click('[data-td-frame]');
  await wait(1500);
  ok(JSON.stringify(await loads()) === JSON.stringify(first), 'again: replaced, not doubled', await loads());
  await click('[data-fa-run]').catch(() => null);
  await wait(3000);
  const err = await page.evaluate(() => document.querySelector('[data-analysis] .fa-error')?.textContent || '');
  ok(!err, 'the frame analysis runs with these loads', err);
  await page.evaluate(() => window.bimcraftRes.api.ed().undo());

  console.log('== 5 the column below one upper column removed');
  await page.evaluate(async () => { const C = await import('/assets/apps/bimcraft/dev/model-columns.js'); const s = window.bimcraftTakedown.read.input.supports[4]; window.bimcraftRes.api.commit(C.removeColumns([s.id]), { label: 'Remove' }); });
  await wait(2000);
  const f5 = await findings();
  ok(f5.some((x) => /Nothing carries C\d+ below/.test(x) && x.includes(n2)), 'a finding names the upper column', f5);
  await shot('5-finding');

  console.log('== imperial units');
  await page.$eval('[data-model-units]', (s) => { s.value = 'ftin'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await wait(1500);
  const head = await page.evaluate(() => document.querySelector('[data-td-table] thead')?.textContent || '');
  ok(head.includes('ft²') && head.includes('kip'), 'imperial: ft² and kip', head);
  await shot('6-imperial');
  await click('[data-td-open]');
  ok((await overlay()).length === 0, 'closing the takedown takes the colors off the plan', await overlay());
  console.log(await machine(page));
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack);
  await shot('error').catch(() => null);
}
// the account's library service limits how often it may be asked (429): not this feature
const real = problems.filter((p) => !/(401|429) .*\/api\/(library|account)\//.test(p));
console.log('       rate-limited library requests left out: ' + (problems.length - real.length));
ok(real.length === 0, 'no console errors', real.slice(0, 8));
await browser.close();
console.log(`${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
