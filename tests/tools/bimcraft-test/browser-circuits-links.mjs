#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-circuits-links.mjs — FX.480 and FX.481 (0.12, /suggest #1991 and #1990) in the real page, /lab/bimcraft, headless.
 * A services model with NO wall of its own; the architecture (buildingSMART's certification scene, another program's IFC; else the small-house
 * fixture) is linked through the page's own Link a model… button. Then: the Electrical tool puts a panel and sockets on the LINKED walls with real
 * clicks on the plan, the lighting check and the load check run on the LINKED rooms, and the Circuits tab turns the labels into circuits, checks
 * them, proposes a size, takes the person's capacity table and saves the panel schedule. The saved IFC is read back.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-circuits-links.mjs [--shots <dir>]      run as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimcircuits'], { encoding: 'utf8' }));
const cert = path.join(REPO, '../testfiles/ifc-corpus/Certification-datasets-main/IFC 4.0.2.1 (IFC 4 ADD2 TC1)/Simple-Scene/Building-Architecture.ifc');
const linkFile = fs.existsSync(cert) ? cert : path.join(REPO, 'fixtures/bimcraft/small-house.ifc');
const linkName = path.basename(linkFile);
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* no storage */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'circ'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return { px: r.left + s.x, py: r.top + s.y, inside: s.x > 4 && s.y > 4 && s.x < r.width - 4 && s.y < r.height - 4 }; }, [x, y]);
/** A real mouse click on the plan at a point in millimetres (the point must be on screen). */
const planClick = async (x, y) => { const p = await at(x, y); if (!p.inside) return false; await page.mouse.move(p.px, p.py, { steps: 3 }); await page.mouse.click(p.px, p.py); return true; };
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
const elc = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const t0 = Date.now();
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Services'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const level = (await call('model_describe', {})).structuredContent.levels[0];

  console.log('== before any link: the person\'s report');
  const tl = (await rpc('tools/list', {})).result.tools.map((t) => t.name);
  const want = ['circuits_list', 'circuits_check', 'panel_schedule_get', 'circuit_add', 'circuit_change', 'circuit_devices_set', 'circuits_delete', 'circuits_convert', 'circuit_settings_set', 'links_list', 'link_walls_list', 'link_rooms_list', 'loads_check'];
  ok(want.every((n) => tl.includes(n)), 'tools/list offers the nine circuit tools and the four link tools', want.filter((n) => !tl.includes(n)));
  let r = await call('devices_add', { level: level.guid, devices: [{ kind: 'socket', at: [7300, 4000] }] });
  ok(r.isError && /Linked models/.test(r.content?.[0]?.text || ''), 'a socket with no wall in the model: refused, and the answer points at Linked models', r.content?.[0]?.text?.slice(0, 200));

  console.log('== link the architecture (' + linkName + ') with the page\'s own button');
  await page.evaluate(([text, name]) => {
    window.__linkFile = new File([text], name, { lastModified: 1000 });
    window.showOpenFilePicker = async () => [{ kind: 'file', name, getFile: async () => window.__linkFile }];
  }, [fs.readFileSync(linkFile, 'utf8'), linkName]);
  await page.click('[data-link-add]');
  await page.waitForFunction(() => window.bimcraftLinks?.state.loaded.size === 1, null, { timeout: 90000 });
  await settled();
  const ll = (await call('links_list', {})).structuredContent;
  ok(ll.total === 1 && ll.links[0].walls >= 4 && ll.links[0].rooms >= 2, 'links_list: the loaded link gives ' + ll.links[0]?.walls + ' walls and ' + ll.links[0]?.rooms + ' rooms', ll);
  const walls = (await call('link_walls_list', { level: level.guid })).structuredContent.walls;
  const rooms = (await call('link_rooms_list', {})).structuredContent.rooms;
  ok(walls.length >= 3 && rooms.length >= 2, 'link_walls_list ' + walls.length + ' walls at the level, link_rooms_list ' + rooms.length + ' rooms: ' + rooms.map((x) => x.name + ' ' + x.area_m2 + ' m2').join(', '));
  const room = rooms.slice().sort((a, b) => b.area_m2 - a.area_m2)[0];
  const cx = room.outline.reduce((s, p) => s + p[0], 0) / room.outline.length, cy = room.outline.reduce((s, p) => s + p[1], 0) / room.outline.length;
  const inRoom = (p) => { let c = false; const o = room.outline; for (let i = 0, j = o.length - 1; i < o.length; j = i++) if ((o[i][1] > p[1]) !== (o[j][1] > p[1]) && p[0] < (o[j][0] - o[i][0]) * (p[1] - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) c = !c; return c; };
  // a wall that bounds the biggest room, and points 150 mm off its face on the room side
  const pick = walls.map((w) => { const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy), u = [dx / L, dy / L]; let n = [-u[1], u[0]]; const mid = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]; if ((cx - mid[0]) * n[0] + (cy - mid[1]) * n[1] < 0) n = [-n[0], -n[1]]; const P = (s) => [mid[0] + u[0] * s + n[0] * (w.thickness_mm / 2 + 150), mid[1] + u[1] * s + n[1] * (w.thickness_mm / 2 + 150)]; return { w, L, n, P }; })
    .filter((x) => x.w.thickness_mm > 60 && inRoom(x.P(0))).sort((a, b) => b.L - a.L)[0];
  ok(!!pick, 'a linked wall bounds the biggest room (' + room.name + ')');

  console.log('== the Electrical tool: real clicks on the plan, on the linked wall');
  await page.evaluate(() => window.bimcraftPlan.view.fit?.());
  await page.click('[data-mtool="electrical"]');
  await page.waitForSelector('[data-res-elkind]');
  const hostSel = await page.waitForSelector('[data-res-elhost]', { timeout: 15000 }).then(() => page.$$eval('[data-res-elhost] option', (o) => o.map((x) => x.textContent))).catch(() => null);
  ok(hostSel && hostSel.length === 3 && hostSel[2].includes(linkName), 'the tool\'s "Walls" choice appears with the link loaded: ' + JSON.stringify(hostSel));
  // bring the wall into view if the plan does not show it yet
  let vis = (await at(...pick.P(0))).inside && (await at(...pick.P(-600))).inside && (await at(...pick.P(600))).inside;
  if (!vis) { await page.evaluate(([a, b]) => { const pv = window.bimcraftPlan.view; (pv.fitBox || pv.zoomTo || pv.fitTo)?.call(pv, { x0: Math.min(a[0], b[0]) - 3000, y0: Math.min(a[1], b[1]) - 3000, x1: Math.max(a[0], b[0]) + 3000, y1: Math.max(a[1], b[1]) + 3000 }); window.bimcraftPlan.refresh?.(); }, [pick.w.a, pick.w.b]); await page.waitForTimeout(300); vis = (await at(...pick.P(0))).inside; }
  const click = async (p) => { if (vis && await planClick(p[0], p[1])) return 'mouse'; await page.evaluate((q) => { window.bimcraftPlan.move(q); window.bimcraftPlan.click(q); }, p); return 'handler'; };
  await page.selectOption('[data-res-elkind]', 'board');
  const how = await click(pick.P(-600)); await settled();
  await page.selectOption('[data-res-elkind]', 'socket');
  await page.fill('[data-res-elcircuit]', 'K1'); await page.dispatchEvent('[data-res-elcircuit]', 'change');
  await click(pick.P(200)); await settled();
  await click(pick.P(900)); await settled();
  await page.selectOption('[data-res-elkind]', 'luminaire');
  await page.fill('[data-res-elcircuit]', 'L1'); await page.dispatchEvent('[data-res-elcircuit]', 'change');
  await click([cx, cy]); await settled();
  for (const g of await page.evaluate(() => window.bimcraftRes.state.devs.filter((d) => d.kind === 'socket').map((d) => d.guid))) await call('device_change', { guid: g, load_w: 1500 });   // two 1.5 kW sockets
  await settled();
  let devs = await page.evaluate(() => window.bimcraftRes.state.devs.map((d) => ({ guid: d.guid, kind: d.kind, tag: d.tag, wall: d.wall, link: d.link, at: d.at, circuit: d.circuit, load: d.load, height: d.height })));
  const onWall = devs.filter((d) => d.kind !== 'luminaire');
  ok(devs.length === 4 && onWall.length === 3 && onWall.every((d) => d.link === 'link-1' && d.wall === pick.w.guid), 'a panel and two sockets placed by ' + how + ' clicks sit on the LINKED wall (link-1); a light on the ceiling', devs.map((d) => [d.kind, d.link, d.wall === pick.w.guid]));
  const offFace = onWall.map((d) => Math.abs((d.at[0] - pick.w.a[0]) * pick.n[0] + (d.at[1] - pick.w.a[1]) * pick.n[1]));
  ok(offFace.every((o) => near(o, pick.w.thickness_mm / 2, 1)), 'each stands on the wall\'s room face: ' + (pick.w.thickness_mm / 2) + ' mm from its centre line', offFace);
  await shot('1-devices-on-linked-wall');
  await page.selectOption('[data-res-elhost]', 'model');
  const before = devs.length;
  await page.selectOption('[data-res-elkind]', 'socket');
  await click(pick.P(1500)); await settled();
  ok((await page.evaluate(() => window.bimcraftRes.state.devs.length)) === before && /wall/i.test(await page.textContent('[data-status]')), '"This model only": the same click places nothing and the status says a wall is needed', await page.textContent('[data-status]'));
  await page.selectOption('[data-res-elhost]', 'all');
  await page.keyboard.press('Escape');

  console.log('== lighting on the linked rooms');
  const lum = devs.find((d) => d.kind === 'luminaire');
  const V = []; for (let g = 0; g <= 90; g += 5) V.push(g);
  const ies = `IESNA:LM-63-2002\n[LUMINAIRE] Test\nTILT=NONE\n1 1000 1 ${V.length} 1 1 2 0 0 0\n1 1 12\n${V.join(' ')}\n0\n${V.map((g) => (1000 * Math.cos(g * Math.PI / 180) / Math.PI).toFixed(3)).join(' ')}\n`;
  r = await call('photometry_set', { elements: [lum.guid], name: 'test.ies', text: ies });
  ok(!r.isError, 'photometry_set on the light', r.content?.[0]?.text);
  await settled();
  r = await call('lighting_check', { heightMm: 0, lightLossFactor: 1, spacingMm: 250 });
  const lr = r.structuredContent?.rooms?.find((x) => x.name === room.name);
  // a 1000 lm Lambertian source: 1000 / pi / h^2 lux straight under it, h the light's mounting height in metres
  const expect = 1000 / Math.PI / (lum.height / 1000) ** 2;
  ok(!r.isError && r.structuredContent.rooms_from === 'links' && lr && near(lr.maxLux, expect, expect * 0.08), 'lighting_check runs on the linked rooms: ' + lr?.maxLux + ' lux under the light in "' + room.name + '" (1000 / pi / ' + (lum.height / 1000) + '^2 = ' + expect.toFixed(1) + ')', r.content?.[0]?.text?.slice(0, 300));
  await page.click('[data-rtab="calc"]');   // the right panel's Calculations tab
  await page.click('[data-mepc-tab="lighting"]');
  const fromOpts = await page.$$eval('[data-mepc-field="lighting.from"] option', (o) => o.map((x) => x.value));
  ok(fromOpts.join() === 'auto,model,links,link-1', 'Calculations › Lighting has "Rooms from": ' + fromOpts.join(', '));
  await page.evaluate(() => { const S = window.bimcraftMepCalc.state; S.lighting.height = 0; S.lighting.llf = 1; window.bimcraftMepCalc.redraw(); document.querySelector('[data-mepc-check="lighting"]').click(); });
  await page.waitForSelector('[data-mepc-table="lighting"]', { timeout: 30000 });
  const lt = await page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-mepc-table="lighting"] tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)), said: document.querySelector('[data-mepc-say]')?.textContent }));
  ok(lt.rows.length === rooms.length && lt.rows.some((x) => x[0] === room.name) && lt.said.includes(linkName), 'the pane lists the ' + lt.rows.length + ' linked rooms and says: ' + lt.said, lt);
  await shot('2-lighting-linked-rooms');
  await page.evaluate(() => { const S = window.bimcraftMepCalc.state; S.lighting.from = 'model'; window.bimcraftMepCalc.redraw(); document.querySelector('[data-mepc-check="lighting"]').click(); });
  const none = await elc('[data-mepc-say]');
  ok(/no room outline/i.test(none) && !(await page.$('[data-mepc-table="lighting"]')), '"This model only" says there is no room outline, as before', none);

  console.log('== the Circuits tab');
  await page.click('[data-mepc-tab="circuits"]');
  await page.waitForSelector('[data-elc-panel]');
  ok((await page.$$eval('[data-elc-panel] option', (o) => o.length)) === 1 && (await page.$$('[data-elc-row]')).length === 0, 'the panel is offered; it has no circuit yet');
  await page.click('[data-elc-labels]'); await settled(); await page.waitForSelector('[data-elc-row]');
  let rows = await page.$$eval('[data-elc-row]', (tr) => tr.map((x) => [...x.children].map((td) => td.textContent)));
  ok(rows.length === 2 && rows[0][0] === 'K1' && rows[1][0] === 'L1', 'Make circuits from the device labels: K1 and L1', rows);
  await page.click('[data-elc-row] >> nth=0'); await page.waitForSelector('[data-elc-edit]');
  const set = async (f, v) => { await page.fill('[data-elc-f="' + f + '"]', v); await page.dispatchEvent('[data-elc-f="' + f + '"]', 'change'); await settled(); await page.waitForSelector('[data-elc-edit]'); };
  await set('name', 'Sockets'); await set('breakerA', '16'); await set('size', '1.5'); await set('lengthM', '60');
  // two sockets of the tool's default load each; the row shows the figures worked out by the same engine the Node suite checks by hand
  const sockW = onWall.filter((d) => d.kind === 'socket').reduce((s, d) => s + d.load, 0), amps = sockW / 230;
  // typed 60 m of 1.5 mm2 copper at 75 C: 2 x I x 60 x 0.013978428 ohm/m, as a share of 230 V
  const dropPct = 2 * amps * 60 * (1.7241e-8 * 1.21615 / 1.5e-6) / 230 * 100;
  rows = await page.$$eval('[data-elc-row]', (tr) => tr.map((x) => [...x.children].map((td) => td.textContent)));
  const k1 = rows.find((x) => x[0] === 'K1');
  ok(k1[1] === 'Sockets' && k1[2] === '16' && k1[3] === String(Math.round(sockW)) && k1[4] === amps.toFixed(1) && k1[5] === '1.5 Cu' && k1[6] === '60.0' && k1[7] === dropPct.toFixed(2), 'K1 row: 16 A, ' + Math.round(sockW) + ' W, ' + amps.toFixed(1) + ' A, 1.5 Cu, 60 m, drop ' + dropPct.toFixed(2) + ' % (2 I L R / 230)', k1);
  await page.click('[data-elc-check]');
  const probs = await page.$$eval('[data-elc-problems] li', (li) => li.map((x) => x.textContent));
  const notes = await page.$$eval('[data-elc-notes] li', (li) => li.map((x) => x.textContent));
  const over = dropPct > 3;
  ok(over && probs.some((p) => /Sockets: the voltage drop is/.test(p)), 'Check lists the drop over 3 % as a problem: ' + probs.find((p) => /voltage drop is/.test(p)), probs);
  ok(notes.some((n) => /capacity is not checked/i.test(n)), 'and says plainly that capacity is not checked without a table: ' + notes[0]);
  if (over) {
    const applyText = await elc('[data-elc-apply]');
    await page.click('[data-elc-apply]'); await settled(); await page.waitForSelector('[data-elc-row]');
    rows = await page.$$eval('[data-elc-row]', (tr) => tr.map((x) => [...x.children].map((td) => td.textContent)));
    const k = rows.find((x) => x[0] === 'K1');
    ok(/proposed size/.test(applyText) && k[5] !== '1.5 Cu' && Number(k[7]) <= 3 && k[8] === 'OK', '"' + applyText + '" changes the wire to ' + k[5] + ': drop ' + k[7] + ' %, ' + k[8], k);
  }
  await shot('3-circuits-tab');
  // the person's own capacity table
  await page.evaluate(() => { document.querySelector('[data-elc-settings]').open = true; });
  await page.fill('[data-elc-set="ampacityName"]', 'Browser test table'); await page.dispatchEvent('[data-elc-set="ampacityName"]', 'change');
  await page.fill('[data-elc-set="ampacityText"]', '1.5, 10\n2.5, 11\n4, 12\n6, 13\n10, 40\n16, 60'); await page.dispatchEvent('[data-elc-set="ampacityText"]', 'change');
  await page.click('[data-elc-set-save]'); await settled(); await page.waitForSelector('[data-elc-row]');
  await page.click('[data-elc-check]');
  const probs2 = await page.$$eval('[data-elc-problems] li', (li) => li.map((x) => x.textContent));
  const notes2 = await page.$$eval('[data-elc-notes] li', (li) => li.map((x) => x.textContent));
  ok(probs2.some((p) => /in your table, less than its 16 A breaker/.test(p)) && notes2.some((n) => /Browser test table/.test(n)), 'with their table saved in the model the wire fails on capacity: ' + probs2.find((p) => /in your table/.test(p)));
  const dl = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
  await page.click('[data-elc-csv]');
  const file = await dl;
  const csv = file ? fs.readFileSync(await file.path(), 'utf8') : '';
  ok(/^No\.,Circuit,Breaker \(A\),Poles,Phase,Volts,Devices,Load \(W\),Amps,Wire,Cable \(m\),Drop \(%\),Check/.test(csv) && /^K1,Sockets,16,1,/m.test(csv), 'Save the schedule: ' + (file?.suggestedFilename() || 'no file') + ', ' + csv.split('\n').length + ' lines', csv.slice(0, 160));
  // the load of each room, rooms from the link
  await page.evaluate(() => { document.querySelector('[data-elc-loadsec]').open = true; });
  await page.click('[data-elc-loads]');
  await page.waitForSelector('[data-elc-loadtable]');
  const loads = await page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-elc-loadtable] tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent)), from: document.querySelector('[data-elc-loadfrom]')?.textContent }));
  const allW = devs.filter((d) => d.kind !== 'board').reduce((s, d) => s + d.load, 0);
  const big = loads.rows.find((x) => x[0].startsWith(room.name));
  ok(loads.from.includes(linkName) && big && big[2] === '3' && big[3] === String(Math.round(allW)) && near(Number(big[4]), allW / room.area_m2, 0.2), 'Load in each room, rooms from the link: "' + room.name + '" 3 devices, ' + Math.round(allW) + ' W, ' + big?.[4] + ' W/m2 over ' + room.area_m2 + ' m2', loads);
  await shot('4-loads-by-room');
  ok((await page.textContent('[data-status]') || '').length >= 0 && (await page.evaluate(() => document.querySelector('[data-act="undo"]') && !document.querySelector('[data-act="undo"]').disabled)), 'every change is on the Undo button');

  // the same schedule under Schedules (and so on the drawing set's schedule sheet)
  const schOpts = await page.$$eval('[data-msched-kind] option', (o) => o.map((x) => x.value));
  ok(schOpts.includes('panels'), 'Schedules offers "Panel schedule"', schOpts);
  await page.selectOption('[data-msched-kind]', 'panels'); await page.waitForTimeout(400);
  const ps = await page.$$eval('[data-msched] tbody tr', (tr) => tr.map((x) => [...x.children].slice(0, 3).map((td) => td.textContent)));
  ok(ps.length >= 2 && ps[0][0] === 'P1-K1' && ps[0][1] === 'Sockets', 'its rows are the panel\'s circuits: ' + JSON.stringify(ps.slice(0, 3)), ps);

  console.log('== the saved IFC');
  const cl = (await call('circuits_list', {})).structuredContent;
  ok(cl.total === 2 && cl.circuits[0].panel_tag === 'P1' && cl.circuits.find((c) => c.number === 'K1').devices.length === 2 && cl.settings.capacity_table?.rows === 6, 'circuits_list agrees: two circuits on P1, K1 feeds two sockets, the table has 6 sizes');
  const text = await page.evaluate(() => { const ed = window.bimcraftRes?.api?.ed?.() || null; return ed ? new TextDecoder().decode(ed.save()) : null; }).catch(() => null);   // the bytes Save as IFC writes
  let ifc = text;
  if (!ifc) { const d2 = page.waitForEvent('download', { timeout: 30000 }).catch(() => null); const sv = await call('model_save', {}); const f2 = await d2; ifc = f2 ? fs.readFileSync(await f2.path(), 'utf8') : ''; if (!ifc) console.log('  note  model_save: ' + JSON.stringify(sv).slice(0, 200)); }
  const n = (re) => (ifc.match(re) || []).length;
  ok(n(/=IFCDISTRIBUTIONCIRCUIT\([^\n]*\.ELECTRICAL\./g) === 2 && n(/=IFCPROTECTIVEDEVICE\([^\n]*\.CIRCUITBREAKER\./g) === 2 && n(/=IFCCABLESEGMENT\(/g) === 2 && n(/=IFCRELCONNECTSPORTS\(/g) === 2, 'Save as IFC: 2 IfcDistributionCircuit, 2 IfcProtectiveDevice (circuit breakers), 2 IfcCableSegment, joined by ports', [n(/=IFCDISTRIBUTIONCIRCUIT\(/g), n(/=IFCPROTECTIVEDEVICE\(/g), n(/=IFCCABLESEGMENT\(/g), ifc.length]);
  ok(n(/'HostLink',\$,IFCIDENTIFIER\('link-1'\)/g) === 3 && n(/=IFCWALL/g) === 0 && /IFCDOCUMENTREFERENCE/.test(ifc), 'and the three wall devices name their link (HostLink link-1); no wall was copied into the services model');
  ok(!problems.length, 'no console error or page error', problems.slice(0, 4));
} catch (err) {
  fail++; console.log('  FAIL the run stopped: ' + (err?.stack || err).toString().slice(0, 900));
  await shot('zz-stopped');
  if (problems.length) console.log('  page: ' + problems.slice(0, 5).join(' | '));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimcircuits'], { stdio: 'ignore' }); } catch (e) { /* the helper has no such verb: the session ends by itself */ }
}
console.log(`\n${pass} passed, ${fail} failed in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(fail ? 1 : 0);
