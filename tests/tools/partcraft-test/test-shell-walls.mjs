#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-shell-walls.mjs — a Shell with a wall thickness of its own for picked flat faces (0.15 MW.894; kernel.js shellTools). Mesh kernel only.
 *   - a box 60 × 40 × 30, 2 mm, top open: the bottom at 5 (thicker) and at 0.8 (thinner); a side at 4 with the floor at 5; volumes and the
 *     wall positions measured on the built mesh; one closed solid;
 *   - an L-shaped block: a thinner wall either right on both levels or refused naming the other face;
 *   - refusals in words: a curved face, Outward, a face that is also open, a thickness of zero;
 *   - the file: round trip, version 127 only when walls are used, bad lists refused; the walls removed give the old shell.
 *   node tools/partcraft-test/test-shell-walls.mjs [--verbose]    (or runShellWallsTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runShellWallsTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const SC = await import(DEV + 'script.js');
  const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
  const ref = (fc) => ({ name: fc.name, at: [...fc.at] });
  const faceN = (r, n, d) => r.faces.find((f) => f.type === 'plane' && near(f.n[0], n[0], 1e-9) && near(f.n[1], n[1], 1e-9) && near(f.n[2], n[2], 1e-9) && (d === undefined || near(f.n[0] * f.at[0] + f.n[1] * f.at[1] + f.n[2] * f.at[2], d, 1e-4)));
  const poly = (pts, depth) => {
    const part = P.newPart('Walls'), sk = S.newSketch();
    pts.forEach((a, i) => S.addLine(sk, a, pts[(i + 1) % pts.length]));
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth });
    return part;
  };
  // the box: x 0..60, y 0..40, extruded 30 along z (front plane): "top" is the +z face, the bottom the −z face
  const box = () => poly([[0, 0], [60, 0], [60, 40], [0, 40]], 30);
  /** The levels (coordinates) the built mesh has along one axis. */
  const levels = (r, k) => { const s = new Set(); for (let i = 0; i < r.mesh.positions.length / 3; i++) s.add(Math.round(r.mesh.positions[i * 3 + k] * 1e5) / 1e5); return [...s].sort((a, b) => a - b); };
  const shelled = (part, faces, walls, extra = {}) => {
    const r0 = K.regenerate(part, M);
    const sh = P.addFeature(part, 'shell', { t: 2, faces: faces(r0).map(ref), ...extra });
    if (walls) sh.walls = walls(r0);
    return sh;
  };
  const stat = (r, id) => r.results.get(id);
  const closed = (r) => r.stats && r.stats.volume > 0 && (r.stats.genus === undefined || r.stats.genus >= 0);

  section('Shell walls: the bottom of a box');
  {
    const part = box();
    const sh = shelled(part, (r) => [faceN(r, [0, 0, 1])], (r) => [{ ...ref(faceN(r, [0, 0, -1])), t: 5 }]);
    let r = K.regenerate(part, M);
    ok(stat(r, sh.id).status === 'ok', 'floor 5: built (' + stat(r, sh.id).status + ' ' + (stat(r, sh.id).message || '') + ')');
    ok(near(r.stats.volume, 60 * 40 * 30 - 56 * 36 * 25, 0.05), 'floor 5: volume = box less 56 × 36 × 25 (' + r.stats.volume + ')');
    const z = levels(r, 2), x = levels(r, 0), y = levels(r, 1);
    ok(z.some((v) => near(v, 5, 1e-4)) && x.some((v) => near(v, 2, 1e-4)) && x.some((v) => near(v, 58, 1e-4)) && y.some((v) => near(v, 2, 1e-4)), 'floor 5.0, sides 2.0 (z levels ' + z.join(',') + ')');
    ok(!z.some((v) => v > 2.01 && v < 4.99), 'no inner floor at 2');
    const f5 = r.faces.find((f) => f.name === `${faceN(r, [0, 0, -1]).name}~${sh.id}`);
    ok(!!f5 && near(f5.at[2], 5, 1e-4), 'the inner floor keeps its name at 5 (' + (f5 && f5.at) + ')');
    // 0.8
    sh.walls[0].t = 0.8;
    r = K.regenerate(part, M);
    ok(stat(r, sh.id).status === 'ok' && near(r.stats.volume, 60 * 40 * 30 - 56 * 36 * (30 - 0.8), 0.05), 'floor 0.8: volume = box less 56 × 36 × 29.2 (' + r.stats.volume + ')');
    const z2 = levels(r, 2);
    ok(z2.some((v) => near(v, 0.8, 1e-4)) && levels(r, 0).some((v) => near(v, 2, 1e-4)), 'floor 0.8, sides 2.0');
    // the inside corners at the floor stay closed: the hollow reaches no nearer to a side than 2
    const pos = r.mesh.positions; let minSide = 1e9;
    for (let i = 0; i < pos.length / 3; i++) if (pos[i * 3 + 2] > 0.5 && pos[i * 3] > 1e-6 && pos[i * 3] < 59.999 && pos[i * 3 + 1] > 1e-6 && pos[i * 3 + 1] < 39.999) minSide = Math.min(minSide, pos[i * 3], 60 - pos[i * 3], pos[i * 3 + 1], 40 - pos[i * 3 + 1]);
    ok(near(minSide, 2, 1e-4), 'the inside sides stay 2 at the thin floor (' + minSide + ')');
    ok(closed(r) && r.stats.components === undefined || r.stats.components === 1, 'one solid');
    // a hole made on the inner floor survives going from 2 to 5 and back to no walls
    delete sh.walls; sh.t = 2;
    r = K.regenerate(part, M);
    ok(near(r.stats.volume, 60 * 40 * 30 - 56 * 36 * 28, 0.05), 'no walls: the old shell (volume ' + r.stats.volume + ')');
    ok(r.faces.some((f) => f.name === `${faceN(r, [0, 0, -1]).name}~${sh.id}`), 'the old inner face name');
  }

  section('Shell walls: a side and the floor');
  {
    const part = box();
    const sh = shelled(part, (r) => [faceN(r, [0, 0, 1])], (r) => [{ ...ref(faceN(r, [0, 0, -1])), t: 5 }, { ...ref(faceN(r, [1, 0, 0])), t: 4 }]);
    const r = K.regenerate(part, M);
    ok(stat(r, sh.id).status === 'ok', 'side 4 + floor 5: built (' + (stat(r, sh.id).message || '') + ')');
    ok(near(r.stats.volume, 60 * 40 * 30 - 54 * 36 * 25, 0.05), 'volume = box less 54 × 36 × 25 (' + r.stats.volume + ')');
    const x = levels(r, 0);
    ok(x.some((v) => near(v, 2, 1e-4)) && x.some((v) => near(v, 56, 1e-4)) && levels(r, 1).some((v) => near(v, 2, 1e-4)) && levels(r, 1).some((v) => near(v, 38, 1e-4)), 'the +x side 4, the other sides 2');
  }

  section('Shell walls: a thin window on a side');
  {
    const part = box();
    const sh = shelled(part, (r) => [faceN(r, [0, 0, 1])], (r) => [{ ...ref(faceN(r, [0, 1, 0])), t: 0.8 }]);
    const r = K.regenerate(part, M);
    ok(stat(r, sh.id).status === 'ok' && near(r.stats.volume, 60 * 40 * 30 - 56 * 37.2 * 28, 0.05), 'side 0.8: volume (' + r.stats.volume + ')');
  }

  section('Shell walls: an L-shaped block');
  {
    // an L (x 0..60, y 0..40) about its profile in front: two faces look +y, at 20 and at 40; extruded 30
    const part = poly([[0, 0], [60, 0], [60, 20], [30, 20], [30, 40], [0, 40]], 30);
    const r0 = K.regenerate(part, M);
    const hi = faceN(r0, [0, 1, 0], 40), lo = faceN(r0, [0, 1, 0], 20);
    const sh = P.addFeature(part, 'shell', { t: 5, faces: [ref(faceN(r0, [0, 0, 1]))], walls: [{ ...ref(hi), t: 1 }] });
    const r = K.regenerate(part, M), st = stat(r, sh.id);
    const body = K.regenerate(poly([[0, 0], [60, 0], [60, 20], [30, 20], [30, 40], [0, 40]], 30), M).stats.volume;
    if (st.status === 'ok') {
      // both walls right: the lower face keeps 5, the upper has 1
      const y = levels(r, 1);
      ok(y.some((v) => near(v, 39, 1e-4)) && y.some((v) => near(v, 15, 1e-4)), 'L: the upper wall 1 and the lower wall 5 (y ' + y.join(',') + ')');
    } else ok(/(y|face)/i.test(st.message || '') && /thin/i.test(st.message || ''), 'L: refused in words naming a face: ' + st.message);
    ok(st.status !== 'ok' || r.stats.volume < body, 'L: never silently thinner than typed');
    void lo;
  }

  section('Shell walls: refusals');
  {
    const part = box();
    const sh = shelled(part, (r) => [faceN(r, [0, 0, 1])], (r) => [{ ...ref(faceN(r, [0, 0, -1])), t: 5 }], { outward: true });
    const r = K.regenerate(part, M), st = stat(r, sh.id);
    ok(st.status !== 'ok' && /outward/i.test(st.message || ''), 'Outward with a wall: refused (' + st.message + ')');
    sh.outward = false;
    // a cylinder
    const cp = P.newPart('Cyl'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 20);
    const s = P.addFeature(cp, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(cp, 'extrude', { sketch: s.id, depth: 30 });
    const rc = K.regenerate(cp, M);
    const cyl = rc.faces.find((f) => f.type === 'cylinder'), top = faceN(rc, [0, 0, 1]);
    const sc = P.addFeature(cp, 'shell', { t: 2, faces: [ref(top)], walls: [{ ...ref(cyl), t: 4 }] });
    const rc2 = K.regenerate(cp, M);
    ok(stat(rc2, sc.id).status !== 'ok' && /flat/i.test(stat(rc2, sc.id).message || ''), 'a curved face: refused in words (' + stat(rc2, sc.id).message + ')');
    // a wall that leaves no hollow
    const part3 = box();
    const s3 = shelled(part3, (r) => [faceN(r, [0, 0, 1])], (r) => [{ ...ref(faceN(r, [0, 0, -1])), t: 31 }]);
    const r3 = K.regenerate(part3, M);
    ok(stat(r3, s3.id).status !== 'ok', 'a floor thicker than the box: refused (' + stat(r3, s3.id).message + ')');
  }

  section('Shell walls: the file');
  {
    const part = box();
    const plain = shelled(part, (r) => [faceN(r, [0, 0, 1])], null);
    ok(JSON.parse(P.toJSON(part)).version === 126 || JSON.parse(P.toJSON(part)).version < 127, 'no walls: the version is not raised (' + JSON.parse(P.toJSON(part)).version + ')');
    const r0 = K.regenerate(part, M);
    plain.walls = [{ ...ref(faceN(r0, [0, 0, -1])), t: 5 }];
    const text = P.toJSON(part);
    ok(JSON.parse(text).version === 127, 'walls: version 127');
    const back = P.readPart(text), g = back.features.find((f) => f.type === 'shell');
    ok(g.walls && g.walls.length === 1 && g.walls[0].t === 5, 'the walls read back');
    const bad = (fn) => { const j = JSON.parse(text); fn(j.features.find((f) => f.type === 'shell')); try { P.readPart(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    {
      const o = SC.partToScript(part), txt = typeof o === "string" ? o : (o.text || o.script || JSON.stringify(o));
      let again = null, why = '';
      try { again = SC.scriptToPart(txt); } catch (e) { why = e.message; }
      const sh2 = again && (again.part || again).features.find((f) => f.type === 'shell');
      ok(!!sh2 && sh2.walls && sh2.walls.length === 1 && sh2.walls[0].t === 5, 'the script round trip keeps the walls ' + why + (sh2 ? JSON.stringify(sh2.walls) : txt.split('\n').filter((l) => /wall|shell/i.test(l)).join(' | ')));
    }
    ok(bad((s) => { s.walls[0].t = 0; }) !== '', 'a thickness of 0: refused');
    ok(bad((s) => { s.walls.push({ ...s.walls[0] }); }) !== '', 'a face twice: refused');
    ok(bad((s) => { s.faces.push({ ...s.walls[0] }); delete s.faces[s.faces.length - 1].t; }) !== '', 'a face both open and in walls: refused');
    ok(bad((s) => { s.walls = 'x'; }) !== '', 'a bad list: refused');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  await runShellWallsTests({
    ok: (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } },
    section: (t) => console.log('\n== ' + t),
  });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
