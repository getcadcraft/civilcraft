#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-corner-chamfer.mjs — the Corner chamfer (MW.769; corner-cut.js, kernel.js cornerTools). Mesh kernel only.
 *   one corner of a 20 mm cube (volume against the tetrahedron), three distances, several corners, the cut following a taller
 *   extrude, the refusals (not three edges, curved, inside corner, too long, gone, none picked), the file (version, round trip,
 *   bad values), a parameter, the script round trip, the history value.
 *   node tools/partcraft-test/test-corner-chamfer.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const PP = await import(DEV + 'params-part.js'), PR = await import(DEV + 'params.js'), C = await import(DEV + 'corner-cut.js');
const SC = await import(DEV + 'script.js'), TV = await import(DEV + 'tree-value.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

/** A closed polygon on the top plane, extruded `depth`. */
const prism = (pts, depth = 20) => {
  const part = P.newPart('Corner'), sk = S.newSketch();
  const ids = pts.map(([x, y]) => S.addPoint(sk, x, y));
  ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % ids.length]));
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth });
  return part;
};
const cube = () => prism([[0, 0], [20, 0], [20, 20], [0, 20]]);
/** The corner at a place (part coordinates: x, height, −sketch y). */
const cornerAt = (r, p) => { const v = C.cornerNear(C.cornerPoints(r.edges), p, 1e-4); if (!v) throw new Error('no corner at ' + p); return C.cornerRef(v); };
const bodyOf = (r) => ({ faces: r.faces, edges: r.edges, mesh: r.mesh, triFace: r.mesh.triFace });
const add = (part, corners, more = {}) => P.addFeature(part, 'chamfer', { mode: 'corner', edges: [], corners, d: 5, ...more });
const res = (r, id) => r.results.get(id);

// one corner
const a = cube();
let r = K.regenerate(a, M);
ok(near(r.stats.volume, 8000), 'the cube is 8000 mm³');
const top = cornerAt(r, [0, 20, 0]);
const f1 = add(a, [top]);
r = K.regenerate(a, M);
ok(res(r, f1.id).status === 'ok' && near(r.stats.volume, 8000 - 125 / 6), `one corner, 5 mm: ${r.stats.volume.toFixed(4)} (${res(r, f1.id).message || ''})`);
const face = r.faces.filter((x) => x.name?.startsWith(f1.id + '.bevel:'));
ok(face.length === 1 && face[0].type === 'plane' && near(face[0].area, Math.sqrt(3) / 4 * 50, 1e-4), `a named triangle face, area ${face[0]?.area}`);
ok(r.faces.length === 7 && res(r, f1.id).corners?.[0].edges.length === 3, '7 faces; the corner keeps its three edges');

// three distances
const b = cube();
const f3 = add(b, [top], { d: 3, three: true, d2: 5, d3: 7 });
r = K.regenerate(b, M);
ok(res(r, f3.id).status === 'ok' && near(r.stats.volume, 8000 - 17.5), `3, 5, 7: ${r.stats.volume.toFixed(4)}`);
ok(TV.treeValue(f3) === '3 × 5 × 7 mm', 'history value ' + TV.treeValue(f3));

// follows a taller extrude
b.features[1].depth = 30;
r = K.regenerate(b, M);
ok(res(r, f3.id).status === 'ok' && near(r.stats.volume, 12000 - 17.5) && near(res(r, f3.id).corners[0].p[1], 30), `taller: ${r.stats.volume.toFixed(4)}, the corner is at height ${res(r, f3.id).corners?.[0].p[1]}`);

// several corners, and two that share an edge
const c = cube();
r = K.regenerate(c, M);
const two = add(c, [cornerAt(r, [0, 20, 0]), cornerAt(r, [20, 20, -20])]);
r = K.regenerate(c, M);
ok(res(r, two.id).status === 'ok' && near(r.stats.volume, 8000 - 2 * 125 / 6) && r.faces.filter((x) => /\.bevel:/.test(x.name)).length === 2, `two corners: ${r.stats.volume.toFixed(4)}`);
two.d = 12;
two.corners = [cornerAt(K.regenerate(cube(), M), [0, 20, 0]), cornerAt(K.regenerate(cube(), M), [20, 20, 0])];
r = K.regenerate(c, M);
ok(res(r, two.id).status === 'error' && /other end/.test(res(r, two.id).message), 'two cuts too long for their shared edge: ' + res(r, two.id).message);

