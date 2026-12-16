#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.603 finish: lines_trim_extend / lines_align on runs with many corners, on an element of a linked model, and called the way a connected
 * assistant calls: an MCP client (the official SDK) -> Streamable HTTP -> tools/mcp/live-server.mjs -> the control relay (host.js) -> Studio's window channel (stood in) -> the page's
 * host.control -> agents.js. The real page, /lab/bimcraft. Every tool call below goes down that whole chain.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 590 node tools/bimcraft-test/browser-lines-agents-run.mjs [--shots dir]   (as root; a test admin session)
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { start, ROOT } from './mw-bim-harness.mjs';
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
const T = await start('mwbim603', 'mw603');
const { page, ok } = T;
page.setDefaultTimeout(90000);
const H = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/scripts/host.js')).href);
const { createLiveServer } = await import(pathToFileURL(path.join(ROOT, 'tools/mcp/live-server.mjs')).href);
const SDK = path.join(ROOT, 'tools/mcp/test/node_modules/@modelcontextprotocol/sdk/dist/esm');
const { Client } = await import(pathToFileURL(path.join(SDK, 'client/index.js')).href);
const { StreamableHTTPClientTransport } = await import(pathToFileURL(path.join(SDK, 'client/streamableHttp.js')).href);
const shot = async (n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
// ---- Studio's window channel, stood in (as tools/mcp/test/browser-live.mjs)
const WIN = 'bimcraft-lines1', hubHandlers = new Map();
await page.exposeBinding('__ccStudioPost', (_src, json) => {
  const { type, data, to } = JSON.parse(json);
  for (const fn of hubHandlers.get(type) || []) { try { fn(data, { from: WIN, app: 'bimcraft', to: to || null, type }); } catch (e) { T.problems.push('hub: ' + e.message); } }
});
await T.ctx.addInitScript(([win]) => {
  const handlers = new Map();
  window.__ccStudioDeliver = (type, data, env) => { for (const fn of handlers.get(type) || []) { try { fn(data, env); } catch { /* a handler */ } } };
  window.cadcraftStudio = Object.freeze({ id: win, app: 'bimcraft', hub() {}, post: (type, data, to) => { window.__ccStudioPost(JSON.stringify({ type, data, to })); return 'm'; }, on: (type, fn) => { if (!handlers.has(type)) handlers.set(type, new Set()); handlers.get(type).add(fn); return () => handlers.get(type).delete(fn); } });
  try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); } catch { /* none */ }
}, [WIN]);
const hubCh = {
  id: 'studio-hub',
  on(type, fn) { if (!hubHandlers.has(type)) hubHandlers.set(type, new Set()); hubHandlers.get(type).add(fn); return () => hubHandlers.get(type).delete(fn); },
  post(type, data, to) { page.evaluate(([type, data]) => window.__ccStudioDeliver && window.__ccStudioDeliver(type, data, { from: 'studio-hub', app: 'studio', type }), [type, data]).catch(() => {}); return 'm'; },
};
const relay = H.createControlRelay({ channel: hubCh, onDisconnect: (sid) => srv.dropSession(sid) });
const srv = createLiveServer({ port: 0, forward: (m, s) => relay.handle(m, s) });
await srv.start();
const client = new Client({ name: 'mw603-assistant', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL(srv.url), { requestInit: { headers: { Authorization: 'Bearer ' + srv.token } } }));
const call = (name, a = {}) => client.callTool({ name, arguments: a });
const txt = (r) => r.content?.[0]?.text || '';
const near = (a, b, e = 0.6) => Math.abs(a - b) <= e;
try {
  await T.newPlan();
  await page.waitForTimeout(800);
  await page.waitForTimeout(1500);
  const level = (await call('model_describe')).structuredContent.levels[0];
  const tools = (await client.listTools()).tools.map((t) => t.name);
  const mine = tools.filter((n) => /(^|_)lines_(describe|trim_extend|align)$/.test(n));
  ok(mine.length === 3, 'the assistant, over MCP, is offered the three line tools (' + mine.join(', ') + ' of ' + tools.length + ')', mine);
  const sc = async (n, a) => { const r = await call(n, a); await T.settled(); return r; };
  const list = async () => (await call('lines_describe')).structuredContent.elements;
  const get = async (g) => (await list()).find((e) => e.guid === g);
  const P = (e) => (e.points || [e.a, e.b]);
  console.log('== 1. a duct run with four legs (staircase), extended to a wall');
  await sc('walls_add', { level: level.guid, points: [[7000, 0], [7000, 9000]], type: 'int-2x4' });
  await sc('walls_add', { level: level.guid, points: [[0, 4000], [8000, 4000]], type: 'int-2x4' });
  const walls = (await list()).filter((e) => e.kind === 'wall');
  const wX = walls.find((w) => Math.abs(w.a[0] - 7000) < 1), wY = walls.find((w) => Math.abs(w.a[1] - 4000) < 1);
  const duct = (await sc('mep_run_add', { level: level.guid, kind: 'duct', system: 'supply', points: [[1000, 1000, 2600], [1000, 3000, 2600], [3000, 3000, 2600], [3000, 5000, 2600], [5000, 5000, 2600]] })).structuredContent.run;
  let d = await get(duct);
  ok(P(d).length === 5, 'the run lists five points', P(d));
  let r = await sc('lines_trim_extend', { guid: duct, to: wX.guid, end: 'b' });
  d = await get(duct);
  ok(!r.isError && P(d).length === 5 && near(P(d)[4][0], 7000) && near(P(d)[4][1], 5000) && near(P(d)[3][0], 3000) && near(P(d)[1][1], 3000), 'the last leg runs on to the wall; the four corners stay', P(d));
  console.log('== 2. the same run trimmed back to the wall y = 4000 (it crosses in its middle leg)');
  r = await sc('lines_trim_extend', { guid: duct, to: wY.guid, end: 'b' });
  d = await get(duct);
  ok(!r.isError && near(P(d)[P(d).length - 1][0], 3000) && near(P(d)[P(d).length - 1][1], 4000) && P(d).length === 4, 'cut at y = 4000, the corners before it stay (' + P(d).length + ' points)', P(d));
  ok(P(d).every((q) => near(q[2] ?? 2600, 2600, 1) || q.length < 3), 'the height stays 2600 along the run', P(d));
  await shot('run-trimmed');
  console.log('== 3. undo, then extend the first end instead');
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await T.settled();
  d = await get(duct);
  ok(P(d).length === 5 && near(P(d)[4][0], 7000), 'one Undo brings the five points back', P(d));
  const beam0 = (await sc('beams_add', { level: level.guid, segments: [{ a: [0, 9500], b: [2000, 9500] }], width: 300, depth: 500 })).structuredContent.beams[0];
  console.log('== 4. a railing with eight corners');
  const rail = (await sc('railing_add', { level: level.guid, points: [[1000, 6000], [2000, 6000], [2000, 6500], [3000, 6500], [3000, 6000], [4000, 6000], [4000, 6500], [5000, 6500], [5000, 6000]] })).structuredContent.railing;
  let rl = await get(rail);
  ok(P(rl).length === 9, 'the railing lists nine points', P(rl).length);
  r = await sc('lines_trim_extend', { guid: rail, to: wY.guid, end: 'b' });
  console.log('   ' + txt(r).slice(0, 120));
  rl = await get(rail);
  ok(!r.isError && P(rl).length === 9 && near(P(rl)[8][0], 5000) && near(P(rl)[8][1], 4000) && near(P(rl)[4][0], 3000), 'the railing is extended along its last leg down to the wall y = 4000, nine points', P(rl));
  r = await sc('lines_align', { guids: [rail], line: [[0, 6300], [10, 6300]], leg: 0 });
  rl = await get(rail);
  ok(!r.isError && P(rl).every((q, i) => near(q[1], [6000, 6000, 6500, 6500, 6000, 6000, 6500, 6500, 4000][i] + 300)), 'align: the whole railing moves so its first leg lies on y = 6300', P(rl));
  console.log('== 5. a pipe run with a riser and five corners');
  const pipe = (await sc('mep_run_add', { level: level.guid, kind: 'pipe', system: 'cw', points: [[500, 7500, 600], [2500, 7500, 600], [2500, 8500, 600], [2500, 8500, 2000], [4500, 8500, 2000], [4500, 7800, 2000], [5500, 7800, 2000]] })).structuredContent.run;
  let pp = await get(pipe);
  const n0 = P(pp).length;
  r = await sc('lines_trim_extend', { guid: pipe, to: wX.guid, end: 'b' });
  pp = await get(pipe);
  ok(!r.isError && P(pp).length === n0 && near(P(pp)[n0 - 1][0], 7000) && near(P(pp)[n0 - 1][2], 2000, 1) && near(P(pp)[2][2], 600, 1) && near(P(pp)[3][2], 2000, 1), 'the pipe extends to the wall; its riser (600 to 2000) keeps its heights', P(pp));
  r = await sc('lines_align', { guids: [pipe], line: [[0, 7000], [10, 7000]], leg: 0 });
  pp = await get(pipe);
  ok(!r.isError && near(P(pp)[0][1], 7000) && near(P(pp)[n0 - 1][1], 7800 - 500), 'align moves the whole pipe run (first leg onto y = 7000)', P(pp));
  console.log('== 5b. leg: align by the longest leg, a leg that does not exist');
  r = await call('lines_align', { guids: [pipe], line: [[0, 7200], [10, 7200]], leg: 9 });
  ok(r.isError && /legs/.test(txt(r)) && /does not exist/.test(txt(r)), 'leg 9 of a run with fewer legs is refused, the answer counts the legs', txt(r));
  r = await sc('lines_align', { guids: [pipe], line: [[0, 7200], [10, 7200]], leg: 'longest' });
  ok(!r.isError && r.structuredContent.changes?.[0]?.leg !== undefined, 'leg "longest" is taken, and the answer says which leg', r.structuredContent?.changes);
  console.log('== 5c. an element of a linked model');
  const linkFile = path.join(ROOT, 'fixtures/bimcraft/small-house.ifc'), linkName = path.basename(linkFile);
  await page.evaluate(([text, name]) => {
    window.__linkFile = new File([text], name, { lastModified: 1000 });
    window.showOpenFilePicker = async () => [{ kind: 'file', name, getFile: async () => window.__linkFile }];
  }, [fs.readFileSync(linkFile, 'utf8'), linkName]);
  await page.click('[data-link-add]');
  await page.waitForFunction(() => window.bimcraftLinks?.state.loaded.size === 1, null, { timeout: 90000 });
  await T.settled();
  const lw = (await call('link_walls_list', { level: level.guid })).structuredContent.walls;
  ok(lw.length >= 2, 'a linked model is loaded and gives ' + lw.length + ' walls at the level');
  const lwall = lw[0];
  r = await call('lines_trim_extend', { guid: lwall.guid, to: wX.guid, end: 'b' });
  ok(r.isError && /linked model/.test(txt(r)) && /read-only/.test(txt(r)), 'trimming a linked wall is refused: it names the linked model and says read-only', txt(r));
  r = await call('lines_align', { guids: [lwall.guid, rail], line: [[0, 6400], [10, 6400]] });
  ok(r.isError && /linked model/.test(txt(r)), 'aligning a linked wall with an element of the model is refused as a whole', txt(r));
  rl = await get(rail);
  ok(near(P(rl)[0][1], 6300), 'and nothing of the model moved (the railing is where it was)', P(rl)[0]);
  r = await sc('lines_trim_extend', { guid: beam0, to: lwall.guid, end: 'b' });
  console.log('   a beam run to a linked wall: ' + (r.isError ? 'refused: ' + txt(r).slice(0, 160) : 'changed ' + r.structuredContent.changed));
  ok(!!r, 'a linked wall may be what an element meets (answered, no crash)');
  await shot('linked');
  console.log('== 6. a pinned run with corners is refused');
  await page.evaluate(async (g) => { const PIN = await import('/assets/apps/bimcraft/dev/pin.js'); window.bimcraftRes.api.ed().modelChange(PIN.setPinned([g], true), { label: 'Pin' }); }, duct); await T.settled();
  r = await call('lines_trim_extend', { guid: duct, to: wY.guid, end: 'b' });
  ok(r.isError && /pinned/i.test(txt(r)), 'refused, and the answer names the pin', txt(r));
  await T.finish();
} catch (e) { console.log('  FAIL threw: ' + e.stack); ok(false, 'run finished', e.message); await T.finish(); }
