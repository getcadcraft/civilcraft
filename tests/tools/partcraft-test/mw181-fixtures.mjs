/* SPDX-License-Identifier: Apache-2.0 */
/** mw181-fixtures.mjs: the parts and the assembly of the Replace part tests (test-asm-replace.mjs, browser-mw181.mjs). */
export async function fixtures(DEV) {
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const top = { kind: 'base', name: 'top' };

  const plate = (name, w, d, h) => {
    const part = P.newPart(name);
    const sk = S.newSketch(); S.addRect(sk, [-w / 2, -d / 2], [w / 2, d / 2]);
    const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s.id, depth: h });
    return { part, e: e.id };
  };
  /** Holes through the plate from its top face, one feature for all the points. */
  const drill = (part, e, points, d) => {
    const sk = S.newSketch(); for (const [x, y] of points) S.addPoint(sk, x, y);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e, face: 'end' }, sketch: sk });
    return P.addFeature(part, 'hole', { sketch: s.id, kind: 'simple', d, through: true }).id;
  };
  const rib = (part, e) => {
    const sk = S.newSketch(); S.addRect(sk, [-5, 12], [5, 16]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e, face: 'end' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 6 });
  };

  /** The bracket: 60 × 40 × 8 with a hole at x = -20 and one at x = +20 (6 mm). */
  function bracket({ name = 'Bracket', rib: withRib = false, together = false, only = null, second = [[20, 0]], d = 6, secondD = d, first = [-20, 0], later = false } = {}) {
    const { part, e } = plate(name, 60, 40, 8);
    if (together) drill(part, e, only === null ? [[-20, 0], [20, 0]] : [[[-20, 0], [20, 0]][only]], d);
    else {
      drill(part, e, [first], d);
      if (!later) drill(part, e, second, secondD);
    }
    if (withRib) rib(part, e);
    return part;
  }
  /** The bracket with its second hole taken out and drilled again as a new feature: nothing names it any more. */
  function redrilled(points, d = 6) {
    const part = P.readPart(JSON.parse(P.toJSON(bracket())));
    const gone = part.features.filter((f) => f.type === 'hole')[1];
    part.features = part.features.filter((f) => f.id !== gone.id && f.id !== gone.sketch);
    drill(part, part.features[1].id, points, d);
    return part;
  }
  /** The second bracket file: the first hole moved 2 mm, the second made again 12 mm to the side, and a rib. */
  function bracketB() {
    const part = P.readPart(JSON.parse(P.toJSON(bracket())));
    part.name = 'Bracket B';
    const sketches = part.features.filter((f) => f.type === 'sketch');
    sketches[1].sketch.entities.find((x) => x.type === 'point').x = -18;
    const gone = part.features.filter((f) => f.type === 'hole')[1];
    part.features = part.features.filter((f) => f.id !== gone.id && f.id !== gone.sketch);
    const e = part.features[1].id;
    drill(part, e, [[20, -12]], 6);
    rib(part, e);
    return part;
  }
  /** The base: 200 × 100 × 10 with the holes the two brackets (at x = -60 and +60) sit over. */
  function base() {
    const { part, e } = plate('Base', 200, 100, 10);
    drill(part, e, [[-80, 0], [-40, 0], [40, 0], [80, 0]], 6);
    drill(part, e, [[0, 30]], 8);
    return part;
  }
  /** A pin: 8 mm across, 20 long. */
  function pin() {
    const part = P.newPart('Pin');
    const sk = S.newSketch(); S.addCircle(sk, [0, 0], 4);
    const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
    return part;
  }
  /** A very different shape: a flat block made by other features (its ids are not the pin's). */
  function block() {
    const part = P.newPart('Block');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [30, 30]);
    const first = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
    const s = P.addFeature(part, 'sketch', { plane: top, sketch: JSON.parse(JSON.stringify(sk)) });
    part.features = part.features.filter((f) => f.id !== first.id);
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 });
    return part;
  }

  /** Base (grounded), two brackets each held by a face joint and two hole joints, and a pin in the base's 8 mm hole. */
  function demo() {
    const basePart = base(), br = bracket(), pinPart = pin();
    const asm = A.newAssembly('Replace demo');
    const g = A.insertPart(asm, basePart), br1 = A.insertPart(asm, br), br2 = A.insertPart(asm, null, { pid: br1.part }), pn = A.insertPart(asm, pinPart);
    const bf = basePart.features, f = br.features;
    const baseTop = { kind: 'face', feature: bf[1].id, face: 'end' }, under = { kind: 'face', feature: f[1].id, face: 'start' };
    const holes = f.filter((x) => x.type === 'hole').map((x) => x.id), baseHoles = bf.filter((x) => x.type === 'hole').map((x) => x.id);
    const joints = [br1, br2].map((b, n) => {
      const x = n ? 60 : -60;
      return [
        A.addJoint(asm, 'rigid', { inst: g.id, plane: baseTop, at: [x, 10, 0] }, { inst: b.id, plane: under }).id,
        A.addJoint(asm, 'revolute', { inst: g.id, plane: baseTop, axis: { feature: baseHoles[0], index: n * 2 } }, { inst: b.id, plane: under, axis: { feature: holes[0], index: 0 } }).id,
        A.addJoint(asm, 'revolute', { inst: g.id, plane: baseTop, axis: { feature: baseHoles[0], index: n * 2 + 1 } }, { inst: b.id, plane: under, axis: { feature: holes[1], index: 0 } }).id,
      ];
    });
    const pinJoint = A.addJoint(asm, 'revolute', { inst: g.id, plane: baseTop, axis: { feature: baseHoles[1], index: 0 } }, { inst: pn.id, plane: { kind: 'face', feature: pinPart.features[1].id, face: 'start' } }).id;
    return { asm, base: g, br1, br2, pin: pn, joints, pinJoint };
  }
  return { base, bracket, bracketB, redrilled, pin, block, demo };
}
