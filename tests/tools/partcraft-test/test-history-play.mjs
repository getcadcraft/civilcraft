#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node test, no browser
/** test-history-play.mjs — 0.16 ORS4.35: Play the history (history-play.js), on a fake clock. */
import { createPlayer, builtNow } from '../../public_html/assets/apps/partcraft/dev/history-play.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const mk = (n, rollback = null) => ({ features: Array.from({ length: n }, (_, i) => ({ id: 'f' + (i + 1) })), rollback });
function rig(part, delay = 100) {
  let now = 0, q = [], id = 0; const log = [], states = [];
  const p = createPlayer({ part: () => part, delay, setBar: (n) => { part.rollback = n >= part.features.length ? null : n; log.push(part.rollback); },
    setTimer: (f, ms) => { q.push({ id: ++id, f, at: now + ms }); return id; }, clearTimer: (h) => { q = q.filter((x) => x.id !== h); }, onState: (s) => states.push(s) });
  const advance = (ms) => { const end = now + ms; for (;;) { q.sort((a, b) => a.at - b.at); const x = q[0]; if (!x || x.at > end) break; q.shift(); now = x.at; x.f(); } now = end; };
  return { p, log, states, advance, pending: () => q.length };
}
ok(builtNow(mk(5)) === 5 && builtNow(mk(5, 2)) === 2 && builtNow(mk(5, 9)) === 5 && builtNow(mk(0)) === 0, 'builtNow');
{ const part = mk(4), r = rig(part);
  ok(r.p.start() && r.p.playing(), 'starts'); ok(part.rollback === 0, 'from nothing built');
  r.advance(100); ok(part.rollback === 1, 'one step'); r.advance(100); ok(part.rollback === 2, 'two');
  r.advance(1000); ok(part.rollback === null && !r.p.playing(), 'ends with everything built'); ok(r.states.at(-1).done, 'done said'); ok(r.pending() === 0, 'no timer left');
  ok(r.log.join('|') === '0|1|2|3|', 'steps 0,1,2,3,all: ' + r.log.join('|')); }
{ const part = mk(5), r = rig(part); r.p.start(); r.advance(250); const at = part.rollback; ok(r.p.stop() && !r.p.playing(), 'stop'); r.advance(1000); ok(part.rollback === at, 'stays at the step: ' + at); ok(r.states.at(-1).stopped, 'stopped said'); ok(r.pending() === 0, 'timer cleared');
  r.p.start(); r.advance(100); ok(part.rollback === at + 1, 'carries on from the bar'); }
{ const part = mk(0), r = rig(part); ok(r.p.start() === false, 'empty does not play'); ok(r.states.at(-1).empty, 'empty said'); }
{ const part = mk(3), r = rig(part); r.p.toggle(); ok(r.p.playing(), 'toggle plays'); r.p.toggle(); ok(!r.p.playing(), 'toggle stops'); }
{ const part = mk(1), r = rig(part); r.p.start(); r.advance(500); ok(part.rollback === null && !r.p.playing(), 'one step part'); }
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
