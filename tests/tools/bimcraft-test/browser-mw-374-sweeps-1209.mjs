#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.374: profiles drawn in the Profile view and swept along a room, walls, roof eaves and a path; follows a moved wall and a new door;
 * schedule; IFC out and in. Against the lab.   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw-374-sweeps-1209.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mw374sw', 'mw374');
const { page, ok, shot } = T;
const near = (a, b, e = 2) => Math.abs(a - b) <= e;
const E = '/assets/apps/bimcraft/dev/';
const SW = () => page.evaluate(() => window.bimcraftSweeps.read().then?.(() => null) ?? null).catch(() => null);
const sweeps = () => page.evaluate(async (E) => { const SM = await import(E + 'sweeps-model.js'), { ModelWriter } = await import(E + 'model-write.js'); const A = window.bimcraftPicture.ext, ed = A.ed(); return SM.readSweeps(new ModelWriter(ed.W, ed.api, ed.mid)).map((s) => ({ guid: s.guid, mode: s.mode, where: s.where, name: s.profile?.name, length: s.length, state: s.state, key: s.key })); }, E);
const commit = (code, label) => page.evaluate(async ([E, code, label]) => { const OPS = await import(E + 'model-ops.js'), A = window.bimcraftPicture.ext; const fn = new Function('OPS', 'A', 'return (' + code + ')'); A.commit(fn(OPS, A), { label, verb: 'Did' }); }, [E, code, label]);
const view = (x, y) => page.evaluate(([x, y]) => { const svg = document.querySelector('[data-sw-view]'), V = window.bimcraftSweeps.state.view, b = svg.getBoundingClientRect(), k = Math.min(b.width / V.w, b.height / V.h), ox = b.left + (b.width - V.w * k) / 2, oy = b.top + (b.height - V.h * k) / 2, y0 = -(V.y + V.h); return [ox + (x - V.x) * k, oy + (-y - y0) * k]; }, [x, y]);
const vclick = async (x, y) => { const [px, py] = await view(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(120); };
try {
  await T.newPlan();
  console.log('== a house: 8 x 5 m, an inner wall, doors, a roof');
  await commit(`OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{a:[0,0],b:[8000,0]},{a:[8000,0],b:[8000,5000]},{a:[8000,5000],b:[0,5000]},{a:[0,5000],b:[0,0]}], typeKey: 'ext-2x6', height: 3000, extSide: 'right' })`, 'Walls'); await T.settled();
  await commit(`OPS.drawWalls({ storey: A.S.data.levels[0].guid, segs: [{a:[4000,0],b:[4000,5000]}], typeKey: 'int-2x4', height: 3000 })`, 'Inner'); await T.settled();
  const ws = await page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, typeKey: w.typeKey })));
  const south = ws.find((w) => w.a[1] === 0 && w.b[1] === 0 && w.typeKey === 'ext-2x6'), inner = ws.find((w) => w.typeKey === 'int-2x4');
  await commit(`OPS.placeOpening({ wall: '${south.guid}', typeKey: 'door-single', offset: 1000, face: 'left' })`, 'Door'); await T.settled();
  await commit(`OPS.placeOpening({ wall: '${inner.guid}', typeKey: 'door-single', offset: 3500, face: 'left' })`, 'Door'); await T.settled();
  await commit(`OPS.placeRoof({ storey: A.S.data.levels[0].guid, seed: [2000, 2500], pitch: 30, overhang: 400 })`, 'Roof'); await T.settled();
  ok(await page.evaluate(() => window.bimcraftPlan.state.data.derived.spaces.length) === 2, 'two rooms');

  console.log('== 1. the panel and the Profile view');
  ok(await page.evaluate(() => !!document.querySelector('[data-sweeps-open]')), 'Walls menu has Profiles and sweeps…');
  await page.evaluate(() => document.querySelector('[data-sweeps-open]').click());
  await page.waitForSelector('[data-sweeps]:not([hidden]) [data-sw-view]');
  const names0 = await page.evaluate(() => [...document.querySelectorAll('[data-sw-profile]')].map((e) => e.textContent));
  ok(names0.length === 5 && names0.some((n) => /Half-round gutter/.test(n)), 'five starting profiles are listed', names0);
  await page.click('[data-sw-new]'); await page.waitForTimeout(200);
  await page.selectOption('[data-sw-snap]', '1'); await page.selectOption('[data-sw-tool]', 'line');
  for (const [x, y] of [[0, 0], [15, 0], [15, 100], [8, 100], [8, 15], [0, 15]]) await vclick(x, y);
  const draft = await page.evaluate(() => JSON.parse(JSON.stringify(window.bimcraftSweeps.state.draft.loops[0])));
  ok(draft.length === 6 && draft[2].x === 15 && draft[2].y === 100 && draft[4].y === 15, 'an L drawn with the line tool, six points, 15 x 100', draft);
  await page.selectOption('[data-sw-tool]', 'arc');
  const [ax, ay] = await view(11.5, 100); await page.mouse.click(ax, ay); await page.waitForTimeout(200);
  ok(await page.isVisible('[data-sw-arc]'), 'the arc tool selects the top side and shows its angle');
  await page.fill('[data-sw-arc]', '180'); await page.dispatchEvent('[data-sw-arc]', 'change'); await page.waitForTimeout(200);
  const bulge = await page.evaluate(() => window.bimcraftSweeps.state.draft.loops[0][2].bulge);
  ok(near(bulge, 1, 1e-6), 'a rounded top: the side is a half circle (bulge 1)', bulge);
  await page.fill('[data-sw-name]', 'L skirting'); await page.dispatchEvent('[data-sw-name]', 'change');
  await shot('01-profile-view');
  await page.click('[data-sw-saveprofile]'); await page.waitForTimeout(1200); await T.settled();
  const names1 = await page.evaluate(() => [...document.querySelectorAll('[data-sw-profile]')].map((e) => e.textContent));
  ok(names1.length === 6 && names1.some((n) => /L skirting/.test(n)), 'saved by name: it is in the list', names1);
  ok(!(await page.isVisible('[data-sw-err]')), 'no refusal shown');
  // a crossing outline is refused
  await page.click('[data-sw-new]'); await page.waitForTimeout(150);
  await page.selectOption('[data-sw-snap]', '1'); await page.selectOption('[data-sw-tool]', 'line');
  for (const [x, y] of [[0, 0], [100, 0], [0, 60], [100, 60]]) await vclick(x, y);
  await page.fill('[data-sw-name]', 'Bow'); await page.dispatchEvent('[data-sw-name]', 'change');
  await page.click('[data-sw-saveprofile]'); await page.waitForTimeout(600);
  console.log('   draft:', await page.evaluate(() => JSON.stringify(window.bimcraftSweeps.state.draft.loops)), 'err:', await page.evaluate(() => document.querySelector('[data-sw-err]')?.textContent || ''));
  ok(await page.isVisible('[data-sw-err]') && /crosses/.test(await page.textContent('[data-sw-err]')), 'a profile that crosses itself is refused with a sentence', await page.textContent('[data-sw-err]').catch(() => ''));
  await page.evaluate(() => window.bimcraftSweeps.select(document.querySelector('[data-sw-profile]').dataset.swProfile));

  console.log('== 2. Round a room, wall foot');
  const profIds = await page.evaluate(() => [...document.querySelectorAll('[data-sw-useprofile] option')].map((o) => [o.value, o.textContent]));
  const mine = profIds.find((p) => /L skirting/.test(p[1]));
  await page.selectOption('[data-sw-useprofile]', mine[0]);
  await page.selectOption('[data-sw-mode]', 'room'); await page.waitForTimeout(150);
  const rooms = await page.evaluate(() => [...document.querySelectorAll('[data-sw-host] option')].map((o) => [o.value, o.textContent]));
  const spaces = await page.evaluate(() => window.bimcraftPlan.state.data.derived.spaces.map((s) => ({ guid: s.guid, seed: s.seed })));
  const westG = spaces.find((s) => s.seed[0] < 4000).guid, eastG = spaces.find((s) => s.seed[0] > 4000).guid;
  ok(rooms.length === 2, 'two rooms to choose from', rooms);
  await page.selectOption('[data-sw-where]', 'foot'); await page.selectOption('[data-sw-host]', westG);
  ok(await page.isChecked('[data-sw-stop]'), 'Stop at doors is ticked for the wall foot');
  await page.click('[data-sw-do]'); await page.waitForTimeout(1500); await T.settled();
  let sw = await sweeps();
  ok(sw.length === 1 && sw[0].mode === 'room' && sw[0].name === 'L skirting' && sw[0].state === 'ok', 'skirting round the west room: one element', sw);
  const len0 = sw[0].length;
  // west room inside: x 100..3950 (inner wall half thickness), y 100..4900 roughly; perimeter less two doors (900 + 900 or so)
  ok(len0 > 14000 && len0 < 17500, 'its length is the room round less the doors: ' + Math.round(len0), len0);
  await shot('02-skirting-room');
  const planSegs = await page.evaluate(() => { const sc = window.bimcraftPlan.view.scene; return (sc.below || []).filter((b) => b.key === -2).reduce((n, b) => n + b.segs.length / 4, 0); });
  ok(planSegs >= 8, 'the plan draws the skirting outline below the cut plane (' + planSegs + ' segments)', planSegs);

  console.log('== 3. a second door and a wall moved');
  await commit(`OPS.placeOpening({ wall: '${south.guid}', typeKey: 'door-single', offset: 2500, face: 'left' })`, 'Door 2'); await T.settled();
  sw = await sweeps();
  ok(sw[0].length < len0 - 800 && sw[0].state === 'ok', 'the second door in the south wall: the skirting stops there too', [sw[0].length, len0]);
  const len1 = sw[0].length;
  await commit(`OPS.changeWall('${inner.guid}', { a: [3500, 0], b: [3500, 5000] })`, 'Move wall'); await T.settled();
  sw = await sweeps();
  ok(sw[0].length < len1 - 400, 'the inner wall moved 500 west: the skirting follows the smaller room', [sw[0].length, len1]);

  console.log('== 4. cornice in the other room, gutter on the eaves');
  await page.selectOption('[data-sw-useprofile]', await page.evaluate(() => [...document.querySelectorAll('[data-sw-useprofile] option')].find((o) => /Cove/.test(o.textContent)).value));
  await page.selectOption('[data-sw-where]', 'top'); await page.selectOption('[data-sw-host]', eastG);
  ok(!(await page.isChecked('[data-sw-stop]')), 'Stop at doors is off at the wall top (a cornice runs over doors)');
  await page.click('[data-sw-do]'); await page.waitForTimeout(1500); await T.settled();
  await page.selectOption('[data-sw-useprofile]', await page.evaluate(() => [...document.querySelectorAll('[data-sw-useprofile] option')].find((o) => /gutter/i.test(o.textContent)).value));
  await page.selectOption('[data-sw-mode]', 'roof'); await page.waitForTimeout(150);
  await page.selectOption('[data-sw-where]', 'eave');
  await page.click('[data-sw-do]'); await page.waitForTimeout(1800); await T.settled();
  sw = await sweeps();
  const cn = sw.find((s) => s.name === 'Cove cornice'), gu = sw.find((s) => /gutter/i.test(s.name || ''));
  const aboveSegs = await page.evaluate(() => (window.bimcraftPlan.view.scene.above || []).filter((b) => b.key === -2).reduce((n, b) => n + b.segs.length / 4, 0));
  ok(aboveSegs >= 8, 'the cornice at the wall top is drawn as above the cut (' + aboveSegs + ' segments)', aboveSegs);
  ok(!!cn && cn.where === 'top' && cn.length > 12000, 'cornice at the wall top in the east room', cn);
  ok(!!gu && gu.mode === 'roof' && gu.length > 18000, 'gutter along the eaves of the roof', gu);
  await shot('03-trims');
  await page.evaluate(() => window.bimcraftSweeps.close()); await page.waitForTimeout(1500); await shot('03b-model');
  const err = await page.evaluate(() => document.querySelector('[data-sw-err]')?.textContent || '');
  ok(err === '', 'no refusal', err);

  console.log('== 5. the 3D model has them; the schedule; IFC out and in');
  const three = await page.evaluate(async (E) => { const A = window.bimcraftPicture.ext, ed = A.ed(); const t = new TextDecoder().decode(ed.save()); return { cov: (t.match(/IFCCOVERING\(/g) || []).length, sk: /SKIRTINGBOARD/.test(t), ps: (t.match(/CadCraft_Sweep'/g) || []).length, mesh: /IFCTRIANGULATEDFACESET|IFCFACETEDBREP/.test(t), size: t.length }; }, E);
  ok(three.cov >= 3 && three.sk && three.ps >= 3 && three.mesh, 'IFC written: coverings with mesh bodies, one a skirting board', three);
  await page.evaluate(() => window.bimcraftSweeps.close());
  const sched = await page.evaluate(() => { const o = [...document.querySelectorAll('[data-msched-kind] option, select option')].find((x) => x.value === 'sweeps'); return o ? o.textContent : null; });
  console.log('   schedule option:', sched);
  const bytes = await page.evaluate(() => Array.from(window.bimcraftPicture.ext.ed().save()));
  const lens = (await sweeps()).map((s) => [s.name, Math.round(s.length)]);
  await page.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', { name: 'trims.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => !!window.bimcraftPicture?.ext?.ed?.()?.mid !== undefined && !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  const again = await sweeps();
  ok(again.length === lens.length && again.every((s) => lens.some((l) => l[0] === s.name && l[1] === Math.round(s.length))), 'the IFC opened again: the trims are there with the same lengths', [again.map((s) => [s.name, Math.round(s.length)]), lens]);
  await shot('04-reopened');
} catch (e) { T.ok(false, 'script error: ' + (e?.stack || e).toString().slice(0, 600)); }
await T.finish();
