/* SPDX-License-Identifier: Apache-2.0 */
/** selbar-test.mjs: the edit bar beside the selection (0.16 MW.1077), DOM-free:   node bin/test-bimcraft.mjs --selbar */
import path from 'node:path';

export async function selbarMode({ APP }) {
  let bad = 0, n = 0;
  const ok = (cond, label, detail = '') => { n++; if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + JSON.stringify(detail) + ')' : '')); };
  const S = await import(path.join(APP, 'selbar.js'));
  const wall = [{ name: 'modify', ids: ['modify.move', 'modify.copy', 'modify.rotate', 'modify.scale', 'modify.mirror', 'wall.split'] }, { name: 'edit', ids: ['edit.delete', 'edit.duplicate'] }, { name: 'pin', ids: ['modify.pin'] }];
  console.log('== selbarIds');
  let r = S.selbarIds({ groups: wall, max: 7 });
  ok(JSON.stringify(r.ids) === JSON.stringify(['modify.move', 'modify.copy', 'modify.rotate', 'modify.mirror', 'wall.split', 'edit.delete']) && r.more === true, 'a wall: Move, Copy, Rotate, Mirror, Split, Delete and more', r);
  r = S.selbarIds({ groups: [{ name: 'context', ids: ['c.a', 'c.b', 'c.c'] }, ...wall], max: 7 });
  r = S.selbarIds({ groups: [{ name: 'display', ids: ['display.halftone'] }, { name: 'x', ids: ['modify.replace', 'opening.towindow'] }, ...wall], max: 7 });
  ok(r.ids[0] === 'opening.towindow' && !r.ids.includes('display.halftone') && !r.ids.includes('modify.replace'), 'display ids and Replace stay in More…', r);
  r = S.selbarIds({ groups: [{ name: 'context', ids: ['c.a', 'c.b', 'c.c'] }, ...wall], max: 7 });
  ok(r.ids.slice(0, 2).join() === 'c.a,c.b' && !r.ids.includes('c.c') && r.ids.length === 7, 'two context ids first, at most 7', r);
  r = S.selbarIds({ groups: wall, max: 3 });
  ok(r.ids.length === 3 && r.more, 'max is kept');
  r = S.selbarIds({ groups: [{ name: 'modify', ids: ['modify.move', 'edit.delete'] }], max: 7 });
  ok(r.ids.length === 2 && r.more === false, 'nothing left out: more false', r);
  r = S.selbarIds({ groups: [], max: 7 });
  ok(r.ids.length === 0 && r.more === false, 'no groups: nothing');
  r = S.selbarIds({ groups: [{ name: 'modify', ids: ['modify.move'] }] });
  ok(r.ids.length === 1, 'an id the groups lack never shows');
  console.log('== selbarPlace');
  const view = { x0: 0, y0: 0, x1: 800, y1: 600 }, bar = { w: 200, h: 36 };
  let p = S.selbarPlace({ box: { x0: 300, y0: 200, x1: 500, y1: 300 }, view, bar, gap: 8 });
  ok(p && p.side === 'above' && p.x === 300 && p.y === 156, 'above, centered, 8 px away', p);
  p = S.selbarPlace({ box: { x0: 300, y0: 10, x1: 500, y1: 60 }, view, bar, gap: 8 });
  ok(p && p.side === 'below' && p.y === 68, 'no room above: below', p);
  p = S.selbarPlace({ box: { x0: 0, y0: 200, x1: 40, y1: 300 }, view, bar, gap: 8 });
  ok(p && p.x === 0, 'pushed in at the left', p);
  p = S.selbarPlace({ box: { x0: 770, y0: 200, x1: 790, y1: 300 }, view, bar, gap: 8 });
  ok(p && p.x === 600, 'pushed in at the right', p);
  ok(S.selbarPlace({ box: { x0: 900, y0: 200, x1: 950, y1: 300 }, view, bar }) === null, 'wholly outside: null');
  ok(S.selbarPlace({ box: { x0: 300, y0: -400, x1: 500, y1: -300 }, view, bar }) === null, 'above the view: null');
  console.log('== the switch');
  const et = new EventTarget();   // Node has no window: a stand-in for the events
  globalThis.addEventListener = et.addEventListener.bind(et); globalThis.removeEventListener = et.removeEventListener.bind(et); globalThis.dispatchEvent = et.dispatchEvent.bind(et);
  ok(S.selbarOn() === true, 'on unless set off');
  let seen = null; const stop = S.onSelbarChange((v) => { seen = v; });
  S.setSelbar(false); ok(S.selbarOn() === false && seen === false, 'off, and the listener hears it');
  S.setSelbar(true); ok(S.selbarOn() === true && seen === true, 'on again');
  stop();
  console.log(`\n${n - bad} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
