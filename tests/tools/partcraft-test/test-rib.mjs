#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-rib.mjs — the Rib feature (0.4 P20) on the exact kernel: a gusset in an L-bracket (legs 100, walls 10, 40 deep) from
 * a line on the mid plane. Volumes against hand geometry: the triangle between the line and the walls × the thickness; the
 * three thickness sides by their extent; a line that stops short of the walls (carried on to them) gives the same rib; a
 * bent chain fills its polygon; the open side and bad profiles are refused in words; the file round trip.
 *   node tools/partcraft-test/test-rib.mjs [--verbose]    (or runRibTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

/**
 * 0.15 MW.714: Rib and Web from splines and ellipses, on the Exact Solids engines (krn-build.js; the lab's kernel), against
 * areas worked out here from the curves themselves.
 */
async function curveWallTests({ ok, section }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const SPL = await import(DEV + 'sketch-spline.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const N = await import(DEV + 'nurbs/index.js');
  const KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
  const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const held = [];
  const xb = async (part) => { const r = await buildExact(part, K, { checkpoints: false }); held.push(r); return r; };
  const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  /** The L-bracket (76000) and a rib sketch on its middle plane. */
  const bracket = (draw, rib = {}) => {
    const part = P.newPart('Bracket');
    const s1 = sketchOn(part, front, (sk) => { const pts = [[0, 0], [100, 0], [100, 10], [10, 10], [10, 100], [0, 100]]; let prev = null, first = null; for (let i = 0; i + 1 < pts.length; i++) { prev = S.addLine(sk, prev ? prev.p2 : pts[i], pts[i + 1]); first ||= prev; } S.addLine(sk, prev.p2, first.p1); });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 20 });
    const s2 = sketchOn(part, { kind: 'ref', feature: pl.id }, draw);
    const rb = P.addFeature(part, 'rib', { sketch: s2.id, t: 4, ...rib });
    return { part, rb, s2 };
  };
  const shoelace = (p) => Math.abs(p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;
  const simpson = (f, a, b, n = 2000) => { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h); return s * h / 3; };
  try {
    section('rib: from a spline (Exact Solids)');
    {
      const { part, rb, s2 } = bracket((sk) => S.addSpline(sk, [[10, 60], [25, 30], [60, 10]]));
      const curve = SPL.tessellate(S.splineCurve(s2.sketch, s2.sketch.entities.find((e) => e.type === 'spline')), 20000);
      const area = shoelace([[10, 10], ...curve.slice().reverse()]);
      let r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 76000 + area * 4, 1e-7), `a spline from wall to wall: 76000 + ${area.toFixed(4)} x 4 (${r.stats.volume}) ${why(r)}`);
      ok(r.krn.engine === 'smlib' && !r.krn.fallback && r.faces.some((f) => f.name.startsWith(rb.id + '.rib:')), `built by the smlib engine, faces <id>.rib:<n> (${r.krn.engine}, ${r.krn.method})`);
      rb.flip = true;
      r = await xb(part);
      ok(!allOk(r) && /never meets the body/.test(why(r)), `Flip: the other side, which nothing closes, is refused: "${why(r)}"`);
      rb.flip = false;
    }
    section('rib: a line and a spline into a rounded wall (Exact Solids)');
    {
      // the corner of the L is rounded (radius 30 about (40, 40)); Flip leaves one open piece only, which must be named, not fall back
      const part = P.newPart('Rounded');
      const s1 = sketchOn(part, front, (a) => { const l1 = S.addLine(a, [0, 0], [100, 0]), l2 = S.addLine(a, l1.p2, [100, 10]), l3 = S.addLine(a, l2.p2, [40, 10]), arc = S.addArc(a, [40, 40], [10, 40], l3.p2), l4 = S.addLine(a, arc.s, [10, 100]), l5 = S.addLine(a, l4.p2, [0, 100]); S.addLine(a, l5.p2, l1.p1); });
      P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
      const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 20 });
      const s2 = sketchOn(part, { kind: 'ref', feature: pl.id }, (b) => { const l = S.addLine(b, [10, 80], [25, 55]); S.addSpline(b, [l.p2, [45, 30], [80, 10]]); });
      const rb = P.addFeature(part, 'rib', { sketch: s2.id, t: 3 });
      let r = await xb(part);
      const bodyVol = 40 * (1900 + 900 * (1 - Math.PI / 4));
      const curve = SPL.tessellate(S.splineCurve(s2.sketch, s2.sketch.entities.find((e) => e.type === 'spline')), 20000);
      const area = shoelace([[10, 10], ...curve.slice().reverse(), [10, 80]]) - 900 * (1 - Math.PI / 4);
      ok(allOk(r) && rel(r.stats.volume, bodyVol + area * 3, 1e-7), `meets the rounded wall: ${bodyVol.toFixed(3)} + ${area.toFixed(3)} x 3 (${r.stats.volume}) ${why(r)}`);
      rb.flip = true;
      r = await xb(part);
      ok(!allOk(r) && /never meets the body/.test(why(r)), `Flip: refused by name: "${why(r)}"`);
    }
    section('rib: from part of an ellipse, and a line with a spline (Exact Solids)');
    {
      const at = (deg) => [75 + 75 * Math.cos(deg * Math.PI / 180), 75 + 60 * Math.sin(deg * Math.PI / 180)];
      const { part } = bracket((sk) => S.addEllipse(sk, [75, 75], [150, 75], 60, { s: at(195), e: at(255) }));
      // the chain, its two tangent run-ins to the walls, and the corner: sampled from the ellipse's own equation
      const arc = Array.from({ length: 20001 }, (_, i) => at(195 + 60 * i / 20000));
      const tg = (deg) => [-75 * Math.sin(deg * Math.PI / 180), 60 * Math.cos(deg * Math.PI / 180)];
      const a = arc[0], b = arc[arc.length - 1], ta = tg(195), tb = tg(255);
      const A = [10, a[1] + ta[1] * (10 - a[0]) / ta[0]], B = [b[0] + tb[0] * (10 - b[1]) / tb[1], 10];
      const k0 = arc.findIndex((p) => p[0] >= 10);
      const head = a[0] < 10 ? [] : [A];
      const area = shoelace([[10, 10], B, ...arc.slice(k0).reverse(), ...head]);
      const r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 76000 + area * 4, 1e-6), `an elliptical arc: 76000 + ${area.toFixed(3)} x 4 (${r.stats.volume}) ${why(r)}`);
      const mix = bracket((sk) => { const l = S.addLine(sk, [10, 60], [25, 45]); S.addSpline(sk, [l.p2, [38, 25], [60, 10]]); });
      const rm = await xb(mix.part);
      ok(allOk(rm) && rm.stats.volume > 76000 + 500 * 4 && rm.stats.volume < 76000 + 1900 * 4, `a line then a spline, end to end: one rib (${rm.stats.volume}) ${why(rm)}`);
    }
    section('rib: refusals on curves');
    {
      const r = await xb(bracket((sk) => S.addSpline(sk, [[10, 60], [60, 25], [40, 12], [30, 50], [60, 40]])).part);
      ok(!allOk(r) && /crosses itself/.test(why(r)), `a spline that loops over itself: "${why(r)}"`);
      const x = await xb(bracket((sk) => { const a = S.addLine(sk, [10, 60], [50, 20]); const b = S.addLine(sk, a.p2, [50, 50]); S.addLine(sk, b.p2, [20, 20]); }).part);
      ok(!allOk(x) && /crosses itself/.test(why(x)), `lines that cross: "${why(x)}"`);
      const e = await xb(bracket((sk) => S.addEllipse(sk, [40, 40], [60, 40], 10)).part);
      ok(!allOk(e) && /one open chain/.test(why(e)), `a whole ellipse is no rib: "${why(e)}"`);
    }
    section('web: along ellipses and splines (Exact Solids)');
    {
      // the tray: 100 x 60 x 20 shelled 2 mm, open at the top (23232); webs inside it stand on the floor, 18 high
      const tray = (draw, web = {}) => {
        const part = P.newPart('Tray');
        const s1 = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [100, 60]));
        const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
        P.addFeature(part, 'shell', { faces: [{ name: ex.id + '.end', at: [50, 30, 20] }], t: 2 });
        const ws = sketchOn(part, front, draw);
        const wb = P.addFeature(part, 'web', { sketch: ws.id, t: 3, side: 'mid', join: true, ...web });
        return { part, wb, ws };
      };
      const len = (a, b, t0, t1) => simpson((t) => Math.hypot(a * Math.sin(t), b * Math.cos(t)), t0, t1);
      const ring = tray((sk) => S.addEllipse(sk, [50, 30], [70, 30], 12));
      let r = await xb(ring.part);
      const L = len(20, 12, 0, 2 * Math.PI);
      ok(allOk(r) && rel(r.stats.volume, 23232 + 18 * L * 3, 1e-6), `a whole ellipse: a ring wall 3 thick = perimeter ${L.toFixed(4)} x 3 x 18 (${r.stats.volume} want ${23232 + 18 * L * 3}) ${why(r)}`);
      ok(r.faces.some((f) => f.name.startsWith(ring.wb.id + '.web:')), 'the wall faces are <web>.web:<n>');
      const half = tray((sk) => S.addEllipse(sk, [50, 2], [80, 2], 20, { s: [80, 2], e: [20, 2] }));
      r = await xb(half.part);
      const H = len(30, 20, 0, Math.PI);
      ok(allOk(r) && rel(r.stats.volume, 23232 + 18 * H * 3, 1e-6), `half an ellipse standing on a wall: length ${H.toFixed(4)} x 3 x 18 (${r.stats.volume} want ${23232 + 18 * H * 3}) ${why(r)}`);
      for (const side of ['left', 'right']) { const q = tray((sk) => S.addEllipse(sk, [50, 30], [70, 30], 12), { side, t: 2, join: false }); const rq = await xb(q.part); const want = 18 * (L * 2 + (side === 'right' ? 1 : -1) * Math.PI * 4); ok(allOk(rq) && rq.bodies.length === 2 && rel(rq.bodies[1].volume, want, 1e-6), `${side} of a whole ellipse, a new body: (perimeter x 2 ${side === 'right' ? '+' : '-'} pi 2²) x 18 (${rq.bodies[1]?.volume} want ${want}) ${why(rq)}`); }
      const sp = tray((sk) => S.addSpline(sk, [[2, 20], [30, 40], [70, 20], [98, 40]]));
      r = await xb(sp.part);
      const c = S.splineCurve(sp.ws.sketch, sp.ws.sketch.entities.find((e) => e.type === 'spline'));
      const est = 18 * 3 * SPL.arcLength(c);
      ok(allOk(r) && rel(r.stats.volume - 23232, est, 0.03), `a spline across the tray: about length x 3 x 18 = ${est.toFixed(1)} (${(r.stats.volume - 23232).toFixed(1)}) ${why(r)}`);
      const tight = await xb(tray((sk) => S.addEllipse(sk, [50, 30], [70, 30], 4)).part);
      ok(!allOk(tight) && /tightest bend/.test(why(tight)), `a thickness beyond the tightest bend is refused: "${why(tight)}"`);
      const loop = await xb(tray((sk) => S.addSpline(sk, [[10, 30], [60, 45], [50, 15], [40, 45], [90, 30]])).part);
      ok(!allOk(loop) && /crosses itself/.test(why(loop)), `a self-crossing spline: "${why(loop)}"`);
    }
  } finally { for (const r of held) freeBuild(K, r); clearCheckpoints(); }
}

