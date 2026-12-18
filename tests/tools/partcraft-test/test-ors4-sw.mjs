/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-sw.mjs — 0.12 ORS4.17: opening .sldprt and .sldasm files in PartCraft (lib/sldprt, sldprt-*.js).
 * Part 1 uses made-up fixtures (sldprt-fixtures.mjs). Part 2 runs only where real sample files are on this machine
 * (tmp/ors4-sw/samples, from public repositories under the MIT license, never committed; see
 * docs/0.12-sessions/ors4-sw.md): the shapes are compared with the numbers an independent STEP reader gave for the STEP
 * file each repository ships beside the part. Part 3: damaged and hostile files.
 * Run by bin/test-partcraft.mjs; alone: node tools/partcraft-test/test-ors4-sw.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as FX from './sldprt-fixtures.mjs';
import { expected, TARGETS } from '../sldprt/sync.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const SAMPLES = path.join(REPO, 'tmp/ors4-sw/samples');

function meshFacts(list) {   // [{ positions, indices, place? }] in mm
  let volume = 0, area = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { positions: P, indices: I, place: m } of list) {
    const at = (i) => { const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; return m ? [0, 1, 2].map((a) => m[a] * p[0] + m[4 + a] * p[1] + m[8 + a] * p[2] + m[12 + a]) : p; };
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [at(I[t]), at(I[t + 1]), at(I[t + 2])];
      for (const p of [a, b, c]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      const u = [0, 1, 2].map((k) => b[k] - a[k]), w = [0, 1, 2].map((k) => c[k] - a[k]);
      area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    }
  }
  return { volume, area, lo, hi };
}

