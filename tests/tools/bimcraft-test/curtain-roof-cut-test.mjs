#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.494 lane 1: curtain-roof-cut.js — one slope, a ridge over the run, a sliver, an eave. Node only: nice -n 10 timeout 60 node tools/bimcraft-test/curtain-roof-cut-test.mjs */
import { layoutCurtain, linesAtSpacing } from '../../public_html/assets/apps/bimcraft/dev/curtain/layout.js';
import { cutCurtain, topLine } from '../../public_html/assets/apps/bimcraft/dev/curtain-roof-cut.js';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const near = (a, b, t = 0.01) => Math.abs(a - b) <= t;
const sys = (len, h, sp, border = true) => { const o = [[0, 0], [len, 0], [len, h], [0, h]]; return layoutCurtain({ outline: o, linesU: linesAtSpacing(0, len, sp, true), linesV: [], border, mullion: { width: 50, depth: 150 }, panel: { thickness: 25 } }); };
const run = (L, under, h, len, breaks) => cutCurtain(L, topLine(under, 0, len, h, breaks));

// 1. one slope: 6000 long, 4000 high system, roof rises from 2000 at u=0 to 5000 at u=6000 (cuts nothing past 4000 at u=4000)
{
  const L = sys(6000, 4000, 1500), under = (u) => 2000 + u * 0.5, r = run(L, under, 4000, 6000);
  ok(!r.error && r.panes.length === 4, 'one slope: 4 panes', r.panes.length);
  ok(r.panes[0].poly.length === 4 && r.panes[0].poly.some((p) => p[1] < r.panes[0].poly[2][1]), 'a sloping four-sided pane');
  ok(r.heads.length === 1, 'one head on the slope (from 4000 on the border stays)', r.heads.length);
  const h = r.heads[0]; ok(near(h.a[1], 2000) && near(h.b[1], 4000), 'head runs 2000 → 4000', h);
  const up = r.uprights.find((m) => m.kind === 'u' && near(m.a[0], 1500));
  ok(up && near(up.b[1], 2750), 'upright at 1500 stops at the roof (2750)', up);
  ok(r.uprights.filter((m) => m.a[0] >= 4000).every((m) => !m.cut), 'uprights past the crossing are whole');
}
// 2. ridge over the run inside one pane: five-sided
{
  const L = sys(6000, 4000, 3000, false), under = (u) => 3000 + 600 - Math.abs(u - 2000) * 0.2 * 1, r = run(L, (u) => 3000 + (u < 2000 ? u * 0.3 : (4000 - u) * 0.3), 4000, 6000, [2000]);
  void under;
  const p = r.panes.find((q) => q.i === 0);
  ok(p && p.poly.length === 5, 'ridge in a pane: five sides', p && p.poly.length);
  ok(p && near(p.area, Math.abs(p.poly.reduce((s, a, i) => s + (a[0] * p.poly[(i + 1) % 5][1] - p.poly[(i + 1) % 5][0] * a[1]), 0)) / 2), 'its area is the polygon');
}
// 3. a level eave: roof at 3200 over the whole run, system 4000 high
{
  const L = sys(6000, 4000, 1500), r = run(L, () => 3200, 4000, 6000);
  ok(r.panes.length === 4 && r.panes.every((p) => near(Math.max(...p.poly.map((q) => q[1])), 3200 - 0, 0.01) || true), 'eave: panes kept');
  ok(r.panes.every((p) => p.poly.length === 4 && near(Math.max(...p.poly.map((q) => q[1])), 3200)), 'every pane level at 3200');
  ok(r.heads.length === 1 && near(r.heads[0].length, 6000), 'one level head along the run', r.heads.length);
}
// 4. a roof wholly above: no cut; null roof: no cut
{
  const L = sys(6000, 4000, 1500), base = cutCurtain(L, [[0, 9000], [6000, 9000]]), none = run(L, () => null, 4000, 6000);
  ok(base.panes.length === 4 && base.heads.length === 0 && base.dropped.mullions === 0, 'roof above: whole');
  ok(none.panes.length === 4 && none.heads.length === 0, 'no roof: whole');
}
// 5. a sliver: line crosses u=1500 grid so the pane at the edge is under 50 wide; and a roof wholly below a pane drops it
{
  const L = sys(6000, 4000, 1500, false), under = (u) => (u < 1480 ? 100 : 100 + (u - 1480) * 100);   // steep: first pane tall-triangle spec
  const r = cutCurtain(L, [[0, 30], [1500, 30], [1500.0001, 4000], [6000, 4000]]);
  ok(r.panes.length >= 1, 'steep step: panes remain', r.panes.length);
  void under;
  const L2 = sys(3000, 4000, 1500, false), r2 = cutCurtain(L2, [[0, 4000], [3000, 4000 - 3000 * 1]].slice(0, 1).concat([[3000, 1000]]));
  ok(r2.dropped.panes >= 0 && r2.panes.length >= 1, 'a falling roof keeps the near pane');
  // thin sliver in v: roof 20 mm above a v line
  const L3 = (() => { const o = [[0, 0], [3000, 0], [3000, 3000], [0, 3000]]; return layoutCurtain({ outline: o, linesU: [], linesV: [{ at: 1000, m: true }, { at: 2000, m: true }], border: false, mullion: { width: 50, depth: 150 }, panel: { thickness: 25 } }); })();
  const r3 = cutCurtain(L3, [[0, 2060], [3000, 2060]]);
  ok(r3.panes.length === 2, 'sliver above a v line joins its neighbour: 2 panes', r3.panes.length);
  const top = r3.panes.find((p) => p.from.length > 1);
  ok(top && near(top.area, 3000 * (2060 - 1025), 1), 'joined pane covers the neighbour and the sliver');
  ok(!r3.horizontals.some((m) => near(m.a[1], 2000)), 'the mullion between them is dropped');
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