// the whole edge is allowed
f1.d = 20; r = K.regenerate(a, M);
ok(res(r, f1.id).status === 'ok' && near(r.stats.volume, 8000 - 8000 / 6, 1e-4), `20 mm on a 20 mm cube: ${r.stats.volume.toFixed(4)} ${res(r, f1.id).message || ''}`);
// refusals
const why = (part, id) => { const x = res(K.regenerate(part, M), id); return x.status === 'error' ? x.message : ''; };
f1.d = 25;
ok(/25 mm is longer than edge/.test(why(a, f1.id)), '25 mm: ' + why(a, f1.id));
ok(near(K.regenerate(a, M).stats.volume, 8000), 'and the part is left whole');
f1.d = 5; f1.corners = [];
ok(/at least one corner/.test(why(a, f1.id)), why(a, f1.id));
f1.corners = [{ faces: top.faces, at: top.at }];
f1.corners[0].faces = ['f2.end', 'f2.start', 'f2.side:' + 'none'];
ok(/no longer there/.test(why(a, f1.id)), why(a, f1.id));

// an inside step: an L-shaped block, the corner where the two step faces meet the end face
const L = prism([[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]]);
r = K.regenerate(L, M);
const inside = add(L, [cornerAt(r, [10, 20, -10])]);
ok(/inside corner/.test(why(L, inside.id)), 'inside step: ' + why(L, inside.id));
ok(/inside corner/.test(why(L, inside.id)) && C.cornerShape(bodyOf(r), C.cornerNear(C.cornerPoints(r.edges), [10, 0, -10], 1e-4)).error === 'concave', 'the other end of the step too');
ok(!C.cornerShape(bodyOf(r), C.cornerNear(C.cornerPoints(r.edges), [0, 20, 0], 1e-4)).error, 'an outside corner of the same block is taken');

// a curved edge at the point: a half round
const round = P.newPart('Round'), sk = S.newSketch();
const p0 = S.addPoint(sk, -10, 0), p1 = S.addPoint(sk, 10, 0), pc = S.addPoint(sk, 0, 0);
S.addLine(sk, p0, p1); S.addArc(sk, pc, p1, p0);
const s1 = P.addFeature(round, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
P.addFeature(round, 'extrude', { sketch: s1.id, depth: 10 });
r = K.regenerate(round, M);
const cv = C.cornerNear(C.cornerPoints(r.edges), [10, 10, 0], 1e-3);
ok(cv && C.cornerShape(bodyOf(r), cv).error === 'curved', `a corner with a curved edge is refused (${cv && C.cornerShape(bodyOf(r), cv).error})`);
// four edges at one point: a pyramid tip
const tip = { faces: [], edges: [0, 1, 2, 3].map((i) => ({ type: 'line', faces: ['s' + i, 's' + ((i + 1) % 4)], key: 'k' + i, a: [0, 0, 10], b: [i, 1, 0] })) };
ok(C.cornerShape(tip, C.cornerPoints(tip.edges)[0]).error === 'count', 'four edges at a point are refused');

// the file, a parameter, the script
f1.corners = [top];
const text = P.toJSON(b), j = JSON.parse(text);
const back = P.readPart(text).features.at(-1);
ok(j.version === 102 && back.mode === 'corner' && back.three === true && back.d3 === 7 && back.corners.length === 1 && back.corners[0].faces.length === 3, `saved as version ${j.version} and read back`);
ok(JSON.parse(P.toJSON(cube())).version < 102, 'a part without it keeps its old version');
const refused = (change) => { const x = JSON.parse(text); Object.assign(x.features.at(-1), change); try { P.readPart(x); return ''; } catch (e) { return e.message; } };
ok(/corner/.test(refused({ corners: [{ faces: ['f2.end'] }] })) && /second distance/.test(refused({ d3: 0 })), 'a bad corner reference and a bad third distance are refused');
ok(P.dependsOn(back).has ? P.dependsOn(back).has('f2') : [...P.dependsOn(back)].includes('f2'), 'the chamfer depends on the extrude');
b.params = PR.emptyParams();
ok(PR.setVar(b.params, 'cut', '4').ok && PR.setLink(b.params, PP.partAdapter, b, f3.id + '.d3', 'cut').ok, 'a parameter drives the third distance');
PP.applyPartParams(b);
ok(f3.d3 === 4 && near(K.regenerate(b, M).stats.volume, 12000 - 3 * 5 * 4 / 6), 'and the part follows');
const made = SC.scriptToPart(SC.partToScript(b).text), part2 = made.part || made;
const g2 = part2.features?.at(-1);
ok(g2?.mode === 'corner' && g2.three === true && g2.corners?.length === 1, 'script round trip' + (g2 ? '' : ': ' + JSON.stringify(made.errors || made).slice(0, 300)));
if (g2) { PP.applyPartParams(part2); ok(near(K.regenerate(part2, M).stats.volume, K.regenerate(b, M).stats.volume), 'the script builds the same part'); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