export async function runSldprtTests({ ok, section, M, skip = (m) => console.log('  skip ' + m) }) {
  const SW = await import(DEV + 'sldprt-part.js');
  const RD = await import(DEV + 'sldprt/read.js');
  const CT = await import(DEV + 'sldprt/container.js');
  const XT = await import(DEV + 'sldprt/xt.js');
  const MI = await import(DEV + 'meshimport.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const A = await import(DEV + 'assembly.js');
  const UI = await import(DEV + 'sldprt-ui.js');
  const en = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
  const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b));
  const open = (b) => SW.readSwBytes(new Uint8Array(b));
  const plan = async (b, name = 'made up.sldprt') => SW.planPart(await open(b), { M, name });
  const shapes = (part) => part.features.map((f) => MI.decodeMesh(f.mesh));
  const codeOf = async (fn) => { try { await fn(); return 'nothing thrown'; } catch (e) { return e.code || e.stack; } };

  section('.sldprt (ORS4.17): the library copy and the words');
  for (const [name, text] of expected()) ok(fs.readFileSync(path.join(TARGETS.partcraft, name), 'utf8') === text, `partcraft/dev/sldprt/${name} is the library's byte for byte`);
  {
    const used = new Set();
    for (const f of ['sldprt-part.js', 'sldprt-ui.js', 'files-ui.js', 'sldprt/container.js', 'sldprt/read.js', 'sldprt/shape.js', 'sldprt/xt.js', 'history-imported-ui.js']) for (const m of fs.readFileSync(DEV + f, 'utf8').matchAll(/'(ccsw\.[a-z]+\.[a-z_]+)'/g)) used.add(m[1]);
    // not shown by themselves: every xt_ error is worded as one sentence, and these four tessellator notes are gathered
    const inside = new Set(['ccsw.note.edge_lost', 'ccsw.note.edge_no_curve', 'ccsw.note.face_failed', 'ccsw.note.face_surface']);
    const lost = [...used].filter((k) => !k.startsWith('ccsw.err.xt_') && !inside.has(k) && !(k in en));
    ok(used.size > 50 && !lost.length, `every message the reader and the dialog use has its words (${used.size} keys${lost.length ? ', missing ' + lost.join(' ') : ''})`);
  }

  section('.sldprt (ORS4.17): a made-up box and cylinder, both outer layouts');
  for (const [how, bytes] of [['records', FX.box()], ['compound', FX.compound(FX.partStreams(FX.boxNodes(0.01, 0.02, 0.03)))], ['records, shape stream in pieces', FX.part(FX.boxNodes(0.01, 0.02, 0.03), { piece: 300 })]]) {
    const doc = await open(bytes);
    ok(doc.kind === 'part' && doc.format === 11000 && doc.saved === '2018-03-04' && doc.layout === how.split(',')[0], `${how}: a part, format number, save date, layout`);
    const { part, report } = await SW.planPart(doc, { M, name: 'a box.sldprt' });
    const f = meshFacts(shapes(part));
    ok(near(f.volume, 6000) && near(f.area, 2200) && near(f.hi[0], 10) && near(f.hi[1], 20) && near(f.hi[2], 30) && near(f.lo[0], 0), `${how}: 10 x 20 x 30 mm, volume ${f.volume.toFixed(3)}, area ${f.area.toFixed(3)}, Y stays Y`);
    ok(report.bodies.length === 1 && report.bodies[0].how === 'shape' && report.bodies[0].faces === 6 && report.bodies[0].unread === 0 && !report.notes.length, `${how}: six faces, none lost, nothing to note`);
    P.readPart(P.toJSON(part));
    const built = K.regenerate(part, M, { checkpoints: false });
    ok([...built.results.values()].every((r) => r.status === 'ok') && part.features.length === 1 && part.features[0].type === 'import' && part.name === 'a box', `${how}: an ordinary part that builds`);
  }
  {
    const { part } = await plan(FX.cylinder());
    const f = meshFacts(shapes(part)), exact = Math.PI * 25 * 10;
    ok(f.volume < exact && f.volume > 0.995 * exact, `a cylinder is facets inside the true surface: ${f.volume.toFixed(3)} of ${exact.toFixed(3)}`);
    const d = MI.decodeMesh(part.features[0].mesh);
    ok(!!d.round && d.round.surfs.some((q) => q.type === 'cylinder' && near(q.r, 5)), 'its round face keeps the true cylinder');
  }
  {
    const { report } = await plan(FX.box());
    ok(report.features.map((x) => x.name).join('|') === 'Boss & base|Fillet1', 'the feature list: the folders and default planes left out, in the order of their numbers');
    ok(report.features[0].dims[0].value === '⌀6' && report.features[1].dims[0].value === 'R0.4', 'dimension values as the file writes them, with the diameter sign');
    const rows = UI.reportRows(report);
    ok(rows.features[1] === 'Fillet1 (Fillet): D1 = R0.4' && /2018-03-04/.test(rows.about[0]) && rows.notes.at(-1) === en['ccsw.note.always_history'] && !JSON.stringify(rows).includes('ccsw.'), 'the report is worded, and always says that nothing is exact');
  }
  {
    const bytes = FX.part(null, { local: [FX.boxNodes(0.01, 0.02, 0.03), FX.cylinderNodes(0.005, 0.01).map((n) => ({ ...n }))], config: 3 });
    const { part, report } = await plan(bytes);
    ok(part.features.length === 2 && report.notes.some((n) => n.key === 'ccsw.note.from_features'), 'a part whose main shape stream holds no faces: the bodies kept with its imported features come, and the report says so');
  }

  section('.sldasm (ORS4.17): a made-up assembly');
  {
    const I = [1, 0, 0], J = [0, 1, 0], Kz = [0, 0, 1];
    const bytes = FX.assembly([
      { name: 'box', n: 1, file: 'box.SLDPRT', m: FX.placement(I, J, Kz, [0, 0, 0]) },
      // a quarter turn about z: the box's x axis goes to y, its y axis to minus x; then 100 mm along x
      { name: 'box', n: 2, file: 'box.SLDPRT', m: FX.placement(J, [-1, 0, 0], Kz, [0.1, 0, 0]) },
      { name: 'pin', n: 1, file: 'pin.SLDPRT', m: FX.placement(I, J, Kz, [0, 0.2, 0]) },
      { name: 'off', n: 1, file: 'off.SLDPRT', m: FX.placement(I, J, Kz, [0, 0, 0]), suppressed: true },
      { name: 'unseen', n: 1, file: 'unseen.SLDPRT', m: FX.placement(I, J, Kz, [0, 0, 0]), hidden: true },
      { name: 'mirrored', n: 1, file: 'box.SLDPRT', m: FX.placement([-1, 0, 0], J, Kz, [0, 0, 0]) },
    ]);
    const doc = await open(bytes);
    ok(doc.kind === 'assembly' && doc.components.length === 6 && doc.components[0].file === 'box.SLDPRT' && doc.components[0].name === 'box-1', 'the component list: names, files without folders');
    const none = await SW.planAssembly(doc, { M, name: 'top.SLDASM' });
    ok(none.assembly === null && none.report.missing.join() === 'box.SLDPRT,pin.SLDPRT' && none.report.total === 4, 'without the part files: nothing is made up, the files needed are named');
    const files = new Map([['box.sldprt', new Uint8Array(FX.box())], ['pin.sldprt', new Uint8Array(FX.cylinder())]]);
    const { assembly, report } = await SW.planAssembly(doc, { M, name: 'top.SLDASM', files });
    ok(report.placed === 3 && report.total === 4 && !report.missing.length && Object.keys(assembly.parts).length === 2 && assembly.instances.length === 3 && assembly.joints.length === 0, 'two parts, three placed, no joints');
    ok(report.left.length === 1 && report.left[0].why.key === 'ccsw.why.not_rigid' && report.notes.some((n) => n.key === 'ccsw.note.suppressed' && n.vars.n === 1) && report.notes.some((n) => n.key === 'ccsw.note.hidden'), 'the mirrored one, the suppressed one and the hidden one are said');
    const world = (i) => meshFacts(assembly.parts[i.part].part.features.map((f) => ({ ...MI.decodeMesh(f.mesh), place: i.place })));
    const turned = world(assembly.instances[1]);
    ok(near(turned.lo[0], 80) && near(turned.hi[0], 100) && near(turned.lo[1], 0) && near(turned.hi[1], 10) && near(turned.volume, 6000), `the turned box lands where the file puts it: x ${turned.lo[0].toFixed(2)} to ${turned.hi[0].toFixed(2)}, y ${turned.lo[1].toFixed(2)} to ${turned.hi[1].toFixed(2)}`);
    A.readAssembly(A.toJSON(assembly));
    ok(!JSON.stringify(UI.reportRows(report)).includes('ccsw.'), 'the assembly report is worded');
    const wrong = await codeOf(() => SW.planPart(doc, { M }));
    ok(wrong === 'ccsw.err.not_a_part', 'an assembly is not planned as a part');
  }

  section('.sldprt (ORS4.17): real files (only where the samples are on this machine)');
  // volume (mm3) and area (mm2) an independent STEP reader (test only) gave for the STEP file shipped beside each part
  const REAL = [
    ['yann-ygn__solidworks-parts/DIN6798A__M8.sldprt', 96.2, 389.6, 1, 'a toothed lock washer, B-spline teeth'],
    ['yann-ygn__solidworks-parts/DC-022B__DC-022B.SLDPRT', 462.6, 788.4, 1, 'a threaded jack, kept with an imported feature'],
    ['yann-ygn__solidworks-parts/Footswitches__SPST.SLDPRT', 2485.9, 5820.1, 7, 'seven bodies, long thread flanks'],
    ['yann-ygn__solidworks-parts/LED__LED_5MM_CLEAR.SLDPRT', 201.9, 340.4, 9, 'nine bodies, a whole surface of revolution'],
    ['yann-ygn__solidworks-parts/AK-N-12__Top.SLDPRT', 3157.7, 4211.3, 1, 'a box lid with hinge pins'],
    ['hineybush__CherryMX/SLDPRT__r4__r4_100.SLDPRT', 882.5, null, 1, 'a keycap: rolling ball blends, offset and B-spline faces, tolerant edges'],
  ];
  let ran = 0;
  for (const [file, volume, area, bodies, what] of REAL) {
    const full = path.join(SAMPLES, file);
    if (!fs.existsSync(full)) continue;
    ran++;
    const { part, report } = await plan(fs.readFileSync(full), path.basename(file));
    const f = meshFacts(shapes(part));
    const dv = Math.abs(f.volume - volume) / volume, da = area === null ? 0 : Math.abs(f.area - area) / area;
    ok(report.bodies.filter((b) => b.how === 'shape').length === bodies && dv < 5e-3 && da < 5e-3, `${what}: ${bodies} bodies, volume ${f.volume.toFixed(1)} (STEP ${volume}), area ${f.area.toFixed(1)}${area === null ? '' : ` (STEP ${area})`}`);
  }
  if (!ran) skip('no real sample files here: the comparison with STEP did not run');
  {
    const dir = path.join(SAMPLES, 'joshmapili__Engine-Design-Parts-and-Assembly-Using-SolidWorks');
    const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    const top = names.find((n) => /EngineFinalAssembly\.SLDASM$/i.test(n));
    if (!top) skip('no real assembly here');
    else {
      const files = new Map(names.filter((n) => /\.sld(prt|asm)$/i.test(n) && n !== top).map((n) => [n.split('__').at(-1).toLowerCase(), new Uint8Array(fs.readFileSync(path.join(dir, n)))]));
      const { assembly, report } = await SW.planAssembly(await open(fs.readFileSync(path.join(dir, top))), { M, name: top, files });
      const f = assembly ? meshFacts(assembly.instances.flatMap((i) => assembly.parts[i.part].part.features.map((x) => ({ ...MI.decodeMesh(x.mesh), place: i.place })))) : null;
      // the assembly file records its own overall box (meters); the parts as placed must fill it to within a few percent
      const tree = Buffer.from(await CT.openContainer(new Uint8Array(fs.readFileSync(path.join(dir, top)))).read('swXmlContents/COMPINSTANCETREE')).toString();
      const own = [...tree.matchAll(/swBoundingBox="([^"]+)"/g)].at(-1)?.[1].split(/\s+/).map((v) => Number(v) * 1000);
      const off = f && own ? Math.max(...[...f.lo, ...f.hi].map((v, i) => Math.abs(v - own[i]))) : Infinity;
      ok(report.placed === 15 && report.total === 15 && off < 20, `a real engine assembly: 15 of 15 placed; its box is within ${off.toFixed(1)} mm of the one the file records (433 mm across; the other reading of the placements misses by 250 mm)`);
    }
  }

  section('.sldprt (ORS4.17): damaged and hostile files');
  {
    ok(await codeOf(() => open(Buffer.from('not a model at all, just text '.repeat(40)))) === 'ccsw.err.not_solid_model', 'a text file is refused');
    ok(await codeOf(() => open(Buffer.alloc(0))) === 'ccsw.err.not_solid_model', 'an empty file is refused');
    const lie = FX.records(FX.partStreams(FX.boxNodes(0.01, 0.02, 0.03)), { lie: 'Contents/Config-0-Partition' });
    const c = await codeOf(async () => SW.planPart(await open(lie), { M }));
    ok(/^ccsw\.err\./.test(c), `a stream that claims 2 GB is not believed (${c})`);
    const bomb = FX.records([...FX.partStreams(FX.boxNodes(0.01, 0.02, 0.03)).slice(0, 4), ['Contents/Config-0-Partition', Buffer.concat([Buffer.alloc(20), le(1 << 30), le(20), Buffer.from([0x78, 0x9c, 3, 0, 0, 0, 0, 1]), Buffer.alloc(12)])]]);
    ok(/^ccsw\.err\./.test(await codeOf(async () => SW.planPart(await open(bomb), { M }))), 'a shape piece that claims 1 GB is refused');
    // the compound layout with a table that loops on itself
    const loop = Buffer.from(FX.compound(FX.partStreams(FX.boxNodes(0.01, 0.02, 0.03))));
    const dirStart = loop.readUInt32LE(48), fatAt = (loop.readUInt32LE(76) + 1) * 512;
    loop.writeUInt32LE(dirStart, fatAt + 4 * dirStart);
    ok(await codeOf(() => open(loop)) === 'ccsw.err.damaged', 'a compound file whose chain loops is refused');
    // lies in the topology: rings that never close, a surface that is its own base, pointers to nothing
    const hostile = FX.boxNodes(0.01, 0.02, 0.03);
    for (const n of hostile) { if (n.name === 'FIN') { n.forward = n.i; n.other = n.i; } if (n.name === 'LOOP') n.next = n.i; }
    const h = await codeOf(async () => SW.planPart(await open(FX.part(hostile)), { M }));
    ok(h === 'ccsw.err.nothing' || /^ccsw\.err\./.test(h), `rings that point at themselves end (${h})`);
    const self = FX.boxNodes(0.01, 0.02, 0.03).map((n) => (n.name === 'PLANE' ? { name: 'OFFSET_SURF', i: n.i, surface: n.i, offset: 0.001, sense: '+' } : n));
    ok(await codeOf(async () => SW.planPart(await open(FX.part(self)), { M })) === 'ccsw.err.nothing', 'a surface that is its own base ends');
  }
  {
    // cut off and flipped: every outcome is a result or a coded refusal, in bounded time
    let seed = 417;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const sources = [FX.box(), FX.cylinder(), FX.compound(FX.partStreams(FX.boxNodes(0.01, 0.02, 0.03)))];
    const raws = [FX.transmit(FX.boxNodes(0.01, 0.02, 0.03)), FX.transmit(FX.cylinderNodes(0.005, 0.01))];
    const realOne = path.join(SAMPLES, 'yann-ygn__solidworks-parts/DIN6798A__M8.sldprt');
    if (fs.existsSync(realOne)) {
      const b = fs.readFileSync(realOne);
      sources.push(b);
      const c = CT.openContainer(new Uint8Array(b));
      const stream = (await CT.transmitStreams(await c.read(c.names.find((n) => /-Partition$/.test(n) && !/Ghost/.test(n)))))[0];
      if (stream) raws.push(Buffer.from(stream));
    }
    let bad = 0, runs = 0, slowest = 0, first = '';
    const attempt = async (fn) => {
      runs++;
      const t0 = Date.now();
      try { await fn(); } catch (e) { if (!/^ccsw\.err\./.test(e.code || '')) { bad++; first ||= e.stack; } }
      slowest = Math.max(slowest, Date.now() - t0);
    };
    for (const s of sources) {
      for (let k = 1; k < 24; k++) await attempt(async () => SW.planPart(await open(s.subarray(0, Math.floor(s.length * k / 24))), { M }));
      for (let k = 0; k < 40; k++) {
        const b = Buffer.from(s);
        for (let f = 0; f < 1 + rnd(6); f++) b[rnd(b.length)] ^= 1 << rnd(8);
        await attempt(async () => SW.planPart(await open(b), { M }));
      }
    }
    // flips inside the shape data itself, past the check sums
    for (const [i, raw] of raws.entries()) {
      for (let k = 0; k < (i > 1 ? 40 : 250); k++) {
        const b = Buffer.from(raw);
        for (let f = 0; f < 1 + rnd(4); f++) { const at = 80 + rnd(b.length - 80); b[at] = k % 2 ? b[at] ^ (1 << rnd(8)) : rnd(256); }
        await attempt(async () => { const xt = XT.readTransmit(new Uint8Array(b)); RD.xtBodies(xt, { deadline: Date.now() + 8000 }); });
      }
      for (let k = 1; k < 30; k++) await attempt(async () => XT.readTransmit(new Uint8Array(raw.subarray(0, Math.floor(raw.length * k / 30)))));
    }
    ok(bad === 0 && slowest < 30000, `${runs} cut-off and flipped files and shape streams: each read or refused with a coded error, the slowest ${(slowest / 1000).toFixed(1)} s${bad ? ` (${bad} threw something else, first: ${first.slice(0, 400)})` : ''}`);
  }
}

const le = (x) => { const b = Buffer.alloc(4); b.writeUInt32LE(x >>> 0); return b; };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let pass = 0, fail = 0, skipped = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const skip = (m) => { skipped++; console.log('  skip ' + m); };
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  await runSldprtTests({ ok, section, M, skip });
  console.log(`\nors4-sw: ${pass} passed, ${fail} failed, ${skipped} skipped`);
  process.exit(fail ? 1 : 0);
}
