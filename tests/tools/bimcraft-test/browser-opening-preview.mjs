#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-opening-preview.mjs — MW.86: the clickable door and window picture, in the lab, headless, real clicks.
 *   nice node tools/bimcraft-test/browser-opening-preview.mjs [--shots <dir>]      (run as root: Playwright Chromium + a minted session)
 * One new building with a room, then: Properties of a door shows its picture · hover ghost · click sets hand and face in one undo step ·
 * each quarter · sliding door, casement · three doors at once · the Door tool's picture, then H · keyboard.
 * Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimopvprev'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { await page.evaluate(() => window.bimcraftPlan.view.canvas.scrollIntoView({ block: 'center' })); const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.click(px, py); };
const openings = () => page.evaluate(async () => {
  const { readOpenings } = await import('/assets/apps/bimcraft/dev/model-openings.js');
  const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
  const ed = window.bimcraftPicture.ext.ed();
  return readOpenings(new ModelWriter(ed.W, ed.api, ed.mid)).map((o) => ({ guid: o.guid, lib: !!o.library, width: Math.round(o.width), height: Math.round(o.height), offset: Math.round(o.offset), wall: o.wallGuid, kind: o.kind }));
});
const doors = () => page.evaluate(() => { const ed = window.bimcraftPicture.ext.ed(); try { return [...ed.api.GetLineIDsWithType(ed.mid, ed.api.GetTypeCodeFromName('IFCDOOR'))].length; } catch (e) { return -1; } });
const placeFromLibrary = async (name = 'Browsertest double door') => {
  await page.click('[data-rtab="library"]');
  const back = await page.$('.bc-lib-detail .bc-linkbtn');   // an item is open: back to the list (its sources show only there)
  if (back) await back.click();
  await page.click('.bc-lib-src:text-is("Library")');
  await page.waitForSelector('.bc-lib-card:has-text("' + name + '")', { timeout: 15000 });
  await page.click('.bc-lib-card:has-text("' + name + '")');
  await page.waitForSelector('[data-lib-place]', { timeout: 15000 });
  await page.click('[data-lib-place]');
};


const ops = () => page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ guid: o.guid, kind: o.kind, type: o.typeKey, off: Math.round(o.offset), w: Math.round(o.width), hand: o.hand, face: o.face, wall: o.wallGuid })));
const zone = (id, scope = '[data-model-props]') => page.locator(scope + ' [data-opv-zone="' + id + '"]');
const sets = (id, scope = '[data-model-props]') => page.locator(scope + ' [data-opv-zone="' + id + '"]').getAttribute('data-opv-sets').then((v) => JSON.parse(v));
const place = (o) => page.evaluate(async (o) => {
  const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
  const A = window.bimcraftPicture.ext, w = A.S.data.walls.find((x) => x.a[1] === 0 && x.b[1] === 0);
  A.commit(OPS.placeOpening({ wall: w.guid, family: o.typeKey, values: {}, sizeName: '', sill: o.kind === 'window' ? 900 : 0, height: o.kind === 'window' ? 1200 : 2100, hand: 'a', face: 'left', ...o }), { label: 'Place', verb: 'Placed' });
}, o);
const undo = async () => { await page.evaluate(() => document.activeElement?.blur?.()); await page.mouse.move(10, 10); await page.keyboard.press('Control+z'); await settled(); };
const pickOpening = async (off, w) => { await page.click('[data-mtool="select"]'); await planClick(off + w / 2, -150); await page.waitForSelector('[data-model-props] [data-opv-root]:not([hidden])'); };
const last = async () => (await ops()).slice(-1)[0];

