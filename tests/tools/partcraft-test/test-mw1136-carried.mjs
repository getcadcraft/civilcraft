#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-mw1136-carried.mjs — MW.1136 lane 3: an angle dimension takes an edge by its line carried on past its end. No kernel, no browser. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const A = await import(DEV + 'drawing-anchors.js');
const line = (name, a, b) => ({ pts: [a, b], w: 0, type: 'line', anchor: { k: 'l', faces: [name], p: [0, 0, 0], a: [...a, 0], b: [...b, 0] } });
const cand = { points: [], axes: [], curves: [line('base', [0, 0], [50, 0]), line('slant', [60, 10], [80, 30]), line('far', [0, 100], [10, 100])] };
const tol = 0.8, lim = 20;
let h = A.pickCarried(cand, [55, 0.2], tol, lim);
ok(h && h.anchor.faces[0] === 'base' && h.carried && h.type === 'line', 'beyond the far end of the base line');
h = A.pickCarried(cand, [-10, 0], tol, lim);
ok(h && h.anchor.faces[0] === 'base', 'beyond the near end');
ok(A.pickCarried(cand, [30, 0], tol, lim) === null, 'on the edge itself: a direct click takes it, not this');
ok(A.pickCarried(cand, [55, 3], tol, lim) === null, 'off the line: nothing');
ok(A.pickCarried(cand, [90, 0], tol, lim) === null, 'past the limit: nothing');
h = A.pickCarried(cand, [90, 40], tol, lim);
ok(h && h.anchor.faces[0] === 'slant', 'slanted line carried on past its far end');
h = A.pickCarried(cand, [55, 0], tol, 60);
ok(h && h.anchor.faces[0] === 'base', 'a click in line with two candidate edges: the nearer line wins');
const two = { points: [], axes: [], curves: [line('p', [0, 0], [10, 0]), line('q', [0, 0.3], [12, 0.3])] };
h = A.pickCarried(two, [20, 0.1], tol, 30);
ok(h && h.anchor.faces[0] === 'p' || h && h.anchor.faces[0] === 'q', 'two lines within pick distance: one is taken');
const same = { points: [], axes: [], curves: [line('near', [0, 0], [10, 0]), line('far', [-30, 0], [-20, 0])] };
h = A.pickCarried(same, [5.0, 0.0].map((v, i) => (i ? v : 20)), tol, 40);
ok(h && h.anchor.faces[0] === 'near', 'equal lines: the nearer end wins');
console.log(fail ? `FAIL ${fail}/${pass + fail}` : `ok ${pass} checks`);
process.exit(fail ? 1 : 0);
