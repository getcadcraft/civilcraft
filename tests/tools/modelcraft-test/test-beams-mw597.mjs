#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-beams-mw597.mjs — beams-mc.js and the file/scene form of the beams setting (MW.597). node tools/modelcraft-test/test-beams-mw597.mjs */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/modelcraft/dev');
const B = await import(path.join(APP, 'beams-mc.js'));
const M = await import(path.join(APP, 'model.js'));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const close = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const spot = { kind: 'spot', p: [1, 2, 3], dir: [0, 0, -1], color: '#ff0000', lumens: 800, angle: 60, size: [0.06, 0.06], on: true, name: '' };

const c = B.beamCone(spot, null);
ok(c && c.apex.join() === '1,2,3' && c.axis.join() === '0,0,-1', 'apex and axis');
ok(close(c.half, Math.PI / 6), 'half-angle is angle / 2');
ok(c.length === 10 && c.length === B.BEAM_DEFAULT_CAP, 'no hit: the 10 m cap');
ok(close(c.radius, 10 * Math.tan(Math.PI / 6)), 'radius = length × tan(half)');
ok(B.beamCone(spot, 3).length === 3, 'a hit nearer than the cap sets the length');
ok(B.beamCone(spot, 30).length === 10, 'a hit past the cap: the cap');
ok(B.beamCone(spot, 30, 50).length === 30, 'a raised cap lets it reach the hit');
ok(B.beamCone({ ...spot, on: false }, null) === null, 'a lamp that is off has no beam');
ok(B.beamCone({ ...spot, kind: 'point' }, null) === null, 'only spots have a beam');
ok(B.beamCone({ ...spot, angle: 170 }, 2).half < Math.PI / 2, 'a very wide beam stays a cone');
const ring = B.beamRing(B.beamCone(spot, 4), 16);
ok(ring.length === 16 && ring.every((p) => close(p[2], -1) && close(Math.hypot(p[0] - 1, p[1] - 2), 4 * Math.tan(Math.PI / 6), 1e-9)), 'the rim is a circle at the end of the axis');
ok(B.beamStrength(spot, 0) === 0 && close(B.beamStrength(spot, 100), 1), 'strength: 0 at no haze, 1 for 800 lm at full haze');
ok(B.beamStrength({ ...spot, lumens: 8000 }, 100) > B.beamStrength(spot, 100) && B.beamStrength({ ...spot, lumens: 100000 }, 100) <= 1.5, 'brighter lamp, stronger beam, log-capped');
ok(B.cleanBeams(null) === null && B.cleanBeams({ on: 'x' }).on === false, 'bad input: null or off');
ok(B.cleanBeams({ on: true, haze: 500, cap: 0 }).haze === 100 && B.cleanBeams({ on: true, haze: -5 }).haze === 0, 'haze clamped 0-100');

// file form and scene
const m = new M.Model();
ok(!('beams' in m.toJSON()), 'no setting: nothing in the file');
m.addLight(spot);
m.setBeams({ on: true, haze: 70 });
const j = JSON.parse(JSON.stringify(m.toJSON()));
ok(j.beams && j.beams.on === true && j.beams.haze === 70, 'saved in the file');
const m2 = new M.Model(); m2.load(j);
ok(m2.beams && m2.beams.on && m2.beams.haze === 70 && m2.beams.cap === 10, 'read back');
m.undo();
ok(m.beams === null, 'one undo step');
m.setBeams({ on: true, haze: 25 });
const s = M.cleanScene({ name: 'A', cam: { eye: [5, 5, 5], target: [0, 0, 0] }, style: {}, vis: m.captureVis() });
ok(s.vis.beams && s.vis.beams.haze === 25, 'a scene keeps the setting');
m.setBeams({ on: true, haze: 90 });
m.applyVis(s.vis);
ok(m.beams.haze === 25, 'going to the scene switches the haze');
const s2 = M.cleanScene({ name: 'B', cam: { eye: [5, 5, 5], target: [0, 0, 0] }, style: {}, vis: { insts: [], tags: [], section: null, cuts: true } });
m.setBeams({ on: true, haze: 60 }); m.applyVis(s2.vis);
ok(m.beams.haze === 60, 'a scene without its own value leaves it as it is');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
