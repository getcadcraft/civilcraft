#!/usr/bin/env node
// module: standalone (DOM-free, no model file)
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wall-faces-test.mjs: FX.1266 (bc-core-dims), the faces of a layered wall a dimension can measure to: the face list, the offsets,
 * the points a dimension reads, old references unchanged, the auto-dimension "to core faces" option.
 *   node tools/bimcraft-test/wall-faces-test.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const F = await load('wall-faces.js'), WD = await load('wall-dimensions.js'), AD = await load('autodim.js'), MW = await load('model-walls.js'), DR = await load('wall-dim-refs.js');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
// the wall of the request: 35 weatherboard outside, 100 timber frame core, 10 lining inside (layers run from the exterior side inward)
const layers = [{ mat: 'Bevelback weatherboard', t: 35, core: false }, { mat: 'Timber frame', t: 100, core: true }, { mat: 'GIB lining', t: 10, core: false }];
const wall = (o = {}) => ({ guid: 'W1', storey: 'L1', a: [0, 0], b: [4000, 0], t: 145, extSide: 'left', bulge: 0, assembly: { layers }, ...o });
console.log('== the face list');
let f = F.wallFaces(wall());
console.log('        ' + f.map((x) => x.reference + '@' + x.from).join('  '));
ok(f.map((x) => x.reference).join() === 'exterior,coreExterior,coreInterior,interior,center,coreCenter', 'exterior, core exterior, core interior, interior, then the centerlines (the layer boundaries at the core faces are listed once, under the core names)', f.map((x) => x.reference));
ok(near(f[0].from, 0) && near(f[1].from, 35) && near(f[2].from, 135) && near(f[3].from, 145), 'distances in from the outside face: 0, 35, 135, 145', f.map((x) => x.from));
ok(near(f[1].from - f[2].from, -100), 'the two core faces are 100 mm apart');
// a four-layer wall: the extra boundary shows as a layer face with the two materials named
const four = wall({ t: 160, assembly: { layers: [{ mat: 'Cladding', t: 20, core: false }, { mat: 'Cavity batten', t: 25, core: false }, { mat: 'Frame', t: 100, core: true }, { mat: 'Lining', t: 15, core: false }] } });
f = F.wallFaces(four);
console.log('        ' + f.map((x) => x.reference + '@' + x.from).join('  '));
ok(f.filter((x) => x.kind === 'layer').length === 1 && f.find((x) => x.kind === 'layer').reference === 'layer1' && f.find((x) => x.kind === 'layer').layers.join('|') === 'Cladding|Cavity batten', 'a boundary that is not a face of the core or the wall is a layer face, naming the two materials', f);
ok(f.map((x) => x.reference).slice(0, 4).join() === 'exterior,layer1,coreExterior,coreInterior', 'the order runs across the wall');
// extSide right mirrors the sign, the order and the distances stay
const fr = F.wallFaces(wall({ extSide: 'right' }));
ok(fr.map((x) => x.reference).join() === 'exterior,coreExterior,coreInterior,interior,center,coreCenter' && near(fr[1].from, 35) && near(fr[1].offset, -(72.5 - 35)), 'a wall with its exterior on the right: same order and distances, offsets mirrored', fr.map((x) => [x.reference, x.offset]));
// a zero-thickness layer (a membrane) does not add a second face at the same place
const mem = F.wallFaces(wall({ t: 145, assembly: { layers: [{ mat: 'Weatherboard', t: 35 }, { mat: 'Membrane', t: 0 }, { mat: 'Frame', t: 100, core: true }, { mat: 'Lining', t: 10 }] } }));
ok(mem.map((x) => x.reference).join() === 'exterior,coreExterior,coreInterior,interior,center,coreCenter', 'a zero-thickness layer adds no duplicate face', mem.map((x) => x.reference));
// no assembly / no core
const plain = F.wallFaces({ guid: 'P', t: 200, extSide: 'left', a: [0, 0], b: [1000, 0] });
ok(plain.map((x) => x.reference).join() === 'exterior,interior,center', 'a wall with no layers: outside face, inside face, centerline', plain.map((x) => x.reference));
ok(F.wallFaces(null).length === 0 && F.wallFaces({ t: 0 }).length === 0, 'nothing for a missing or zero-thickness wall');
console.log('== the points a dimension reads');
const w = wall();
const pt = (reference, station = 0.5) => WD.referencePoint({ wall: 'W1', reference, station }, [w]);
ok(near(pt('exterior')[1], 72.5) && near(pt('coreExterior')[1], 37.5) && near(pt('coreInterior')[1], -62.5) && near(pt('interior')[1], -72.5), 'exterior +72.5, core faces +37.5 and -62.5, interior -72.5 (walls along X, exterior on the left)', [pt('exterior'), pt('coreExterior'), pt('coreInterior'), pt('interior')]);
const w4 = wall(four);
ok(near(WD.referencePoint({ wall: 'W1', reference: 'layer1', station: 0 }, [w4])[1], 160 / 2 - 20), 'layer1 of a four-layer wall is 20 mm in from the outside face', WD.referencePoint({ wall: 'W1', reference: 'layer1', station: 0 }, [w4]));
ok(WD.referencePoint({ wall: 'W1', reference: 'layer4', station: 0 }, [w4]) === null && WD.referencePoint({ wall: 'W1', reference: 'layer9', station: 0 }, [w]) === null, 'a boundary the type does not have (the outside of the last layer, a number past the layers) reads nothing, so a dimension that named it says "missing"');
ok(WD.referencePoint({ wall: 'W1', reference: 'layerX', station: 0 }, [w]) === null && WD.referencePoint({ wall: 'W1', reference: 'layer0', station: 0 }, [w]) === null, 'junk names read nothing');
ok(MW.locationOffset('layer1', 145, 'left', null) === null, 'a wall with no assembly has no layer boundaries');
// the dimension across the core
const dim = (refs, axis = 'y') => WD.resolveDimension({ version: 1, refs, axis, offset: 300, storey: 'L1', view: 'plan:L1' }, [w]);
let d = dim([{ wall: 'W1', reference: 'coreExterior', station: 0.5 }, { wall: 'W1', reference: 'coreInterior', station: 0.5 }]);
ok(d.status === 'ok' && near(d.value, 100), 'a dimension from the exterior core face to the interior core face reads 100', d.value ?? d.status);
d = dim([{ wall: 'W1', reference: 'exterior', station: 0.5 }, { wall: 'W1', reference: 'interior', station: 0.5 }]);
ok(d.status === 'ok' && near(d.value, 145), 'the overall dimension still reads 145', d.value ?? d.status);
d = dim([{ wall: 'W1', reference: 'exterior', station: 0.5 }, { wall: 'W1', reference: 'coreExterior', station: 0.5 }]);
ok(d.status === 'ok' && near(d.value, 35), 'outside face to the core face reads 35 (the cladding)', d.value ?? d.status);
// associative: the wall moves, then its type is thicker: the same references read the new places
const moved = wall({ a: [0, 1000], b: [4000, 1000] });
d = WD.resolveDimension({ version: 1, refs: [{ wall: 'W1', reference: 'coreExterior', station: 0.5 }, { wall: 'W1', reference: 'coreInterior', station: 0.5 }], axis: 'y', offset: 300, storey: 'L1', view: 'plan:L1' }, [moved]);
ok(d.status === 'ok' && near(d.a[1], 1037.5) && near(d.value, 100), 'the wall moved 1000 mm: the dimension follows, still 100', d);
const thick = wall({ t: 170, assembly: { layers: [layers[0], { ...layers[1], t: 125 }, layers[2]] } });
d = WD.resolveDimension({ version: 1, refs: [{ wall: 'W1', reference: 'coreExterior', station: 0.5 }, { wall: 'W1', reference: 'coreInterior', station: 0.5 }], axis: 'y', offset: 300, storey: 'L1', view: 'plan:L1' }, [thick]);
ok(d.status === 'ok' && near(d.value, 125), 'the type changed to a 125 mm frame: the same dimension reads 125', d.value ?? d.status);
// two faces of one wall are measured square to it
const sq = WD.squareDimension([{ wall: 'W1', reference: 'coreExterior', station: 0.3 }, { wall: 'W1', reference: 'coreInterior', station: 0.7 }], 'aligned', [w]);
ok(sq.refs[1].station === 0.3 && sq.axis === 'aligned', 'Aligned across two faces of one wall: the second end takes the first one\'s place along the wall');
const sq2 = WD.squareDimension([{ wall: 'W1', reference: 'coreExterior', station: 0.3 }, { wall: 'W1', reference: 'coreInterior', station: 0.7 }], 'x', [w]);
ok(sq2.axis === 'y', 'Horizontal across a wall that runs left to right turns to Vertical (its thickness is up the page)', sq2);
ok(WD.squareDimension([{ wall: 'W1', reference: 'center', station: 0 }, { wall: 'W1', reference: 'center', station: 1 }], 'x', [w]).axis === 'x', 'the same face at both ends (the length of the wall) is left alone');
// saved-file checks
ok(DR.validRef({ wall: 'W1', reference: 'layer2', station: 0.5 }, F.ANY_FACE) && !DR.validRef({ wall: 'W1', reference: 'layer2', station: 0.5 }, F.NAMED_REFERENCES), 'a saved layer reference is valid for the new check, and an older build\'s list does not know it (it ignores the dimension instead of drawing a wrong one)');
ok(!DR.validRef({ wall: 'W1', reference: 'layer0', station: 0.5 }, F.ANY_FACE) && !DR.validRef({ wall: 'W1', reference: '<b>', station: 0.5 }, F.ANY_FACE), 'untrusted names are refused on load');
ok(WD.WALL_REFERENCES.join() === 'exterior,interior,center,coreExterior,coreInterior,coreCenter', 'the six named references and their order are unchanged');
console.log('== auto dimensions: to the core faces (option)');
const box = (t, a) => [{ guid: 'S', a: [0, 0], b: [6000, 0] }, { guid: 'E', a: [6000, 0], b: [6000, 4000] }, { guid: 'N', a: [6000, 4000], b: [0, 4000] }, { guid: 'We', a: [0, 4000], b: [0, 0] }].map((x) => ({ ...x, storey: 'L1', t, extSide: 'right', bulge: 0, len: Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]), assembly: a }));
const bw = box(145, { layers }), common = { walls: bw, openingRows: [], level: 'L1', view: 'plan:L1', existing: [] };
const std = AD.planAutoDimensions(common), cor = AD.planAutoDimensions({ ...common, core: true });
ok(std.specs.length > 0 && std.specs.every((s) => s.refs.every((r) => r.reference === 'exterior' || r.reference === 'center')), 'default: the outside faces (unchanged)', std.specs.map((s) => s.refs.map((r) => r.reference)));
ok(cor.specs.length === std.specs.length && cor.specs.some((s) => s.refs.some((r) => r.reference === 'coreExterior')) && cor.specs.every((s) => s.refs.every((r) => r.reference === 'coreExterior' || r.reference === 'center')), 'with the option: the exterior core faces', cor.specs.map((s) => s.refs.map((r) => r.reference)));
const ov = (p) => p.specs.find((s) => s.kind === 'overall' && s.axis === 'x');
const meas = (s) => { const a = WD.referencePoint({ ...s.refs[0], wall: s.refs[0].wall }, bw), b = WD.referencePoint(s.refs[1], bw); return Math.abs(b[0] - a[0]); };
ok(near(meas(ov(std)), 6000 + 2 * 0, 400) && meas(ov(cor)) < meas(ov(std)) - 1, 'the overall length to the core faces is shorter than to the outside faces by the cladding', [meas(ov(std)), meas(ov(cor))]);
const noCore = AD.planAutoDimensions({ ...common, walls: box(200, null), core: true });
ok(noCore.specs.length > 0 && noCore.specs.every((s) => s.refs.every((r) => r.reference === 'exterior' || r.reference === 'center')), 'a wall with no core falls back to its outside face');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
