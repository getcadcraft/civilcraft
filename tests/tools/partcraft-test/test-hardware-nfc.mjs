#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-hardware-nfc.mjs — MW.671: the NFC tag pocket (nfc-pocket.js, hardware-mesh.js) on the mesh kernel, in Node with manifold-3d: tag sizes, the sealed
 * pocket, the pause height and layer, the metal distance (magnet pocket, heat-set insert, named feature, part material), open and thin pockets, the file.
 *   node tools/partcraft-test/test-hardware-nfc.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), H = await import(DEV + 'hardware.js'), N = await import(DEV + 'nfc-pocket.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);

/** A w x w x 6 block, its pocket-carrying face on top. */
const block = (w = 40) => {
  const part = P.newPart('B'), s = S.newSketch();
  S.addRect(s, [-w / 2, -w / 2], [w / 2, w / 2]);
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s });
  const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 6 });
  return { part, ex, top: { kind: 'face', feature: ex.id, face: 'end' } };
};
const nfc = (b, props = {}) => P.addFeature(b.part, 'hardware', { kind: 'nfcpocket', plane: b.top, ...props });
const res = (r, f) => r.results.get(f.id);

// sizes and defaults
{
  const b = block(), f = nfc(b);
  ok(f.op === 'cut' && f.tagSize === 'r25' && f.tagD === 25 && f.tagT === 1 && f.coverLayers === 3 && f.layer === 0.2 && f.metalGap === 10, 'defaults: round 25, 3 layers of 0.2, metal 10 mm');
  const g = N.nfcGeometry(f);
  ok(near(g.width, 25.4, 1e-9) && near(g.h, 1.2, 1e-9) && near(g.cover, 0.6, 1e-9), `pocket ${g.width} x ${g.h} under ${g.cover}`);
  ok(Object.keys(N.NFC_SIZES).join() === 'r25,r30,r35,s25,c25,c30' && N.NFC_SIZES.c25.tagT === 2 && N.NFC_SIZES.s25.tagShape === 'square', 'the size list');
  ok(H.hardwareProblem({ ...f, coverLayers: 0 })?.[0] === 'hardware.err.nfc_layers' && H.hardwareProblem(f) === null, 'a cover of no layers is refused');
  ok(N.nfcPause(5.4, 0.2).layer === 27 && N.nfcPause(5.4, 0.2).whole && N.nfcPause(5.3999999, 0.2).layer === 27 && !N.nfcPause(5.45, 0.2).whole, 'layer of a pause height');
}
// the sealed pocket and the pause
{
  const b = block(), f = nfc(b), r = build(b.part), x = res(r, f);
  ok(x.status === 'ok' && !x.warning, 'builds with no warning: ' + (x.message || x.warning || ''));
  const i = x.info.nfc, want = 40 * 40 * 6 - Math.PI / 4 * 25.4 ** 2 * 1.2;
  ok(near(r.stats.volume, want, want * 0.002) && r.stats.bodies === 2, `volume ${r.stats.volume.toFixed(2)} ~ ${want.toFixed(2)}, the pocket is a closed void`);
  ok(near(r.stats.bbox.max[1] - r.stats.bbox.min[1], 6, 1e-6) && i.state === 'ok', 'closed, 6 high');
  ok(near(i.pause.z, 5.4, 1e-4) && i.pause.layer === 27 && i.pause.whole && !i.near.length && !i.material, `pause ${i.pause.z} layer ${i.pause.layer}`);
}
// metal: a magnet pocket added after, 6 mm then 15 mm away (surface to surface)
for (const [gap, warned] of [[6, true], [15, false], [9.9, true], [10.1, false]]) {
  const b = block(90), f = nfc(b);
  P.addFeature(b.part, 'hardware', { kind: 'magnetpocket', plane: b.top, at: [25.4 / 2 + gap + 6.1 / 2, 0] });
  const x = res(build(b.part), f), w = x.warning || '';
  ok(warned ? /Magnet pocket/.test(w) && near(x.info.nfc.near[0].gap, gap, 0.02) : !w && !x.info.nfc.near.length, `magnet ${gap} mm away: ${w || 'no warning'}`);
}
// a heat-set insert hole, and a feature named as metal
{
  const b = block(90), f = nfc(b), s = S.newSketch(); S.addPoint(s, 18, 0);
  const sk = P.addFeature(b.part, 'sketch', { plane: b.top, sketch: s });
  const h = P.addFeature(b.part, 'hole', { sketch: sk.id, kind: 'insert', size: 'M3', d: 4, depth: 5, through: false });
  const x = res(build(b.part), f);
  ok(build(b.part).results.get(h.id).status === 'ok' && x.info.nfc.near.length === 1 && near(x.info.nfc.near[0].gap, 18 - 12.7 - 2, 0.05), 'insert hole: ' + (x.warning || build(b.part).results.get(h.id).message));
}
{
  ok(N.metalNamed('Steel plate') && N.metalNamed('two magnets') && !N.metalNamed('Environment shield') && !N.metalNamed('Extrude1'), 'words that say metal');
  const b = block(90), f = nfc(b);
  const c = P.addFeature(b.part, 'hardware', { kind: 'standoff', plane: b.top, at: [20, 0] });
  ok(!res(build(b.part), f).warning, 'a printed standoff is not metal');
  c.name = 'Brass post';
  ok(/Brass post/.test(res(build(b.part), f).warning || ''), 'named as brass: warned');
  c.suppressed = true;
  ok(!res(build(b.part), f).warning, 'suppressed: gone');
  b.part.material = { id: 'al6061', name: 'Aluminium 6061' };
  ok(/Aluminium 6061/.test(res(build(b.part), f).warning || ''), 'metal part material: warned');
}
// open and thin pockets
{
  const b = block(), f = nfc(b, { at: [10, 0] }), x = res(build(b.part), f);
  ok(x.info.nfc.state === 'open' && /not closed/.test(x.warning || ''), 'breaks out of the side: ' + x.warning);
  const b2 = block(), f2 = nfc(b2, { at: [6.5, 0] }), y = res(build(b2.part), f2);
  ok(y.info.nfc.state === 'thin', 'thin side wall: ' + y.info.nfc.state);
  const b3 = block(), f3 = nfc(b3, { tagSize: 's25', tagShape: 'square', angle: 45 }), z = res(build(b3.part), f3);
  ok(z.info.nfc.state === 'ok' && !z.warning, 'square pocket turned 45: ' + (z.warning || z.info.nfc.state));
}
// the file
{
  const b = block(), f = nfc(b, { tagSize: 'c30', tagD: 30, tagT: 2, coverLayers: 5 });
  const j = P.toJSON(b.part), o = typeof j === 'string' ? JSON.parse(j) : j;
  ok(o.version === 71, 'a part with the pocket saves as version 71: ' + o.version);
  const back = P.readPart(o), g = back.features.find((x) => x.id === f.id);
  ok(g.kind === 'nfcpocket' && g.tagSize === 'c30' && g.coverLayers === 5 && g.op === 'cut', 'kept');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
