#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 200
/**
 * browser-bim-fx1082.mjs — FX.1082 in the real lab page: a socket on a wall and a ceiling light in a drawn room. The Move command (the page's
 * scripting bridge: the elements_move tool, which runs the Move tool's own moveElements) moves the wall socket along its wall, and onto the next wall
 * when dropped beside it; Undo puts it back; selecting a device and pressing the Delete key removes it (both devices); a property change keeps its place.
 * 2026-12-13 (note s-2817): the same with REAL pointer events on the plan canvas, as a person does it: click a device to select it, the Move tool, two
 * clicks (base point, destination); Move first with nothing picked (the first click picks); right-click menu Move and Delete; the Delete key after a
 * click. Done for a wall socket, a ceiling light, a pipe run, a duct run and an air handler (equipment). The bridge steps above never exercised the
 * Move tool's own pick (modify-ui.js selected(), which needs the element's own id in movables()).
 *   node tools/bimcraft-test/browser-bim-fx1082.mjs [--target lab|use] [--shots dir]        run as root
 * --target use runs it on the released build: what fails there is the reproduction (reported, not counted).
 */
import { openLab } from './bk-page.mjs';
const TARGET = process.argv.includes('--target') ? process.argv[process.argv.indexOf('--target') + 1] : 'lab';
const B = TARGET === 'use' ? '0.14' : 'dev';
const M = (f) => `/assets/apps/bimcraft/${B}/${f}`;
const L = await openLab({ tag: 'bimfx1082', units: 'mm', viewport: { width: 1600, height: 1100 }, url: TARGET === 'use' ? '/use/bimcraft?space=paper' : '/lab/bimcraft?space=paper' });
const { page } = L;
const seen = [];
const check = (c, m, d = '') => { if (TARGET === 'use') { if (!c) { seen.push(m); console.log('  SEEN ' + m + (d ? ' (' + d + ')' : '')); } else console.log('  ok   ' + m); } else L.ok(c, m, d); };
const rpc = (method, params) => page.evaluate(([m, p]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: m, params: p }, 'fx1082'), [method, params]);
const devices = () => page.evaluate(async ([u, mw]) => { const EL = await import(u), r = window.bimcraftRes, ed = r.api.ed(), w = new (await import(mw)).ModelWriter(ed.W, ed.api, ed.mid); return EL.readDevices(w).map((d) => ({ kind: d.kind, guid: d.guid, id: d.id, at: d.at.map(Math.round), wall: d.wall, kb: r.api.kb() })); }, [M('res-elec.js'), M('model-write.js')]);
try {
  await page.evaluate(() => { localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await L.newBuilding({ name: 'Dev', levels: 1, height: '3000 mm' });
  await page.evaluate(async ([a, b]) => {
    const OPS = await import(a), EL = await import(b), api = window.bimcraftRes.api, lv = window.bimcraftPlan.state.data.levels[0];
    api.commit(OPS.drawWalls({ storey: lv.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'int-100', height: 3000 }));
    const south = window.bimcraftPlan.state.data.walls.find((w) => w.a[1] === 0 && w.b[1] === 0);
    api.commit(EL.placeDevice({ kind: 'socket.double', level: lv.guid, wall: south.guid, at: [2000, 0], side: 1, offset: 2000 }));
    api.commit(EL.placeDevice({ kind: 'luminaire', level: lv.guid, at: [3000, 2000] }));
  }, [M('model-ops.js'), M('res-elec.js')]);
  await L.settled(); await page.waitForTimeout(600);
  let d = await devices();
  const sock = () => d.find((x) => x.kind === 'socket.double'), lamp = () => d.find((x) => x.kind === 'luminaire');
  const x0 = sock().at[0], w0 = sock().wall;
  console.log('   placed: socket', JSON.stringify(sock().at), 'light', JSON.stringify(lamp().at));
  let r = await rpc('tools/call', { name: 'elements_move', arguments: { guids: [sock().guid], by: [1500, 0, 0] } });
  await L.settled(); d = await devices();
  check(!r.result?.isError && !r.error && d.find((x) => x.kind === 'socket.double').at[0] === x0 + 1500, 'Move: the wall socket moves 1500 along its wall', JSON.stringify(r.result?.content?.[0]?.text || r.error || '').slice(0, 160) + ' ' + JSON.stringify(sock().at));
  r = await rpc('tools/call', { name: 'elements_move', arguments: { guids: [sock().guid], by: [2400, 1900, 0] } });
  await L.settled(); d = await devices();
  check(!r.result?.isError && sock().wall !== w0 && Math.abs(sock().at[0] - 5950) < 80, 'Move: dropped beside the east wall it goes onto that wall', JSON.stringify(sock()));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600); await L.settled(); d = await devices();
  check(sock() && sock().wall === w0 && sock().at[0] === x0 + 1500, 'Undo puts it back where it was', JSON.stringify(sock()));
  // Delete key on a selected device
  for (const kind of ['socket.double', 'luminaire']) {
    d = await devices();
    const dv = d.find((x) => x.kind === kind);
    if (!dv) { check(false, 'the ' + kind + ' is there to select'); continue; }
    await page.evaluate((k) => window.bimcraftVis.pick([k]), dv.kb + dv.id);
    await page.waitForTimeout(500);
    await page.keyboard.press('Delete');
    await page.waitForTimeout(800); await L.settled();
    d = await devices();
    check(!d.some((x) => x.kind === kind), 'the Delete key removes the selected ' + kind);
  }

  // ---------------------------------------------------------------------------------------------------- real pointer (s-2817)
  console.log('== real clicks on the plan canvas');
  await page.evaluate(async ([a, b, c, e]) => {
    const OPS = await import(a), EL = await import(b), MM = await import(c), EQ = await import(e), api = window.bimcraftRes.api, lv = window.bimcraftPlan.state.data.levels[0];
    const south = window.bimcraftPlan.state.data.walls.find((w) => w.a[1] === 0 && w.b[1] === 0);
    api.commit(EL.placeDevice({ kind: 'socket.double', level: lv.guid, wall: south.guid, at: [2000, 0], side: 1, offset: 2000 }));
    api.commit(EL.placeDevice({ kind: 'luminaire', level: lv.guid, at: [3000, 2000] }));
    api.commit(MM.placeRun({ ...MM.runDefaults('pipe', 'cw', '3/4'), storey: lv.guid, kind: 'pipe', points: [[1000, 3000], [2500, 3000]], ends: [null, null] }));
    api.commit(MM.placeRun({ ...MM.runDefaults('duct', 'supply'), storey: lv.guid, kind: 'duct', points: [[1000, 1500], [2500, 1500]], ends: [null, null] }));
    api.commit(EQ.placeEquipment({ storey: lv.guid, kind: 'ahu', x: 4500, y: 2500, z: 0, rot: 0 }));
  }, [M('model-ops.js'), M('res-elec.js'), M('mep-model.js'), M('mep/equipment.js')]);
  await L.settled(); await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(500);
  await L.frame(-500, -500, 6500, 4500); await page.waitForTimeout(500);
  // where everything is, read from the model: [x, y] of each
  const where = () => page.evaluate(async ([a, b, c, e]) => {
    const EL = await import(a), MM = await import(b), EQ = await import(c), ed = window.bimcraftRes.api.ed(), w = new (await import(e)).ModelWriter(ed.W, ed.api, ed.mid), o = {};
    for (const d of EL.readDevices(w)) o[d.kind === 'socket.double' ? 'socket' : 'light'] = [Math.round(d.at[0]), Math.round(d.at[1])];
    for (const r of MM.readRuns(w)) o[r.kind] = [Math.round((r.points[0][0] + r.points.at(-1)[0]) / 2), Math.round(r.points[0][1])];
    for (const q of EQ.readEquipment(w)) o.ahu = [Math.round(q.x), Math.round(q.y)];
    return o;
  }, [M('res-elec.js'), M('mep-model.js'), M('mep/equipment.js'), M('model-write.js')]);
  const picked = () => page.evaluate(() => [...(window.bimcraftRes.api.host.viewer()?.selection || [])]);
  const click = async (p) => { await L.mouseClick(p[0], p[1]); await page.waitForTimeout(350); };
  const toTool = async (n) => { await L.tool(n); await page.waitForTimeout(250); };
  const clear = async () => { await toTool('select'); await page.keyboard.press('Escape'); await page.waitForTimeout(250); };
  let P = await where();
  console.log('   at', JSON.stringify(P));
  check(Object.keys(P).length === 5, 'a socket, a light, a pipe run, a duct run and an air handler are in the plan', JSON.stringify(P));
  // 1) click selects, then Move, two clicks
  for (const [name, dx, dy] of [['socket', 1500, 0], ['light', 0, -500], ['pipe', 0, 500], ['duct', 0, 500], ['ahu', 0, 500]]) {
    await clear();
    const a = P[name], at = name === 'socket' ? [a[0], a[1] + 10] : a;
    await click(at);
    check((await picked()).length === 1, 'a click on the ' + name + ' in the plan selects it', JSON.stringify(await picked()));
    await toTool('move');
    await click(at); await click([at[0] + dx, at[1] + dy]); await L.settled(); await page.waitForTimeout(500);
    const n = await where();
    check(Math.abs(n[name][0] - (a[0] + dx)) <= 2 && Math.abs(n[name][1] - (a[1] + dy)) <= 2 || (name === 'socket' && Math.abs(n[name][0] - (a[0] + dx)) <= 2), 'Move, two clicks: the ' + name + ' moves by ' + dx + ', ' + dy, JSON.stringify([a, n[name]]));
    P = n;
  }
  // 2) Move first, with nothing picked: the first click picks the light, then base and destination
  await clear(); await toTool('move');
  {
    const a = P.light; await click(a); await click(a); await click([a[0] + 600, a[1]]); await L.settled(); await page.waitForTimeout(500);
    const n = await where();
    check(Math.abs(n.light[0] - (a[0] + 600)) <= 2, 'Move first, nothing picked: a click picks the light, two more clicks move it', JSON.stringify([a, n.light]));
    P = n;
  }
  // 3) Undo
  await clear(); await page.keyboard.press('Control+z'); await page.waitForTimeout(600); await L.settled();
  { const n = await where(); check(Math.abs(n.light[0] - (P.light[0] - 600)) <= 2, 'Undo puts the light back', JSON.stringify([P.light, n.light])); P = n; }
  // 4) right-click menu: Move (two clicks after it) on the socket, then Delete on socket and light
  const ctx = async (pt, label) => {
    await clear();
    const [x, y] = await L.at(pt[0], pt[1]);
    await page.mouse.move(x, y); await page.mouse.click(x, y, { button: 'right' }); await page.waitForTimeout(500);
    const hit = await page.evaluate((lab) => { const bs = [...document.querySelectorAll('button, [role=menuitem]')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && b.textContent.trim().split(/\s{2,}|\n/)[0].trim() === lab; }); const b = bs.at(-1); if (!b) return false; b.click(); return true; }, label);
    await page.waitForTimeout(400);
    return hit;
  };
  { const a = P.socket, at = [a[0], a[1] + 10];
    check(await ctx(at, 'Move'), 'right-click on the socket offers Move');
    await click(at); await click([at[0] - 700, at[1]]); await L.settled(); await page.waitForTimeout(500);
    const n = await where(); check(Math.abs(n.socket[0] - (a[0] - 700)) <= 2, 'right-click Move, two clicks: the socket moves', JSON.stringify([a, n.socket])); P = n; }
  for (const name of ['socket', 'light']) {
    const at = name === 'socket' ? [P.socket[0], P.socket[1] + 10] : P.light;
    check(await ctx(at, 'Delete'), 'right-click on the ' + name + ' offers Delete');
    await L.settled(); await page.waitForTimeout(600);
    const n = await where(); check(!(name in n), 'right-click Delete removes the ' + name, JSON.stringify(n));
  }
  // 5) the Delete key after a real click: pipe, duct, air handler
  for (const name of ['pipe', 'duct', 'ahu']) {
    await clear(); P = await where();
    await click(P[name]);
    await page.keyboard.press('Delete'); await page.waitForTimeout(800); await L.settled();
    const n = await where(); check(!(name in n), 'click, then the Delete key removes the ' + name, JSON.stringify(n));
  }
  await L.shot('fx1082-' + TARGET);
} catch (e) { L.ok(false, 'the run stopped: ' + e.message.slice(0, 200)); }
const rc = L.done();
await L.close();
if (TARGET === 'use') console.log(seen.length ? 'reproduced on the released build: ' + seen.length + ' checks differ' : 'not reproduced on the released build');
process.exit(TARGET === 'use' ? 0 : rc);