export async function runRibTests({ ok, section, oc }) {
  await curveWallTests({ ok, section });   // 0.15 MW.714
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const B = await import(DEV + 'brep.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
  const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const poly = (sk, pts, closed) => { let prev = null, first = null; for (let i = 0; i + 1 < pts.length; i++) { prev = S.addLine(sk, prev ? prev.p2 : pts[i], pts[i + 1]); if (!first) first = prev; } if (closed) S.addLine(sk, prev.p2, first.p1); };
  /** The L-bracket (76000) and a sketch on the plane 20 in front of the front plane (the bracket's middle). */
  const bracket = (draw, rib = {}) => {
    const part = P.newPart('Bracket');
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: (() => { const sk = S.newSketch(); poly(sk, [[0, 0], [100, 0], [100, 10], [10, 10], [10, 100], [0, 100]], true); return sk; })() });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'front' }], d: 20 });
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: (() => { const sk = S.newSketch(); draw(sk); return sk; })() });
    const rb = P.addFeature(part, 'rib', { sketch: s2.id, t: 4, ...rib });
    return { part, rb, s2 };
  };
  const line = (a, b) => (sk) => S.addLine(sk, a, b);

  section('rib: a gusset from an open sketch (brep-rib.js)');
  {
    let { part, rb } = bracket(line([10, 60], [60, 10]), { flip: false });
    let r = B.regenerateBrep(part, oc);
    ok(allOk(r) && rel(r.stats.volume, 76000 + 1250 * 4), `a line from wall to wall: by default toward the body's centre (the inside corner): + the triangle 50·50/2 × 4 = 81000 (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    ok(near(r.stats.bbox.min[2], 0) && near(r.stats.bbox.max[2], 40), 'it stays inside the bracket\'s depth');
    rb.flip = true;
    r = B.regenerateBrep(part, oc);
    ok(!allOk(r) && /never meets the body/.test(why(r)), `Flip: the other side, which nothing closes, is refused: "${why(r)}"`);
    rb.flip = false;
    for (const [side, z0, z1] of [['front', 20, 24], ['back', 16, 20], ['mid', 18, 22]]) {
      rb.side = side;
      r = B.regenerateBrep(part, oc);
      ok(allOk(r) && rel(r.stats.volume, 81000), `thickness ${side}: still 81000`);
      // the rib's own faces: its z extent
      const zs = r.faces.filter((f) => (f.name || '').startsWith(rb.id + '.rib:')).flatMap((f) => (f.box ? [f.box.min[2], f.box.max[2]] : f.at ? [f.at[2]] : []));
      if (zs.length) ok(Math.min(...zs) >= z0 - 1e-6 && Math.max(...zs) <= z1 + 1e-6, `thickness ${side}: the rib's faces lie between z ${z0} and ${z1}`);
    }
    // drawn the other way round: the same side
    ({ part } = bracket(line([60, 10], [10, 60])));
    r = B.regenerateBrep(part, oc);
    ok(allOk(r) && rel(r.stats.volume, 81000), 'the same line drawn from its other end fills the same side');
    // a line that stops short of the walls, on the same line x + y = 70: carried on to them, the same rib
    ({ part } = bracket(line([25, 45], [45, 25]), { flip: false }));
    r = B.regenerateBrep(part, oc);
    ok(allOk(r) && rel(r.stats.volume, 81000), `a line drawn short of both walls on the same line: carried on to them, the same 81000 (${r.stats.volume.toFixed(6)})`);
    // a bent chain (10,60) → (40,40) → (60,10): the polygon (10,10) (60,10) (40,40) (10,60) has area 1500
    ({ part } = bracket((sk) => { const a = S.addLine(sk, [10, 60], [40, 40]); S.addLine(sk, a.p2, [60, 10]); }, { flip: false }));
    r = B.regenerateBrep(part, oc);
    ok(allOk(r) && rel(r.stats.volume, 76000 + 1500 * 4), `a bent chain fills its polygon: 76000 + 1500 × 4 (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    // bad profiles
    ({ part } = bracket((sk) => S.addRect(sk, [20, 20], [40, 40]), { flip: false }));
    r = B.regenerateBrep(part, oc);
    ok(!allOk(r) && /one open chain of lines/.test(why(r)), `a closed rectangle is refused: "${why(r)}"`);
    ({ part } = bracket((sk) => { S.addLine(sk, [20, 50], [50, 20]); S.addLine(sk, [60, 60], [70, 70]); }, { flip: false }));
    r = B.regenerateBrep(part, oc);
    ok(!allOk(r) && /one open chain of lines/.test(why(r)), 'two separate lines are refused');
  }

  section('rib: the file');
  {
    const { part, rb, s2 } = bracket(line([10, 60], [60, 10]), { flip: true, side: 'front', t: 2.5 });
    ok(P.dependsOn(rb).includes(s2.id) && P.EXACT_ONLY.has('rib') && P.fileVersion(part) === 3, 'it depends on its sketch, is exact-kernel only, and makes the file version 3');
    const back = P.readPart(P.toJSON(part)).features.find((f) => f.type === 'rib');
    ok(back.t === 2.5 && back.side === 'front' && back.flip === true && back.sketch === s2.id, 'the rib round-trips through the file');
    const bad = (mut) => { const j = JSON.parse(P.toJSON(part)); mut(j.features.find((f) => f.type === 'rib')); try { P.readPart(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    ok(/its side is bad/.test(bad((f) => { f.side = 'left'; })) && /its thickness is bad/.test(bad((f) => { f.t = 0; })) && /its sketch is bad/.test(bad((f) => { f.sketch = 'f99'; })), 'tampered side, thickness and sketch are refused');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await occtInit({ print: () => {}, printErr: () => {} });
  await runRibTests({ ok, section, oc });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
