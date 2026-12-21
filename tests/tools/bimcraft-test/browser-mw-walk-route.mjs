#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-walk-route.mjs — MW.1126 in the real /lab page: the Walking route block of the Fit check, the route drawn on the plan, a point picked by a
 * click on the plan, a 700 mm gap with no 800 mm way, two rooms through a door, and the assistant's `walking_route` tool through the control bridge.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1126 --lab --timeout 600 -- tools/bimcraft-test/browser-mw-walk-route.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1126');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const browser = await launch({ webgl: false });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|net::ERR/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') }).catch(() => {});
const place = (family, x, y, rot) => page.evaluate(async ([f, x, y, r]) => {
  const FO = await import('/assets/apps/bimcraft/dev/family-ops.js'), A = window.bimcraftPicture.ext;
  A.commit(FO.placeFamily({ storey: A.S.data.levels[0].guid, family: f, values: {}, x, y, rot: r }), { label: 'Place', verb: 'Placed' });
}, [family, x, y, rot]);
const answer = () => page.$eval('[data-mw1126-answer]', (e) => ({ kind: e.dataset.mw1126Answer, len: Number(e.dataset.mw1126Length), text: e.textContent.trim() })).catch(() => null);
const pick = async (which, value) => { await page.selectOption('[data-mw1126="' + which + '"]', value); };
const find = async () => { await page.click('[data-mw1126-find]'); await page.waitForTimeout(500); return answer(); };
const optionFor = (which, re) => page.$$eval('[data-mw1126="' + which + '"] option', (os, src) => os.filter((o) => new RegExp(src, 'i').test(o.textContent)).map((o) => o.value), re.source);
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); localStorage.setItem('cc-tours', 'off'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'WalkRoom'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const level = (await call('model_describe', {})).structuredContent.levels[0];
  const wr = await call('walls_add', { level: level.guid, points: [[0, 0], [4200, 0], [4200, 5200], [0, 5200]], closed: true });
  ok(!wr.isError, 'a closed room about 4 x 5 m is drawn through the control bridge', wr.content?.[0]?.text); await settled();
  const walls = ((await call('walls_list', {})).structuredContent.walls) || [];
  const south = walls.find((w) => Math.abs(w.a?.[1] ?? w.start?.[1] ?? 1) < 1 && Math.abs(w.b?.[1] ?? w.end?.[1] ?? 1) < 1) || walls[0];
  const d = await call('opening_add', { wall: south.guid, kind: 'door', offset: 700, width: 900, height: 2040 }); await settled();
  ok(!d.isError, 'a 900 x 2040 door in the south wall', d.content?.[0]?.text);
  await page.evaluate(() => { document.querySelector('[data-mw64-details]').open = true; });
  await page.waitForSelector('[data-mw64-details][open] [data-mw64-run]');
  const room = await page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext; const r = FM.levelRooms(ed, A.S.data.levels[0].guid)[0]; const xs = r.poly.map((q) => q[0]), ys = r.poly.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; });
  const door = await page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext; return FM.roomOpenings(ed, A.S.data.levels[0].guid).doors[0]; });
  console.log('   room', JSON.stringify(room), 'door', JSON.stringify(door));
  ok(room.x1 - room.x0 > 3800 && room.y1 - room.y0 > 4800, 'the room is about 4 x 5 m inside the walls');
  // the furniture: a bed on the north wall, a table between the door and the bed
  const bedX = room.x0 + 2000, bedY = room.y1 - 2000;
  await place('fam-bed', bedX, bedY, 0); await settled();
  await place('fam-table', door.x + 650, room.y0 + 1500, 0); await settled();
  await page.click('[data-mw64-run]'); await page.waitForTimeout(400);
  ok(await page.$('[data-mw1126-find]') !== null && await page.$('[data-mw64-rows]') !== null, 'the Walking route block is in the Fit check section, under the results; the existing rows are still there');
  const undo0 = await page.evaluate(() => window.bimcraftPlan.state.undoDepth ?? null);
  // the goal: From the door, To the bed, 800
  const doorOpt = await optionFor('from', /door 1/); const bedOpt = await optionFor('to', /bed/);
  ok(doorOpt.length === 1 && bedOpt.length === 1, 'From lists the door and To lists the bed', [doorOpt, bedOpt]);
  await pick('from', doorOpt[0]); await pick('to', bedOpt[0]);
  await page.fill('[data-mw1126="width"]', '800');
  const a1 = await find(); console.log('   a1', JSON.stringify(a1));
  const fr1 = await page.evaluate(() => window.bimcraftPlan.view.fitRoute);
  const straight = Math.hypot(bedX - door.x, (bedY) - room.y0);
  ok(a1?.kind === 'yes' && /long/.test(a1.text) && /Narrowest: [\d.,]+ ?(mm|m)/.test(a1.text), 'step 1: Find route answers with a length and the narrowest place: ' + a1?.text);
  ok(fr1?.ok && fr1.path.length > 4 && fr1.narrow?.at && /Narrowest/.test(fr1.narrow.label), 'the route is on the plan as a polyline (' + fr1?.path?.length + ' points) with a mark and its label: ' + fr1?.narrow?.label);
  ok(a1 && a1.len > straight + 50, 'the route is longer than the straight line (' + a1?.len + ' against ' + Math.round(straight) + ' mm): it bends round the table');
  await shot('route-1');
  // step 2: two more tables, put from the first table's real size, leave a gap of 700 mm east of the row of tables and 650 mm west of it
  const rectsOf = () => page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), FC = await import('/assets/apps/bimcraft/dev/fit-check.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext, lv = A.S.data.levels[0].guid, r = FM.levelRooms(ed, lv)[0]; return FM.placedFurniture(ed, lv, r).filter((p) => /table/.test(p.family)).map((p) => { const q = FC.pieceRect(p), xs = q.map((v) => v[0]), ys = q.map((v) => v[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), w: p.w, d: p.d, x: p.x, y: p.y }; }); });
  const t1 = (await rectsOf())[0]; console.log('   table 1', JSON.stringify(t1));
  const tw1 = t1.x1 - t1.x0;
  await place('fam-table', room.x1 - 700 - tw1 / 2, t1.y, 0); await settled();
  await place('fam-table', room.x0 + 650 + tw1 / 2, t1.y, 0); await settled();
  console.log('   tables', JSON.stringify(await rectsOf()));
  const a2 = await find(); console.log('   a2', JSON.stringify(a2));
  const fr2 = await page.evaluate(() => window.bimcraftPlan.view.fitRoute);
  await page.click('[data-mw1126-find]'); await page.waitForTimeout(500);
  const a2b = await answer(); console.log('   a2b', JSON.stringify(a2b));
  const fr2b = await page.evaluate(() => window.bimcraftPlan.view.fitRoute);
  const widest = Number((/widest way that does is ([\d.,]+)/.exec(a2b?.text || '') || [])[1]);
  ok(a2b?.kind === 'widest' && /No way/.test(a2b.text), 'step 2: no way 800 wide: ' + a2b?.text);
  ok(fr2b && fr2b.ok === false && fr2b.path.length > 4 && fr2b.narrow, 'the widest way is drawn, with the pinch marked');
  ok(widest >= 690 && widest <= 710 || (widest >= 0.69 && widest <= 0.71), 'the widest way is about 700 mm: ' + widest);
  await shot('route-2');
  // step 3: a point picked with a click on the plan, as the From place
  const clickAt = [room.x0 + 400, room.y0 + 700];
  await pick('from', 'click');
  ok(await page.evaluate(() => typeof window.bimcraftPlan.view.pickPoint === 'function'), 'choosing "A point I click" waits for the next click on the plan');
  const px = await page.evaluate(([x, y]) => { const v = window.bimcraftPlan.view, s = v.toScreen([x, y]), r = v.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, clickAt);
  await page.mouse.click(px.x, px.y); await page.waitForTimeout(300);
  const picked = await page.evaluate(() => window.bimcraftFitCheck.state.route.fromPt);
  ok(picked && Math.hypot(picked[0] - clickAt[0], picked[1] - clickAt[1]) < 30, 'the click gave a point in the plan: ' + JSON.stringify(picked?.map(Math.round)));
  await page.fill('[data-mw1126="width"]', '600');
  const a3 = await find(); console.log('   a3', JSON.stringify(a3));
  ok(a3?.kind === 'yes' && /Narrowest/.test(a3.text), 'step 3: from the clicked point at width 600 a route is found: ' + a3?.text);
  ok(await page.$eval('[data-mw1126="from"]', (s) => s.value) === 'pt', 'the list shows the picked point');
  // step 4: the assistant's tool gives the same numbers
  const tool = await call('walking_route', { from: { room: level.guid + ':0', pointMm: picked.map(Math.round) }, to: { guid: await page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext, lv = A.S.data.levels[0].guid, r = FM.levelRooms(ed, lv)[0]; return FM.placedFurniture(ed, lv, r).find((p) => /bed/.test(p.family)).id; }) }, widthMm: 600 });
  const sc = tool.structuredContent || {};
  console.log('   tool', tool.isError ? tool.content?.[0]?.text : JSON.stringify({ ...sc, path: sc.path?.length }));
  ok(!tool.isError && sc.ok === true && Math.abs(sc.lengthM * 1000 - a3.len) <= 2, 'step 4: walking_route length ' + sc.lengthM + ' m equals the panel (' + a3?.len + ' mm)');
  ok(Array.isArray(sc.path) && sc.path.length >= 3 && sc.path.length <= 200 && sc.narrowest?.widthMm > 0 && Array.isArray(sc.narrowest?.between), 'the tool gives the path points and the narrowest place with its two things: ' + JSON.stringify(sc.narrowest));
  const tw = await call('walking_route', { from: { room: level.guid + ':0', pointMm: picked.map(Math.round) }, to: { guid: sc.path ? await page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext, lv = A.S.data.levels[0].guid, r = FM.levelRooms(ed, lv)[0]; return FM.placedFurniture(ed, lv, r).find((p) => /bed/.test(p.family)).id; }) : '' }, widthMm: 800 });
  const sw = tw.structuredContent || {};
  ok(sw.ok === false && sw.widest?.widthMm >= 690 && sw.widest.widthMm <= 710, 'the tool says no way 800 wide and gives the widest: ' + JSON.stringify(sw.widest));
  const unk = await call('walking_route', { from: { guid: 'nope' }, to: { guid: 'nope2' } });
  ok(unk.isError === true, 'an unknown piece is a plain error, not a hang');
  // step 5: no undo step, nothing saved, cleared when a piece changes, cleared by the button
  const undo1 = await page.evaluate(() => window.bimcraftPlan.state.undoDepth ?? null);
  ok(undo0 === undo1, 'no undo step was made by the route (' + undo0 + ' / ' + undo1 + ')');
  await page.click('[data-mw1126-clear]');
  ok(await page.evaluate(() => !window.bimcraftPlan.view.fitRoute) && !(await answer()), 'Clear removes the route from the plan and the text');
  await pick('from', doorOpt[0]); await find();
  ok(await page.evaluate(() => !!window.bimcraftPlan.view.fitRoute), 'a route is drawn again');
  await page.keyboard.press('Control+z'); await settled(); await page.waitForTimeout(1600);
  ok(await page.evaluate(() => !window.bimcraftPlan.view.fitRoute), 'a piece changed (undo): the route is cleared');
  // step 6: two rooms joined by a door
  const w2 = await call('walls_add', { level: level.guid, points: [[4200, 0], [8400, 0], [8400, 5200], [4200, 5200]], closed: false }); await settled();
  const wl = ((await call('walls_list', {})).structuredContent.walls) || [];
  const shared = wl.find((w) => Math.abs((w.a?.[0] ?? w.start?.[0]) - 4200) < 1 && Math.abs((w.b?.[0] ?? w.end?.[0]) - 4200) < 1);
  if (!w2.isError && shared) {
    const d2 = await call('opening_add', { wall: shared.guid, kind: 'door', offset: 2000, width: 900, height: 2040 }); await settled();
    const rooms = await page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext; return FM.levelRooms(ed, A.S.data.levels[0].guid).map((r) => ({ i: r.index, cx: r.centroid[0], cy: r.centroid[1] })); });
    console.log('   rooms', JSON.stringify(rooms));
    if (!d2.isError && rooms.length === 2) {
      const [ra, rb] = rooms[0].cx < rooms[1].cx ? [rooms[0], rooms[1]] : [rooms[1], rooms[0]];
      const tt = await call('walking_route', { from: { room: level.guid + ':' + ra.i, pointMm: [ra.cx - 1000, ra.cy] }, to: { room: level.guid + ':' + rb.i, pointMm: [rb.cx, rb.cy] }, widthMm: 800 });
      const st = tt.structuredContent || {};
      console.log('   two rooms', tt.isError ? tt.content?.[0]?.text : JSON.stringify({ ...st, path: st.path?.length }));
      ok(!tt.isError && st.ok === true && st.via?.length === 1 && st.narrowest?.widthMm <= 900.5 && st.narrowest?.widthMm >= 899, 'step 6: two rooms: the route goes through the door, and the door (900) is the narrow place');
      const t2 = await call('walking_route', { from: { room: level.guid + ':' + ra.i, pointMm: [ra.cx - 1000, ra.cy] }, to: { room: level.guid + ':' + rb.i, pointMm: [rb.cx, rb.cy] }, widthMm: 1000 });
      console.log('   t2', JSON.stringify({ ...(t2.structuredContent || {}), path: t2.structuredContent?.path?.length, err: t2.isError ? t2.content?.[0]?.text : undefined }));
      ok(t2.structuredContent?.ok === false && t2.structuredContent?.widest?.widthMm >= 890 && t2.structuredContent.widest.widthMm <= 900, 'a width of 1000 does not pass the 900 door; the widest is the door: ' + JSON.stringify(t2.structuredContent?.widest));
    } else ok(false, 'two rooms could not be built in the page (door or rooms missing)', { d2: d2.isError, rooms: rooms.length });
  } else ok(false, 'the second room could not be drawn', { err: w2.isError, shared: !!shared });
  await shot('route-3');
  await page.evaluate(() => { document.querySelector('[data-mw64-details]').open = false; });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => !window.bimcraftPlan.view.fitRoute), 'closing the section takes the route off the plan');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().slice(0, 900)); await shot('route-fail'); }
await browser.close();
console.log(pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