try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'OpvRoom'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building OpvRoom/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    const room = [[0, 0], [8000, 0], [8000, 5000], [0, 5000]];
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: room.map((a, i) => ({ a, b: room[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: lv[0].guid, extSide: 'right' }), { label: 'Walls', verb: 'Drew' });
  });
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());

  console.log('== 1 a single swing door shows itself in its wall');
  await place({ typeKey: 'door-single', offset: 1000, width: 900 });
  await settled();
  await pickOpening(1000, 900);
  const pic = await page.evaluate(() => { const r = document.querySelector('[data-model-props] [data-opv-root]'); return { zones: r.querySelectorAll('[data-opv-zone]').length, arcs: r.querySelectorAll('.opv-plan .opv-sym path').length, front: r.querySelectorAll('.opv-front rect').length, marks: r.querySelectorAll('.opv-front .opv-mark').length, cur: r.querySelector('.opv-zone.cur')?.dataset.opvZone, flip: !!document.querySelector('[data-mp-hand]') && !!document.querySelector('[data-mp-face]'), label: r.querySelector('svg').getAttribute('aria-label') }; });
  ok(pic.zones === 4 && pic.arcs === 1 && pic.front >= 3 && pic.marks === 2 && pic.cur === 'q-a-left' && pic.flip, 'plan with the swing arc, the front with its mark, four quarters, the Flip rows kept (' + JSON.stringify(pic) + ')', JSON.stringify(pic));
  ok(/^Door in its wall/.test(pic.label), 'the picture has a spoken name');
  await shot(page, '01-props');

  console.log('== 2 the opposite quarter: ghost, click, undo');
  await zone('q-b-right').hover();
  const gh = await page.evaluate(() => ({ kids: document.querySelector('[data-model-props] .opv-plan > g[pointer-events] ')?.children.length, cap: document.querySelector('[data-model-props] .opv-cap').textContent }));
  ok(gh.kids >= 1 && /Hinges at the far end.*right face/.test(gh.cap), 'pointing shows the result ghosted and says it (' + gh.cap + ')', JSON.stringify(gh));
  await shot(page, '02-ghost');
  const before = (await ops()).length;
  await zone('q-b-right').click(); await settled();
  let d = await last();
  ok(d.hand === 'b' && d.face === 'right', 'a click sets hand b and face right at once (' + d.hand + ', ' + d.face + ')');
  await page.waitForSelector('[data-model-props] .opv-zone.cur[data-opv-zone="q-b-right"]');
  const planCheck = await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/model-openings.js'), A = window.bimcraftPlan.state;
    const o = A.data.openings.slice(-1)[0], w = A.data.walls.find((x) => x.id === o.wall || x.guid === o.wallGuid);
    const sym = M.openingSymbol(o, w), arc = sym.arcs[0];
    return { hx: Math.round(arc.c[0]), expectEnd: Math.round(w.a[0] + o.offset + o.width), sideSouth: arc.c[1] < 0 };
  });
  ok(Math.abs(planCheck.hx - planCheck.expectEnd) <= 200 && planCheck.sideSouth, 'the plan view now draws the hinge at the far end, swinging to the south face (' + JSON.stringify(planCheck) + ')');
  await shot(page, '03-after-click');
  await undo();
  d = await last();
  ok(d.hand === 'a' && d.face === 'left' && (await ops()).length === before, 'one Undo puts both back');

  console.log('== 3 each of the four quarters');
  await pickOpening(1000, 900);
  for (const id of ['q-b-left', 'q-b-right', 'q-a-right', 'q-a-left']) {
    const want = await sets(id);
    await zone(id).click(); await settled();
    d = await last();
    ok(d.hand === want.hand && d.face === want.face, id + ' gives ' + want.hand + '/' + want.face + ' (' + d.hand + '/' + d.face + ')');
    await page.waitForSelector('[data-model-props] .opv-zone.cur[data-opv-zone="' + id + '"]');
  }

  console.log('== 4 sliding door, casement window');
  await place({ typeKey: 'door-sliding', offset: 3000, width: 1800 });
  await settled();
  await pickOpening(3000, 1800);
  ok(await page.locator('[data-model-props] [data-opv-zone]').count() === 2, 'a sliding door has two zones (opens to)');
  await zone('s-b').click(); await settled();
  ok((await last()).hand === 'b', 'a click on the other side changes Opens to');
  await place({ typeKey: 'win-casement', kind: 'window', offset: 5500, width: 760 });
  await settled();
  await pickOpening(5500, 760);
  await zone('h-b').click(); await settled();
  d = await last();
  ok(d.hand === 'b' && d.face === 'left', 'casement: a click on the sash moves the hinges only (' + d.hand + '/' + d.face + ')');
  await zone('f-right').click(); await settled();
  d = await last();
  ok(d.face === 'right' && d.hand === 'b', 'casement: a click on the frame zone moves the frame to the other wall face');
  await shot(page, '04-casement');

  console.log('== 5 three doors at once');
  await place({ typeKey: 'door-single', offset: 1000 + 1200 * 0 + 6400, width: 700 });
  await place({ typeKey: 'door-single', offset: 200, width: 700 });
  await settled();
  const singles = (await ops()).filter((o) => o.type === 'door-single');
  ok(singles.length === 3, 'three single doors in the wall');
  await page.click('[data-mtool="select"]');
  await planClick(1450, -150);
  await page.waitForSelector('[data-mp-ow]');
  for (const o of singles.slice(1)) { const [px, py] = await at(o.off + o.w / 2, -150); await page.keyboard.down('Shift'); await page.mouse.click(px, py); await page.keyboard.up('Shift'); }
  await page.waitForSelector('[data-model-props] [data-opv-root]');
  ok(/3 /.test(await page.textContent('[data-model-props]')), 'three picked');
  const hist = await page.evaluate(() => window.bimcraftPicture.ext.S.undoLen ?? null);
  await zone('q-b-right').click(); await settled();
  let now = (await ops()).filter((o) => o.type === 'door-single');
  ok(now.every((o) => o.hand === 'b' && o.face === 'right'), 'all three change with one click');
  await undo();
  now = (await ops()).filter((o) => o.type === 'door-single');
  ok(now.every((o) => o.hand === 'a' && o.face === 'left'), 'one Undo puts all three back');
  void hist;

  console.log('== 6 the Door tool, before placing');
  await page.keyboard.press('Escape');
  await page.click('[data-mtool="door"]');
  await page.waitForSelector('[data-model-opv="door"] [data-opv-zone]');
  ok(await page.locator('[data-model-opv="door"] [data-opv-zone]').count() === 4, 'the options bar shows the picture');
  // 2026-12-04 (owner): a thumbnail the bar's height with a fixed width, so Flip does not move; a click opens the full picture
  const barBox = async () => page.evaluate(() => { const b = document.querySelector('[data-model-opv-thumb="door"]').getBoundingClientRect(), row = document.querySelector('[data-mopts="door"]').getBoundingClientRect(), f = document.querySelector('[data-mopts="door"] [data-model-flip]').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), rowH: Math.round(row.height), flipX: Math.round(f.left) }; });
  const bb1 = await barBox();
  ok(bb1.h > 0 && bb1.h <= bb1.rowH && bb1.w <= 64, 'the thumbnail fits inside the bar (' + JSON.stringify(bb1) + ')');
  await page.fill('[data-model-ow="door"]', '1200'); await page.press('[data-model-ow="door"]', 'Enter');
  const bb2 = await barBox();
  ok(bb2.flipX === bb1.flipX && bb2.w === bb1.w, 'a wider door leaves the thumbnail and Flip where they were (' + bb1.flipX + ' → ' + bb2.flipX + ')');
  await page.fill('[data-model-ow="door"]', '900'); await page.press('[data-model-ow="door"]', 'Enter');
  await shot(page, '05-bar');
  await page.click('[data-model-opv-thumb="door"]');
  await page.waitForSelector('[data-model-opv-pop="door"]:not([hidden]) [data-opv-zone]');
  const pop = await page.evaluate(() => { const r = document.querySelector('[data-model-opv-pop="door"] .opv-svg').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), expanded: document.querySelector('[data-model-opv-thumb="door"]').getAttribute('aria-expanded') }; });
  ok(pop.w >= 200 && pop.h >= 100 && pop.expanded === 'true', 'the thumbnail opens the full picture (' + JSON.stringify(pop) + ')');
  await shot(page, '05b-pop');
  await zone('q-b-right', '[data-model-opv-pop="door"]').click();
  let st = await page.evaluate(() => ({ hand: window.bimcraftPlan.state.open.door.hand, face: window.bimcraftPlan.state.open.door.face }));
  ok(st.hand === 'b' && st.face === 'right', 'a click in the pop-out sets the next door (' + JSON.stringify(st) + ')');
  ok(await page.locator('[data-model-opv="door"] .opv-zone.cur[data-opv-zone="q-b-right"]').count() === 1, 'the thumbnail follows');
  await page.keyboard.press('Escape');
  ok(await page.locator('[data-model-opv-pop="door"]').isHidden(), 'Esc closes the pop-out');
  ok(await page.evaluate(() => window.bimcraftPlan.state.tool) === 'door', 'and leaves the Door tool on');
  const n0 = (await ops()).length;
  await planClick(4500, 5000); await settled();     // the north wall, pointer on its inside: without the click it would swing south... it follows the chosen side
  const placed = await last();
  ok((await ops()).length === n0 + 1 && placed.hand === 'b' && placed.face === 'right', 'the door comes in that way (' + placed.hand + '/' + placed.face + ')');
  await page.click('[data-mtool="door"]');
  await page.mouse.move(600, 500); await page.keyboard.press('h');
  const afterH = await page.evaluate(() => ({ hand: window.bimcraftPlan.state.open.door.hand, cur: document.querySelector('[data-model-opv="door"] .opv-zone.cur')?.dataset.opvZone }));
  ok(afterH.hand === 'a' && afterH.cur === 'q-a-right', 'H flips the hand and the picture follows (' + JSON.stringify(afterH) + ')');
  await page.click('[data-model-opv-free="door"]');
  ok(await page.evaluate(() => window.bimcraftPlan.state.open.door.face === undefined), '"Follow the pointer" gives the side back to the pointer');

  console.log('== 7 keyboard');
  await page.click('[data-mtool="select"]');
  await pickOpening(1000, 900);
  await page.focus('[data-model-props] [data-opv]');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown');
  const cap = await page.textContent('[data-model-props] .opv-cap');
  ok(/Hinges at the far end.*right face/.test(cap), 'arrow keys move between quarters and say them (' + cap + ')');
  await page.keyboard.press('Enter'); await settled();
  const kd = (await ops()).find((o) => o.off === 1000);
  ok(kd.hand === 'b' && kd.face === 'right', 'Enter sets the same as a click (' + kd.hand + '/' + kd.face + ')');
  await shot(page, '06-keyboard');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot(page, 'zz-failure').catch(() => {});
}
for (const p of problems) { fail++; console.log('  FAIL ' + p); }
await browser.close();
console.log(`browser-opening-preview: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
