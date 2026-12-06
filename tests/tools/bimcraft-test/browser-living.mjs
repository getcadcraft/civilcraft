#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-living.mjs: 0.13 MW.100 Design checks › Living in the real page, /lab/bimcraft, headless (acceptance steps 1 to 7).
 *   flock /var/lock/cadcraft-browser.lock node tools/bimcraft-test/browser-living.mjs [--shots <dir>]   (root: a test admin session)
 * One new model with four rooms side by side (walls through the control bridge; furniture placed with family-ops placeFamily; pieces named with
 * element_set; rooms named with room_set): a kitchen, a bathroom, a bedroom and a home with nothing in it is read first.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'mw100'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|net::ERR/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const place = (family, x, y, rot) => page.evaluate(async ([f, x, y, r]) => {
  const FO = await import('/assets/apps/bimcraft/dev/family-ops.js'), A = window.bimcraftPicture.ext;
  A.commit(FO.placeFamily({ storey: A.S.data.levels[0].guid, family: f, values: {}, x, y, rot: r }), { label: 'Place', verb: 'Placed' });
}, [family, x, y, rot]);
/** Furniture standing in room n (the order of levelRooms), as the Design checks read it. */
const pieces = () => page.evaluate(async () => { const FM = await import('/assets/apps/bimcraft/dev/furnish-model.js'), ed = window.bimcraftFitCheck.editor(), A = window.bimcraftPicture.ext, st = A.S.data.levels[0].guid; return FM.levelRooms(ed, st).map((r) => ({ bounds: (() => { const xs = r.poly.map((q) => q[0]), ys = r.poly.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; })(), pieces: FM.placedFurniture(ed, st, r).map((p) => ({ guid: p.id, family: p.family, name: p.name, x: Math.round(p.x), y: Math.round(p.y) })) })); });
const rooms = async () => (await pieces()).map((r) => r.bounds);
const inRoom = async (R) => (await pieces()).find((r) => Math.abs(r.bounds.x0 - R.x0) < 5).pieces;
const nameIt = async (guid, name) => { const r = await call('element_set', { guid, attribute: 'Name', value: name }); await settled(); return r; };
const living = () => page.evaluate(() => {
  const g = document.querySelector('[data-design-group="living"]');
  if (!g) return null;
  return { count: g.querySelector('h3')?.textContent, findings: [...g.querySelectorAll('[data-design-finding]')].map((l) => ({ id: l.dataset.designFinding, level: l.dataset.level, text: l.textContent.replace(/\s+/g, ' ').trim() })), note: g.querySelector('[data-living-note]')?.textContent, text: g.textContent.replace(/\s+/g, ' ') };
});
const kinds = async () => ((await living())?.findings || []).map((f) => f.id.split(':')[0]);
const refresh = async () => { await page.evaluate(() => window.bimcraftDesignUi?.render?.()); await page.waitForTimeout(500); };
const counts = () => page.evaluate(() => { const o = {}; for (const g of document.querySelectorAll('[data-design-group]')) if (g.dataset.designGroup !== 'living') o[g.dataset.designGroup] = g.querySelector('h3')?.textContent.trim(); return o; });
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); localStorage.setItem('cc-tours', 'off'); localStorage.removeItem('bimcraft.designlimits'); localStorage.removeItem('bimcraft.livingmarks'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'LivingTest'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const level = (await call('model_describe', {})).structuredContent.levels[0];
  const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const addRoom = async (pts, label) => { const r = await call('walls_add', { level: level.guid, points: pts, closed: true }); ok(!r.isError, label + ': closed room drawn', r.content?.[0]?.text); await settled(); };

  console.log('== step 7 first: a model with no furniture');
  await addRoom(box(0, 0, 3200, 4200), 'kitchen');
  await page.click('[data-rtab="design"]');
  await page.waitForSelector('[data-design-group="living"]');
  let lv = await living();
  ok(lv && lv.findings.length === 1 && lv.findings[0].id.startsWith('nofurniture:') && lv.findings[0].level === 'look', 'step 7: no furniture: one quiet line (' + lv?.findings.map((f) => f.id).join() + ')');
  const base = await counts();
  console.log('   other groups before:', JSON.stringify(base));
  ok(/comfort figures of ours/.test(lv?.note || '') && !/regulation$/.test('x') && /not a check against any regulation/.test(lv?.note || ''), 'the line under the title says the figures are ours and no check against any regulation');

  await addRoom(box(6000, 0, 1800, 2200), 'bathroom');
  await addRoom(box(10000, 0, 2800, 5000), 'bedroom');
  const rs0 = await rooms();
  console.log('   rooms', JSON.stringify(rs0));
  ok(rs0.length === 3, 'three rooms found');
  const [K, B, D] = rs0.sort((a, b) => a.x0 - b.x0);
  // name the rooms
  const rl = (await call('rooms_list', {})).structuredContent;
  console.log('   rooms_list', JSON.stringify(rl.rooms?.map((r) => [r.name, r.area_m2])));
  const roomAt = (x) => rl.rooms.find((r) => true);
  void roomAt;

  console.log('== step 1: kitchen, sink + Hob + Fridge');
  await place('fam-kitchensink', K.x0 + 700, K.y1 - 600, 0); await settled();
  await place('fam-cabinet', K.x0 + 2100, K.y1 - 600, 0); await settled();
  await place('fam-cabinet', K.x1 - 600, K.y1 - 1900, 270); await settled();
  let ps = await inRoom(K);
  const cabs = ps.filter((p) => p.family === 'fam-cabinet').sort((a, b) => a.x - b.x);
  console.log('   kitchen pieces', JSON.stringify(ps));
  ok(ps.length === 3 && cabs.length === 2, 'sink and two cabinets stand in the kitchen');
  await nameIt(cabs[0].guid, 'Hob'); await nameIt(cabs[1].guid, 'Fridge');
  await refresh();
  console.log('   input', JSON.stringify(await page.evaluate(async () => { const DR = await import('/assets/apps/bimcraft/dev/design-read.js'); const i = DR.readDesignInput(window.bimcraftFitCheck.editor(), {}); return { rooms: i.rooms.map((r) => [r.name, r.doors?.length, r.poly.length]), pieces: i.pieces }; })));
  lv = await living(); console.log('   living:', JSON.stringify(lv?.findings.map((f) => f.id + ' ' + f.level + ' | ' + f.text.slice(0, 160))));
  const tri = lv?.findings.find((f) => f.id.startsWith('triangle:'));
  ok(tri && /Sink to hob/.test(tri.text) && /Hob to fridge/.test(tri.text) && /Fridge to sink/.test(tri.text) && /Sum of the legs/.test(tri.text), 'step 1: the three legs and the sum are shown: ' + tri?.text.slice(0, 200));
  ok(!(lv?.findings || []).some((f) => /^(legshort|leglong|summax|crossed|trimissing):/.test(f.id)), 'step 1: no finding while the triangle is comfortable');
  await shot('living-1-triangle');
  // move the fridge to the far corner: undo the name and the placing, place it in the south-east corner
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Control+z'); await settled(); }   // the two names and the near fridge
  await place('fam-cabinet', K.x1 - 300, K.y0 + 600, 180); await settled();
  ps = await inRoom(K);
  const hobNow = ps.filter((p) => p.family === 'fam-cabinet').sort((a, b) => b.y - a.y)[0], far = ps.filter((p) => p.family === 'fam-cabinet').sort((a, b) => a.y - b.y)[0];
  await nameIt(hobNow.guid, 'Hob'); await nameIt(far.guid, 'Fridge');
  await refresh(); lv = await living();
  console.log('   far:', JSON.stringify(lv?.findings.map((f) => f.id + ' ' + f.level + ' | ' + f.text.slice(0, 200))));
  const long = lv?.findings.find((f) => /^(leglong|summax):/.test(f.id));
  ok(long && /\d[\d,.]*\s*(mm|m)/.test(long.text), 'step 1: the fridge in the far corner raises a finding with the measured leg: ' + long?.text.slice(0, 200));
  // click: selects the pieces and draws the triangle
  await page.click('[data-design-finding^="leglong:"] [data-design-show], [data-design-finding^="summax:"] [data-design-show]');
  await page.waitForTimeout(600);
  const drawn = await page.evaluate(() => window.bimcraftPlan.view.livingDraw);
  ok(drawn && drawn.kind === 'triangle' && drawn.points.length === 3, 'step 1: a click draws the triangle on the plan', drawn);
  const sel = await page.evaluate(() => window.bimcraftControl && 0);
  void sel;
  await shot('living-1-far');

  console.log('== step 2: a table between sink and hob');
  await place('fam-table', K.x0 + 1400, K.y1 - 300, 0); await settled();
  await refresh(); lv = await living();
  const crossed = lv?.findings.find((f) => f.id.startsWith('crossed:'));
  ok(crossed, 'step 2: a leg is reported as crossed: ' + crossed?.text.slice(0, 160));
  if (crossed) {
    await page.click('[data-design-finding^="crossed:"] [data-design-show]'); await page.waitForTimeout(600);
    const tableGuid = (await inRoom(K)).find((p) => p.family === 'fam-table')?.guid;
    const selected = await page.evaluate(() => window.bimcraftDesignUi.selected());
    const cd = await page.evaluate(() => window.bimcraftPlan.view.livingDraw);
    ok(cd && cd.crossed === true && /selected/i.test(await page.textContent('[data-status]')), 'step 2: the click selects the table and draws the crossed leg (' + (await page.textContent('[data-status]')) + ')', { tableGuid, selected });
  }

  console.log('== step 3: bathroom 1.6 x 2.0 with a WC, a basin and a shower');
  // the shower in the north-east corner, the WC on the north wall, the basin on the east wall: the free floor is left in the south-west
  await place('fam-wc', B.x0 + 300, B.y1 - 680, 0); await settled();
  await place('fam-shower', B.x1 - 450, B.y1 - 900, 0); await settled();
  await place('fam-lavatory', B.x1 - 450, B.y0 + 500, 270); await settled();
  const sp = (await call('rooms_list', {})).structuredContent.rooms;
  const bathSpace = sp.find((r) => r.area_m2 > 3 && r.area_m2 < 3.6);
  const rn = await call('room_set', { guid: bathSpace.guid, name: 'Bathroom' }); await settled();
  ok(!rn.isError, 'the small room is named Bathroom', rn.content?.[0]?.text);
  await refresh(); lv = await living();
  const turn = lv?.findings.find((f) => f.id.startsWith('turnshort:'));
  const free = Number(/Free turning circle: ([\d,]+) mm/.exec(turn?.text || '')?.[1]?.replace(',', ''));
  ok(turn && free > 0 && free < 1500, 'step 3: turning space under 1,500 (free circle ' + free + ' mm): ' + turn?.text.slice(0, 120));
  await page.click('[data-design-finding^="turnshort:"] [data-design-show]'); await page.waitForTimeout(500);
  const circ = await page.evaluate(() => window.bimcraftPlan.view.livingDraw);
  ok(circ && circ.kind === 'circle' && circ.r > 300 && circ.r * 2 < 1500, 'step 3: the circle found is drawn on the plan (radius ' + circ?.r + ')', circ);
  if (SHOTS) { await page.evaluate((c) => { const v = window.bimcraftPlan.view; v.cx = c[0]; v.cy = c[1]; v.scale = 0.2; v.render(); }, [(B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2]); await page.waitForTimeout(300); await page.locator('[data-plan-wrap]').screenshot({ path: path.join(SHOTS, 'living-3-circle.png') }); }
  await page.evaluate(() => { document.querySelector('[data-design-limits]').open = true; });
  await page.fill('[data-design-limit="turnDia"]', '1100'); await page.press('[data-design-limit="turnDia"]', 'Enter'); await page.waitForTimeout(600);
  ok(!(await kinds()).includes('turnshort'), 'step 3: type 1,100 as the limit and the finding goes (' + (await kinds()).join() + ')');
  const gone = await page.evaluate(() => window.bimcraftPlan.view.livingDraw);
  ok(gone === null, 'step 3: the drawing goes with the finding');
  await page.fill('[data-design-limit="turnDia"]', ''); await page.press('[data-design-limit="turnDia"]', 'Enter'); await page.waitForTimeout(400);
  ok((await kinds()).includes('turnshort'), 'the starting figure is back with an empty box');
  await shot('living-3-bath');

  console.log('== step 4: a bedroom with a bed that leaves 500 mm to each wall on the way to the wardrobe');
  const walls = (await call('walls_list', {})).structuredContent.walls;
  const south = walls.find((w) => { const a = w.a || w.start, b = w.b || w.end; return Math.abs(a[1]) < 1 && Math.abs(b[1]) < 1 && Math.min(a[0], b[0]) > 9000 && Math.max(a[0], b[0]) < 13500; });
  const dd = await call('opening_add', { wall: south.guid, kind: 'door', offset: 1000, width: 760, height: 2040 }); await settled();
  ok(!dd.isError, 'a door in the bedroom\'s south wall', dd.content?.[0]?.text);
  const cx = (D.x0 + D.x1) / 2;
  await place('fam-bed', cx, D.y0 + 3500, 180); await settled();
  await place('fam-wardrobe', cx, D.y1 - 600, 0); await settled();
  await refresh(); lv = await living();
  console.log('   bedroom:', JSON.stringify(lv?.findings.filter((f) => /^walk/.test(f.id)).map((f) => f.id + ' | ' + f.text.slice(0, 260))));
  const wp = lv?.findings.filter((f) => f.id.startsWith('walkpiece:'));
  const got = Number(/Narrowest place on the way: ([\d,]+) mm/.exec(wp?.[0]?.text || '')?.[1]?.replace(',', ''));
  ok(wp?.length >= 1 && got >= 470 && got <= 540 && /900 mm|Narrowest way wanted: 900/.test(wp[0].text), 'step 4: walking width ~500 against 900 (' + got + ')');
  await page.click('[data-design-finding^="walkpiece:"] [data-design-show]'); await page.waitForTimeout(500);
  const pt = await page.evaluate(() => window.bimcraftPlan.view.livingDraw);
  ok(pt && pt.kind === 'point' && pt.x > D.x0 && pt.x < D.x1 && pt.y > D.y0 && pt.y < D.y1, 'step 4: the narrow place is marked on the plan at ' + pt?.x + ', ' + pt?.y, pt);
  await shot('living-4-way');

  console.log('== step 5: people');
  ok(!(await kinds()).some((k) => /^(bedsshort|bathsshort|wcshort)$/.test(k)), 'People empty: no beds or bathrooms findings');
  await page.fill('[data-living-people]', '4'); await page.press('[data-living-people]', 'Enter'); await page.waitForTimeout(700);
  lv = await living();
  const bs = lv.findings.find((f) => f.id.startsWith('bedsshort:')), bh = lv.findings.find((f) => f.id.startsWith('bathsshort:'));
  ok(bs && /4 people, 2 sleeping place/.test(bs.text) && /Sleeping places: 2/.test(bs.text), 'step 5: beds short, 2 of 4: ' + bs?.text.slice(0, 120));
  ok(bh && /4 people share 1 bathroom/.test(bh.text), 'step 5: bathrooms short: ' + bh?.text.slice(0, 100));
  await shot('living-5-people');
  await page.fill('[data-living-people]', '0'); await page.press('[data-living-people]', 'Enter'); await page.waitForTimeout(700);
  ok(!(await kinds()).some((k) => /^(bedsshort|bathsshort|wcshort)$/.test(k)), 'step 5: People 0: neither is shown');

  console.log('== step 6: a cabinet with no telling name, Mark as fridge; save, reload');
  const kp = await inRoom(K);
  const fr = kp.find((p) => p.name === 'Fridge');
  await nameIt(fr.guid, 'Unit 7'); await refresh();
  ok((await kinds()).includes('trimissing') && !(await kinds()).includes('triangle'), 'with the name Unit 7 the triangle cannot be measured (' + (await kinds()).join() + ')');
  const none = await page.evaluate(() => document.querySelector('[data-living-mark]').value);
  void none;
  await page.evaluate((g) => window.bimcraftDesignUi.show([g]), fr.guid); await page.waitForTimeout(300);
  console.log('   selected', JSON.stringify(await page.evaluate(() => window.bimcraftDesignUi.selected())), 'fridge', fr.guid);
  await page.selectOption('[data-living-mark]', 'fridge'); await page.waitForTimeout(700);
  console.log('   status', await page.textContent('[data-status]'), 'marks', await page.evaluate(() => localStorage.getItem('bimcraft.livingmarks')));
  console.log('   findings', JSON.stringify((await living()).findings.filter((f) => /^trimissing/.test(f.id)).map((f) => f.id + ' | ' + f.text.slice(0, 200))));
  ok((await kinds()).includes('triangle') && !(await kinds()).includes('trimissing'), 'step 6: Mark as fridge makes the triangle appear (' + (await kinds()).join() + ')');
  await page.fill('[data-living-people]', '5'); await page.press('[data-living-people]', 'Enter'); await page.waitForTimeout(500);
  await page.evaluate(() => { document.querySelector('[data-design-limits]').open = true; });
  await page.fill('[data-design-limit="turnDia"]', '1200'); await page.press('[data-design-limit="turnDia"]', 'Enter'); await page.waitForTimeout(500);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-save]')]);
  const saved = '/tmp/mw100/living-saved.ifc'; await dl.saveAs(saved);
  page.on('dialog', (d) => d.accept().catch(() => {}));
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', saved);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.click('[data-rtab="design"]'); await page.waitForSelector('[data-design-group="living"]'); await page.waitForTimeout(800);
  ok((await kinds()).includes('triangle') && !(await kinds()).includes('trimissing'), 'step 6: after save and reload the mark is back (the triangle shows: ' + (await kinds()).join() + ')');
  const back = await page.evaluate(() => ({ people: document.querySelector('[data-living-people]').value, turn: document.querySelector('[data-design-limit="turnDia"]').value, marks: document.querySelector('[data-living-marks]')?.dataset.livingMarks }));
  ok(back.people === '5' && /1200|1,200/.test(back.turn) && back.marks === '1', 'step 6: the typed limits are back: ' + JSON.stringify(back));
  await shot('living-6-reload');

  console.log('== step 7: the other groups read as the Design checks alone read them');
  const cmp = await page.evaluate(async () => {
    const DC = await import('/assets/apps/bimcraft/dev/design-checks.js'), DR = await import('/assets/apps/bimcraft/dev/design-read.js');
    const raw = JSON.parse(localStorage.getItem('bimcraft.designlimits') || '{}'), r = DC.runDesignChecks(DR.readDesignInput(window.bimcraftFitCheck.editor(), {}), raw);
    const o = {}; for (const f of r.findings) o[f.group] = (o[f.group] || 0) + 1;
    const dom = {}; for (const g of document.querySelectorAll('[data-design-group]')) if (g.dataset.designGroup !== 'living') dom[g.dataset.designGroup] = Number(/\((\d+)\)/.exec(g.querySelector('h3').textContent)?.[1] || 0);
    return { o, dom, groups: [...new Set(r.findings.map((f) => f.group))] };
  });
  ok(!cmp.groups.includes('living') && Object.entries(cmp.dom).every(([g, n]) => n === (cmp.o[g] || 0)), 'step 7: the four groups\' counts equal runDesignChecks alone: ' + JSON.stringify(cmp.dom));
  ok(problems.length === 0, 'no console errors', problems.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().slice(0, 900)); await shot('living-fail').catch(() => {}); }
await browser.close();
console.log(pass + ' ok, ' + fail + ' failed' + (problems.length ? '\n' + problems.slice(0, 6).join('\n') : ''));
process.exit(fail ? 1 : 0);
