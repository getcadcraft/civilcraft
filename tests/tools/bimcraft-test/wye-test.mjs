#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** wye-test.mjs: 0.13 MEP.2 (bim-13): the wye as a fitting kind in the run model (mep-model.js mepLayout). node tools/bimcraft-test/wye-test.mjs */
import { mepLayout, sectionOf } from '../../public_html/assets/apps/bimcraft/dev/mep-model.js';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const mk = (guid, verts, extra = {}) => { const r = { guid, kind: 'pipe', system: 'san', mat: 'pvc', cls: '40', size: '4', slope: 0, verts, valves: [], ...extra }; return { ...r, sec: sectionOf(r) }; };
const host = mk('H00000000000000000000A', [[0, 0, 0], [4000, 0, 0]]);
const tees = (branch) => { const L = mepLayout([host, branch]); const p = (L.runs.get(host.guid)?.parts || []).filter((x) => x.kind === 'tee'); return { L, p }; };
console.log('== a branch leaning with the flow, marked as a wye');
let b = mk('B00000000000000000000B', [[1000, 1500, 0], [2000, 0, 0]].map((q) => q), { junction: 'wye' });   // arrives from the upper left going down and downstream: 56 degrees to the drain
let { L, p } = tees(b);
ok(!L.error && p.length === 1, 'the layout has one junction part', L.error);
ok(p[0]?.form === 'wye' && p[0].angle > 0.9 && p[0].angle < 1.1, 'it is a wye, angle ' + (p[0] ? Math.round(p[0].angle * 180 / Math.PI) : '?') + ' degrees', p[0]?.angle);
const sq = mk('C00000000000000000000C', [[2000, 1500, 0], [2000, 0, 0]], { junction: 'wye' });
({ L, p } = tees(sq));
ok(p.length === 1 && !p[0].form, 'a square branch marked as a wye stays a tee (it does not lean with the flow)');
const un = mk('D00000000000000000000D', [[1000, 1500, 0], [2000, 0, 0]]);
({ L, p } = tees(un));
ok(p.length === 1 && !p[0].form, 'a branch not marked as a wye stays a tee');
const bk = mk('E00000000000000000000E', [[3000, 1500, 0], [2000, 0, 0]], { junction: 'wye' });
({ L, p } = tees(bk));
ok(p.length === 1 && !p[0].form, 'a branch leaning against the flow stays a tee');
b = mk('B00000000000000000000B', [[1000, 1500, 0], [2000, 0, 0]], { junction: 'wye' });
const w = tees(b).p[0], t0 = tees(un).p[0];
ok(w.m > t0.m && w.mb > t0.mb, 'the wye body is longer along the drain and along the arm than a tee\'s (' + Math.round(w.m) + ' against ' + Math.round(t0.m) + ' mm)');
console.log('== MW.1002 two wyes at one point from opposite sides');
const two = mepLayout([host, mk('F00000000000000000000F', [[1000, 1500, 0], [2000, 0, 0]], { junction: 'wye' }), mk('G00000000000000000000G', [[1000, -1500, 0], [2000, 0, 0]], { junction: 'wye' })]);
const dw = (two.runs.get(host.guid)?.parts || []).filter((x) => x.kind === 'tee');
ok(!two.error && dw.length === 1 && dw[0].double && dw[0].form === 'wye' && dw[0].ports.length === 4 && Math.abs(dw[0].angle - dw[0].angle2) < 1e-9, 'one double wye with four ports', two.error);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
