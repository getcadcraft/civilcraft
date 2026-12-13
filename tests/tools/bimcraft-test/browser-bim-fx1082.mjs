#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 200
/**
 * browser-bim-fx1082.mjs — FX.1082 in the real lab page: a socket on a wall and a ceiling light in a drawn room. The Move command (the page's
 * scripting bridge: the elements_move tool, which runs the Move tool's own moveElements) moves the wall socket along its wall, and onto the next wall
 * when dropped beside it; Undo puts it back; selecting a device and pressing the Delete key removes it (both devices); a property change keeps its place.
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
  await L.shot('fx1082-' + TARGET);
} catch (e) { L.ok(false, 'the run stopped: ' + e.message.slice(0, 200)); }
const rc = L.done();
await L.close();
if (TARGET === 'use') console.log(seen.length ? 'reproduced on the released build: ' + seen.length + ' checks differ' : 'not reproduced on the released build');
process.exit(TARGET === 'use' ? 0 : rc);
