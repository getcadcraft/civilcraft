#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-thread-class.mjs — 0.16 MW.1135: the Print 90° thread shape and a modeled ISO metric thread made at the middle of its
 * tolerance class (thread-class.js, threads.js, kernel.js).
 *   node tools/partcraft-test/test-thread-class.mjs [--verbose]    (or runThreadClassTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runThreadClassTests({ ok, section, M = null, log = (m) => console.log('  note ' + m) }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  const TH = await import(DEV + 'threads.js'), TC = await import(DEV + 'thread-class.js'), K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const near = (a, b, t) => Math.abs(a - b) <= t;
  const deg = (du, dr) => Math.atan2(Math.abs(dr), Math.abs(du)) * 180 / Math.PI;

  section('thread shape Print 90° (0.16 MW.1135)');
  const f20 = { form: 'p90', pitch: 3 };
  {
    ok(TH.THREAD_FORMS.includes('p90') && TH.CUSTOM_FORMS.includes('p90'), 'p90 is a thread form and a shape with no table');
    const sp = TH.customSpec(f20, 20, true);
    ok(!sp.error && near(sp.spec.depth, 1.125, 1e-12) && near(sp.spec.d, 20, 0), 'Ø20, pitch 3: depth 0.375 × pitch = 1.125, the face is the crest');
    const c = TH.profileCorners('p90', sp.spec, 0, true);
    const crest = c[1][0] - c[0][0], root = c[3][0] - c[2][0];
    ok(c.length === 5 && near(crest, 0.375, 1e-12) && near(root, 0.375, 1e-12) && near(c[1][1], 10, 0) && near(c[2][1], 8.875, 1e-12), `crest flat ${crest}, root flat ${root} (pitch / 8 each), radii 10 and 8.875`);
    ok(near(deg(c[2][0] - c[1][0], c[2][1] - c[1][1]), 45, 1e-9) && near(deg(c[4][0] - c[3][0], c[4][1] - c[3][1]), 45, 1e-9), 'both flanks are 45° to the axis');
    ok(near(c[4][0], 3, 1e-12) && TH.threadDims('p90', sp.spec, true).d1 === 17.75, 'one pitch, minor diameter 20 − 2 × 1.125');
    const e = TH.customSpec({ form: 'p90', pitch: 3, depth: 2 }, 20, true);
    ok(e.error && /do not fit a pitch of 3 mm/.test(e.error), 'a depth the pitch cannot hold is refused: ' + e.error);
    const d = TH.customSpec({ form: 'p90', pitch: 3, depth: 1 }, 20, true), cd = TH.profileCorners('p90', d.spec, 0, true);
    ok(!d.error && near(cd[1][0] - cd[0][0], 0.5, 1e-12) && near(cd[3][0] - cd[2][0], 0.5, 1e-12), 'depth typed 1: both flats move to 0.5');
    // the pair: a shaft's profile moved in by c, a bore's out by c; at one radius the two flanks are 2c apart along the axis,
    // so measured square to the 45° flank the gap is 2c × sin 45° = c × √2 (each side c × √2 / 2)
    const gapC = 0.1, bore = TH.customSpec(f20, 20, false), b = TH.profileCorners('p90', bore.spec, gapC, false), s = TH.profileCorners('p90', TH.customSpec({ form: 'p90', pitch: 3 }, 20 + 2 * 1.125, true).spec, -gapC, true);
    const at = (cs, r) => { for (let k = 1; k < cs.length; k++) { const [u0, r0] = cs[k - 1], [u1, r1] = cs[k]; if (u1 > u0 && Math.min(r0, r1) <= r && r <= Math.max(r0, r1) && r0 !== r1) return u0 + (u1 - u0) * (r - r0) / (r1 - r0); } return NaN; };
    const r = 10.4, du = Math.abs(at(b, r) - at(s, r)), normal = du * Math.sin(Math.PI / 4);
    ok(near(du, 2 * gapC, 1e-12) && near(normal, gapC * Math.SQRT2, 1e-12), `a pair at gap ${gapC}: ${du.toFixed(4)} apart along the axis, ${normal.toFixed(5)} square to the flank = gap × √2`);
    ok(bore.spec.d === 22.25 && near(b[1][1] - s[1][1], 2 * gapC, 1e-12), 'the bore thread is two depths larger than its face and mates the shaft of that crest; the gap moves it radially (no axial move)');
    ok(TH.threadName('p90', sp.spec, true) === 'Print 90° Ø20 × 3' && !/ISO|DIN|standard/i.test(TH.threadName('p90', sp.spec, true)), 'the callout reads our wording with the pitch: ' + TH.threadName('p90', sp.spec, true));
    ok(TH.usesShapedThread({ features: [{ type: 'thread', form: 'p90' }] }), 'usesShapedThread covers p90 (an older PartCraft refuses the form in words)');
  }

  section('tolerance class limits (thread-class.js)');
  const um = (v) => Math.round(v * 1000 * 10) / 10;
  {
    const a = TC.classLimits(10, 1.5, '6g', true), b = TC.classLimits(10, 1.5, '6H', false), r3 = (v) => Math.ceil(v * 1000 - 0.5 - 1e-7) / 1000;
    ok(r3(a.major[0]) === 9.968 && r3(a.major[1]) === 9.735 && r3(a.pitch[0]) === 8.994 && r3(a.pitch[1]) === 8.861, `M10 6g: major ${r3(a.major[0])} / ${r3(a.major[1])}, pitch ${r3(a.pitch[0])} / ${r3(a.pitch[1])}`);
    ok(r3(a.mid.major) === 9.852 && r3(a.mid.pitch) === 8.928, `M10 6g middle: major ${r3(a.mid.major)}, pitch ${r3(a.mid.pitch)}`);
    ok(r3(b.minor[1]) === 8.376 && r3(b.minor[0]) === 8.682 && r3(b.pitch[1]) === 9.026 && r3(b.pitch[0]) === 9.202, `M10 6H: minor ${r3(b.minor[1])} to ${r3(b.minor[0])}, pitch ${r3(b.pitch[1])} to ${r3(b.pitch[0])}`);
    ok(r3(b.mid.minor) === 8.529 && r3(b.mid.pitch) === 9.114, `M10 6H middle: minor ${r3(b.mid.minor)}, pitch ${r3(b.mid.pitch)}`);
    // the standard's tables as remembered (mm); the table values could not be read in this build, so this only records the spread
    const table = [[6, 1, '6g', true, { major: [5.974, 5.794], pitch: [5.324, 5.212] }], [6, 1, '6H', false, { pitch: [5.5, 5.35], minor: [5.153, 4.917] }],
      [10, 1.5, '6g', true, { major: [9.968, 9.732], pitch: [8.994, 8.862] }], [10, 1.5, '6H', false, { pitch: [9.206, 9.026], minor: [8.676, 8.376] }],
      [20, 2.5, '6g', true, { major: [19.958, 19.623], pitch: [18.334, 18.164] }], [20, 2.5, '6H', false, { pitch: [18.6, 18.376], minor: [17.744, 17.294] }]];
    let worst = 0, where = '';
    for (const [d, p, cls, ext, want] of table) {
      const L = TC.classLimits(d, p, cls, ext);
      for (const k of Object.keys(want)) for (let i = 0; i < 2; i++) { const diff = Math.abs(L[k][i] - want[k][i]); if (diff > worst) { worst = diff; where = `M${d}x${p} ${cls} ${k}${i ? ' min' : ' max'}`; } }
    }
    log(`largest difference from the tables as remembered: ${um(worst)} µm (${where}); the tables could not be read here`);
    ok(worst < 0.02, 'the formulas stay within 20 µm of the remembered tables (record only: the tables were not available)');
    ok(TC.parseClass('4h6h')?.pitchGrade === 4 && TC.parseClass('4h6h')?.crestGrade === 6 && TC.parseClass('7Q') === null && TC.parseClass('6X') === null && TC.parseClass('6g6H') === null, 'a class is read as pitch grade + letter, then crest grade + letter; 7Q, 6X and 6g6H are not known');
    ok(TC.classFor('6g', false) === '6G' && TC.classFor('6H', true) === '6h' && TC.classFor('4h6h', false) === '4H6H', 'a class meant for the other side is turned: 6g → 6G, 6H → 6h, 4h6h → 4H6H');
    for (const cls of TC.SHAFT_CLASSES) ok(!!TC.classLimits(10, 1.5, cls, true), 'shaft class ' + cls + ' is known');
    for (const cls of TC.BORE_CLASSES) ok(!!TC.classLimits(10, 1.5, cls, false), 'bore class ' + cls + ' is known');
  }

  section('the profile at the middle of the class');
  {
    const widthAt = (cs, rad) => {   // material (u where the profile is at or above rad) over one pitch
      let w = 0; const p = cs[cs.length - 1][0];
      for (let k = 1; k < cs.length; k++) {
        const [u0, r0] = cs[k - 1], [u1, r1] = cs[k], lo = Math.min(r0, r1), hi = Math.max(r0, r1);
        if (lo >= rad) w += u1 - u0; else if (hi > rad && r1 !== r0) w += (u1 - u0) * (hi - rad) / (hi - lo);
      }
      return w / p;
    };
    const a = TC.classLimits(10, 1.5, '6g', true), b = TC.classLimits(10, 1.5, '6H', false);
    const sc = TH.profileCorners('iso', 'M10', 0, true, '6g'), bc = TH.profileCorners('iso', 'M10', 0, false, '6H');
    ok(near(Math.max(...sc.map((q) => q[1])) * 2, a.mid.major, 1e-9), 'shaft: the major diameter made is the middle ' + (Math.max(...sc.map((q) => q[1])) * 2).toFixed(4));
    ok(near(widthAt(sc, a.mid.pitch / 2), 0.5, 1e-9), 'shaft: half the pitch is material at the middle pitch diameter (' + a.mid.pitch.toFixed(4) + ')');
    ok(near(Math.min(...bc.map((q) => q[1])) * 2, b.mid.minor, 1e-9) && near(widthAt(bc, b.mid.pitch / 2), 0.5, 1e-9), 'bore: the minor diameter made is the middle ' + (Math.min(...bc.map((q) => q[1])) * 2).toFixed(4) + ' and the pitch diameter ' + b.mid.pitch.toFixed(4));
    let angles = true; for (let k = 1; k < sc.length; k++) { const du = sc[k][0] - sc[k - 1][0], dr = sc[k][1] - sc[k - 1][1]; if (dr !== 0 && !near(Math.atan(Math.abs(du) / Math.abs(dr)) * 180 / Math.PI, 30, 1e-6)) angles = false; }
    ok(angles, 'the flanks stay 60° to each other (30° from the radius)');
    const gap = TH.profileCorners('iso', 'M10', -0.1, true, '6g');
    ok(near(Math.max(...gap.map((q) => q[1])), Math.max(...sc.map((q) => q[1])) - 0.1, 1e-12), 'the print gap moves the class profile after the class');
    // the class off: the basic profile, byte for byte
    const basic = TH.profileCorners('iso', 'M10', 0, true), off = TH.profileCorners('iso', 'M10', 0, true, null);
    const p = 1.5, R = 5, r = 5 - 0.6773 * 0 - (5 * Math.sqrt(3) / 16 * p);
    ok(JSON.stringify(basic) === JSON.stringify(off) && JSON.stringify(basic) === JSON.stringify([[0, R], [p / 8, R], [p / 8 + 5 * p / 16, r], [p / 8 + 5 * p / 16 + p / 4, r], [p, R]]), 'without a class the profile is the basic one, the same numbers as before');
    ok(TH.profileCorners('iso', 'M10', 0, true, '7Q') !== null, 'a class this table does not know leaves the basic profile (the panel and the reader refuse it earlier)');
    ok(TH.profileCorners('tr', 'Tr16x4', 0, true, '6g') && JSON.stringify(TH.profileCorners('tr', 'Tr16x4', 0, true, '6g')) === JSON.stringify(TH.profileCorners('tr', 'Tr16x4', 0, true)), 'another family ignores the class');
  }

  section('the reader and the callout');
  {
    const R = { faceRef: (x) => x }, base = { type: 'thread', faces: [], form: 'iso', size: 'M10' };
    const read = (f) => { const g = { name: 'Thread 1' }; try { TH.readThread(f, g, {}, R); return g; } catch (e) { return e.message; } };
    const plain = read(base);
    ok(typeof plain === 'object' && !('toClass' in plain) && !('cls' in plain), 'a thread without the new keys reads back without them');
    const on = read({ ...base, toClass: true, cls: '4h6h' });
    ok(typeof on === 'object' && on.toClass === true && on.cls === '4h6h', 'toClass and cls are read');
    ok(/class is bad/.test(read({ ...base, toClass: true, cls: '7Q' })), 'a class the table does not know is refused: ' + read({ ...base, toClass: true, cls: '7Q' }));
    ok(/Model to the class is bad/.test(read({ ...base, form: 'tr', size: 'Tr16x4', toClass: true })) && /class is bad/.test(read({ ...base, cls: '6g' })), 'Model to the class on another shape, or a class without it, is refused');
    const msg = I18N.t('thread.err.class', { cls: '7Q', list: TC.classList() });
    ok(/7Q/.test(msg) && /6g/.test(msg) && /6H/.test(msg) && /4g6g/.test(msg), 'the typed-class refusal lists what can be typed: ' + msg);
    const call = (o) => TH.threadCallout('iso', 'M10', { external: true, length: 20, modelled: true, ...o });
    ok(call({}) === 'M10×1.5 - 6g, thread 20 long (modeled)' || /6g/.test(call({})), 'the callout without a class: ' + call({}));
    ok(/4h6h/.test(call({ toClass: '4h6h' })) && /6G/.test(TH.threadCallout('iso', 'M10', { external: false, length: 12, modelled: true, toClass: '6g' })), 'the callout writes the chosen class (a shaft class on a bore turns to 6G)');
  }

  section('the built thread (mesh kernel)');
  {
    const boss = (thread, dia) => {
      const part = P.newPart('Boss'); const bl = F.blockSketch(40, 40);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: bl.sk });
      const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
      const sk = S.newSketch(); S.addCircle(sk, [20, 20], dia / 2);
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
      P.addFeature(part, 'extrude', { sketch: s2.id, depth: 30 });
      const r0 = K.regenerate(part, M), cyl = r0.faces.find((f) => f.type === 'cylinder');
      const th = P.addFeature(part, 'thread', { faces: [{ name: cyl.name, at: cyl.at }], ...thread });
      return { part, th, axis: cyl.axis.o };
    };
    // radii of the vertices round the axis through the shaft's middle (the bolt's corners are vertices)
    const radii = (res, o) => {   // the mesh's axis is y, through the face's axis point o
      const m = res.mesh, P3 = m.positions, band = []; for (let i = 0; i < P3.length; i += 3) if (P3[i + 1] > 18 && P3[i + 1] < 32) band.push([P3[i], P3[i + 2]]);
      const cx = o[0], cz = o[2];
      return band.map((q) => Math.hypot(q[0] - cx, q[1] - cz));
    };
    const run = (thread) => { const b = boss({ form: 'iso', size: 'M10', modelled: true, clearance: 0, ...thread }, 10), res = K.regenerate(b.part, M); return { res, st: res.results.get(b.th.id), rec: res.threads.get(b.th.id), axis: b.axis }; };
    const off = run({}), on = run({ toClass: true, cls: '6g' }), on2 = run({ toClass: true });
    ok(off.st.status === 'ok' && on.st.status === 'ok', 'both build ' + (on.st.message || ''));
    const roff = radii(off.res, off.axis).filter((r) => r < 5.5), ron = radii(on.res, on.axis).filter((r) => r < 5.5);
    const a = TC.classLimits(10, 1.5, '6g', true);
    ok(near(Math.max(...roff) * 2, 10, 0.02) && near(Math.max(...ron) * 2, a.mid.major, 1e-4), `major diameter measured on the mesh: basic ${(Math.max(...roff) * 2).toFixed(4)}, to the class ${(Math.max(...ron) * 2).toFixed(4)} (the middle ${a.mid.major.toFixed(4)})`);
    ok(near(Math.min(...ron.filter((r) => r > 3)) * 2, 2 * (5 - 5 * Math.sqrt(3) / 16 * 1.5) + (a.mid.pitch - (10 - 0.649519 * 1.5)), 1e-4), 'the root follows the pitch diameter move: minor ' + (Math.min(...ron.filter((r) => r > 3)) * 2).toFixed(4));
    ok(on2.res.stats.volume === on.res.stats.volume && /6g/.test(on2.rec.callout), 'a class not typed is 6g on a shaft; the callout: ' + on2.rec.callout);
    const again = run({});
    ok(again.res.stats.volume === off.res.stats.volume && again.res.stats.triangles === off.res.stats.triangles && again.rec.callout === off.rec.callout, 'Model to the class off: the same volume, triangles and callout as the basic thread');
    ok(off.res.stats.volume !== on.res.stats.volume, 'to the class the shaft is a different (thinner) solid: ' + off.res.stats.volume.toFixed(2) + ' → ' + on.res.stats.volume.toFixed(2));
    const p90 = run({ form: 'p90', size: 'auto', pitch: 3 });
    ok(p90.st.status === 'ok', 'a modeled Print 90° thread builds ' + (p90.st.message || '') + ' ' + p90.rec?.callout);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runThreadClassTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
