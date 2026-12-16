#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-post.mjs — PartCraft's post-processor file format (cam-postdef.js, cam-posts-builtin.js, cam-fmt.js):
 *   · the built-in Fanuc, GRBL and LinuxCNC posts, written as text, produce BYTE-IDENTICAL output to the older code
 *     (cam-post.js postLegacy) on hand-made programs and on 600 seeded random programs (tool changes, coolant, arcs,
 *     canned cycles with mixed return planes, repeated points, −0, long and odd names, cylinder and box stock, none);
 *   · the format itself: errors with line numbers, modal words, filters, `set`/`reset`/`do`, an edited post changes
 *     exactly what it says, custom posts through post(), the refusals.
 *   node tools/partcraft-test/test-cam-post.mjs [--verbose]   (or runCamPostTests() from test-cam.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; }

export async function runCamPostTests({ ok, section, near, extra = [] }) {
  const PO = await import(DEV + 'cam-post.js');
  const PD = await import(DEV + 'cam-postdef.js');
  const PB = await import(DEV + 'cam-posts-builtin.js');
  const C = await import(DEV + 'cam.js');
  const KINDS = ['fanuc', 'grbl', 'linuxcnc'];

  // ---- programs
  const tools = [
    { id: 'a', number: 1, kind: 'flat', d: 6, flutes: 3, fluteLen: 20, name: '' },
    { id: 'b', number: 2, kind: 'ball', d: 3.175, flutes: 2, fluteLen: 12.5, name: '' },
    { id: 'c', number: 5, kind: 'drill', d: 14, flutes: 2, fluteLen: 60, angle: 118, name: '' },
    { id: 'd', number: 12, kind: 'bull', d: 8, flutes: 4, fluteLen: 22, cornerR: 1, name: '' },
    { id: 'e', number: 7, kind: 'chamfer', d: 12, flutes: 4, fluteLen: 6, angle: 90, tipD: 0, name: '' },
  ];
  const stockBox = { kind: 'box', min: [0, 0, -20], max: [100, 60, 0], c: null, r: null };
  const stockCyl = { kind: 'cylinder', min: [-25.0004, -25, -41.2], max: [25, 25, 0], c: [0, 0], r: 25 };
  const setup0 = { program: 1001, coolant: 'flood', axis: '+y', origin: 'stock-top-min' };
  const prog = (paths, over = {}) => ({ setup: { ...setup0, ...(over.setup || {}) }, model: { stock: over.stock || stockBox }, paths });
  const path1 = (op, tool, moves, rpm = 12000) => ({ op, tool, speeds: { rpm }, moves });

  // ---- 0.14 MW.476: a two-sided job posts once for each side
  {
    section('Post: a part cut from both sides (0.14 MW.476)');
    const mv = (z) => [{ k: 'rapid', p: [0, 0, 5] }, { k: 'feed', p: [0, 0, z], f: 300 }, { k: 'feed', p: [10, 0, z], f: 600 }];
    const opA = { id: 'oa', name: 'Rough A', type: 'rough3d' }, opB = { id: 'ob', name: 'Rough B', type: 'rough3d', side: 'b' };
    const two = prog([path1(opA, tools[0], mv(-3)), path1(opB, tools[0], mv(-4))], { setup: { sides: { about: 'x', split: null, overlap: 0.5 } } });
    const one = prog([path1(opA, tools[0], mv(-3))]);
    const I = await import(DEV + 'i18n.js');
    I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });   // the comment line is worded through lang
    const outs = PO.postSides(two, { post: 'grbl', name: 'Mouse' });
    ok(outs.length === 2 && outs[0].suffix === '-side-a' && outs[1].suffix === '-side-b', 'two files, named -side-a and -side-b');
    const la = outs[0].text.split('\n'), lb = outs[1].text.split('\n');
    ok(/Z-3/.test(outs[0].text) && !/Z-4/.test(outs[0].text) && /Z-4/.test(outs[1].text) && !/Z-3/.test(outs[1].text), 'each file holds only its own side\'s moves');
    ok(/^\(Side B/.test(lb[0]) && /X/.test(lb[0]) && lb[1] === 'M0', 'side B starts with the turn-over comment and the program stop');
    ok(!/^\(Side B/.test(la[0]), 'side A has no turn-over comment');
    const f = PO.postSides({ ...two }, { post: 'fanuc', name: 'Mouse' })[1].text.split('\n');
    ok(f[0] === '%' && /^\(Side B/.test(f[1]) && f[2] === 'M0', 'a post that opens with % keeps it first');
    const one1 = PO.postSides(one, { post: 'grbl', name: 'Mouse' });
    ok(one1.length === 1 && one1[0].suffix === '' && one1[0].text === PO.post(one, { post: 'grbl', name: 'Mouse' }).text, 'one side: one file, byte for byte what post() gives');
  }
  // ---- 0.15 MW.727: a pattern of the setup
  {
    section('Post: the same part at more places (0.15 MW.727)');
    const PT = await import(DEV + 'cam-pattern.js');
    const mv = () => [{ k: 'rapid', p: [1, 2, 5] }, { k: 'feed', p: [1, 2, -2], f: 300 }, { k: 'arc', p: [11, 2, -2], c: [6, 2], sw: Math.PI, f: 600 }, { k: 'rapid', p: [11, 2, 5] }];
    const drill = [{ k: 'rapid', p: [20, 20, 5] }, { k: 'cycle', kind: 'peck', init: 5, f: 100, holes: [{ at: [20, 20], top: 0, z: -8, r: 2, q: 3, ret: 'init' }] }];
    const src = [path1({ id: 'p', name: 'Pocket', type: 'pocket' }, tools[0], mv()), path1({ id: 'd', name: 'Holes', type: 'drill' }, tools[2], drill, 2000)];
    const places = PT.placesOf(PT.cleanPattern({ nx: 2, ny: 2, dx: 60, dy: 45 }));
    const copy = { id: 'mine', text: PB.postCopy('fanuc', 'mine', 'Mine') };
    for (const kind of ['grbl', 'fanuc', 'linuxcnc', 'heidenhain', 'custom:mine']) {
      const text = (paths) => PO.post(prog(paths), { post: kind, name: 'Part', posts: [copy] }).text;
      const plain = text(src), out = text(PT.placeSections(src, places, 'op'));
      const semi = kind === 'heidenhain';
      const notes = out.split('\n').map((l) => (semi ? l.replace(/^\d+ /, '') : l)).filter((l) => /^[;(] ?Place /.test(l));
      const want = ['1 of 4, X0 Y0', '2 of 4, X60 Y0', '3 of 4, X0 Y45', '4 of 4, X60 Y45'].map((s) => (semi ? '; Place ' + s : '(Place ' + s + ')'));
      ok(notes.join('|') === [...want, ...want].join('|'), `${kind}: each copy under a comment naming its place (${notes.length})`);
      ok(!/Place \d/.test(plain) && text(src) === plain && (() => { const bare = (x) => x.split('\n').filter((l) => !/Place 1 of 1/.test(l)).map((l) => (semi ? l.replace(/^\d+ /, '') : l)).join('\n'); return bare(text(PT.placeSections(src, PT.placesOf(PT.cleanPattern({})), 'op'))) === bare(plain); })(), `${kind}: without a pattern the output has no place lines, and one place is the same moves`);
      if (kind === 'grbl') {
        const g2 = out.split('\n').filter((l) => /^G[23]( |$)/.test(l));
        ok(g2.length === 4 && g2.every((l) => /I5 J0/.test(l)) && g2.map((l) => l.match(/X[\d.]+/)[0]).join() === 'X11,X71,X11,X71', 'grbl: four arcs with the same I J, X shifted by 60: ' + g2[0]);
        ok(/^X20 Y20$/m.test(out) && /^X80$/m.test(out) && /^X20 Y65$/m.test(out) && (out.match(/^X80$/gm) || []).length === 2, 'grbl: the drill points are shifted (unchanged words dropped)');
        ok((out.match(/^M0$/gm) || []).length === 1 && (out.match(/^T\d/gm) || []).length === 2, 'grbl: one tool change for the whole plate');
        const each = text(PT.placeSections(src, places, 'place'));
        ok((each.match(/^M0$/gm) || []).length === 7, 'grbl, each place first: the tools are changed again at every place');
      }
    }
    const absArc = PB.postCopy('grbl', 'abs', 'Abs').replace(/\{arc\.i\}/g, '{arc.cx}').replace(/\{arc\.j\}/g, '{arc.cy}');
    if (/arc\.cx/.test(absArc)) {
      const out = PO.post(prog(PT.placeSections(src, places, 'op')), { post: 'custom:abs', name: 'Part', posts: [{ id: 'abs', text: absArc }] }).text;
      ok(/I66 J2/.test(out) && /I6 J47/.test(out), 'a post writing absolute arc centres gets them shifted too');
    }
  }
  // ---- 0.15 MW.725: a manual G-code step between operations
  {
    section('Post: a manual G-code step (0.15 MW.725)');
    const mv = (z) => [{ k: 'rapid', p: [0, 0, 5] }, { k: 'feed', p: [0, 0, z], f: 300 }, { k: 'feed', p: [10, 0, z], f: 600 }, { k: 'rapid', p: [10, 0, 5] }];
    const opA = { id: 'oa', name: 'Rough', type: 'pocket' }, opB = { id: 'ob', name: 'Finish', type: 'contour' };
    const step = (lines, more = {}) => ({ op: { id: 'm', name: 'Move the clamp', type: 'manual', ...more }, kind: 'manual', lines, moves: [], warnings: [] });
    const A = path1(opA, tools[0], mv(-2)), B = path1(opB, tools[0], mv(-2)), B2 = path1(opB, tools[1], mv(-2));
    const run = (paths, kind, posts) => PO.post(prog(paths), { post: kind, name: 'Part', posts }).text.split('\n');
    const copy = { id: 'mine', text: PB.postCopy('fanuc', 'mine', 'Mine') };
    for (const kind of ['grbl', 'fanuc', 'linuxcnc', 'heidenhain', 'custom:mine']) {
      const semi = kind === 'heidenhain', fanucLike = kind === 'fanuc' || kind === 'custom:mine';
      const lines = run([A, step(['M0', 'G4 P1.50  ; wait {name}']), B], kind, [copy]);
      const bare = (l) => (semi ? l.replace(/^\d+ /, '') : l);
      const at = lines.findIndex((l) => bare(l) === (semi ? '; Move the clamp' : '(Move the clamp)'));
      ok(at > 0 && bare(lines[at + 1]) === 'M0' && bare(lines[at + 2]) === 'G4 P1.50  ; wait {name}', `${kind}: the name as a comment in the post's style, then the lines as typed`);
      const after = lines.slice(at + 3).join('\n');
      ok(lines.slice(0, at).join('\n').includes(semi ? '; Rough' : '(Rough') && after.includes(semi ? '; Finish' : '(Finish'), `${kind}: between the two operations`);
      if (semi) ok(/TOOL CALL 1 Z S12000/.test(after) && /\bM3\b/.test(after) && /X\+10/.test(after) && /F300/.test(after) && /F600/.test(after) && /\bM8\b/.test(after), 'heidenhain: tool call, spindle, coolant, positions and feeds again');
      else ok(/\bT1\b/.test(after) && /S12000 M3/.test(after) && /\bM8\b/.test(after) && /G54/.test(after) && /G90/.test(after) && /F300\.?/.test(after) && /F600\.?/.test(after) && (!fanucLike || /G43 Z5\. H1/.test(after)), `${kind}: units and work offset, tool, spindle, coolant and feeds again`);
      ok(!/\bM0\b/.test(after), `${kind}: the same tool is still in: no second stop to change it`);
      ok(run([A, step(['M0'], { suppressed: true }), B].map((p) => (p.op.suppressed ? { op: p.op, suppressed: true, moves: [] } : p)), kind, [copy]).join('\n') === run([A, B], kind, [copy]).join('\n'), `${kind}: a suppressed step: the file is the same as with none`);
      // first and last in the list: inside the program
      const first = run([step(['M0']), A], kind, [copy]), last = run([A, step(['G4 P9'])], kind, [copy]);
      const head = first.findIndex((l) => /Move the clamp/.test(l)), tail = last.findIndex((l) => /G4 P9/.test(l));
      const open = first.findIndex((l) => semi ? /BEGIN PGM/.test(l) : /G90/.test(l)), end = last.findIndex((l) => /\bM30\b|\bM2\b|END PGM/.test(l));
      ok(open >= 0 && head > open && tail >= 0 && end > tail && last.slice(tail).some((l) => /\bM9\b/.test(l)), `${kind}: first comes after the program start, last before the end (coolant still switched off there)`);
    }
    const g = run([A, step(['M0']), B2], 'grbl');
    const gAt = g.indexOf('(Move the clamp)');
    ok(g.slice(gAt + 2).includes('M0') && g.slice(gAt + 2).includes('M5') && g.slice(gAt + 2).includes('T2'), 'grbl: another tool after the step still gets its stop to change it');
    ok(/G0 X0 Y0/.test(run([A, step(['G0 X0 Y0']), B], 'grbl').join('\n')), 'a motion line is written as typed');
    ok(run([step(['M0'])], 'grbl').includes('M0'), 'a program of a manual step alone posts');
    const sided = PO.postSides(prog([A, step(['G4 P7'], { side: 'b' }), path1({ ...opB, side: 'b' }, tools[0], mv(-4))], { setup: { sides: { about: 'x', split: null, overlap: 0.5 } } }), { post: 'grbl', name: 'Two' });
    ok(sided.length === 2 && !/G4 P7/.test(sided[0].text) && /\(Move the clamp\)\nG4 P7\n/.test(sided[1].text), 'two sides: the step stays in its own side\'s file');
    ok(PO.postLegacy(prog([A, step(['M0']), B]), { post: 'grbl' }).text === PO.postLegacy(prog([A, B]), { post: 'grbl' }).text, 'the reference writer passes over it');
  }
  const cycle = (kind, init, f, holes) => ({ k: 'cycle', kind, init, f, holes });
  const hole = (x, y, z, r, q, ret = 'init') => ({ at: [x, y], top: 0, z, r, q, ret });
  const hand = [
    prog([]),
    prog([path1({ id: 'o1', name: 'Face', type: 'face' }, tools[0], [{ k: 'rapid', p: [0, 0, 10] }, { k: 'feed', p: [0, 0, -1], f: 300 }, { k: 'feed', p: [50, 0, -1], f: 900 }, { k: 'arc', p: [60, 10, -1], c: [50, 10], sw: Math.PI / 2, f: 900 }, { k: 'rapid', p: [60, 10, 10] }])]),
    prog([
      path1({ id: 'o1', name: 'Pocket (rough) ⌀6 °', type: 'pocket' }, tools[0], [{ k: 'rapid', p: [5, 5, 10] }, { k: 'feed', p: [5, 5, -2], f: 200 }, { k: 'arc', p: [5, 5, -3], c: [10, 5], sw: -Math.PI, f: 400 }, { k: 'rapid', p: [5, 5, 10] }]),
      path1({ id: 'o2', name: 'Drill', type: 'drill' }, tools[2], [{ k: 'rapid', p: [10, 10, 12] }, cycle('peck', 12, 150, [hole(10, 10, -22, 2, 3, 'r'), hole(30, 10, -22, 2, 3, 'r'), hole(50, 10, -18, 4, 3, 'init'), hole(70, 10, -18, 4, 2, 'init')])], 3000),
      path1({ id: 'o3', name: 'Chip' }, tools[2], [{ k: 'rapid', p: [10, 30, 12] }, cycle('chipbreak', 12, 150, [hole(10, 30, -10, 2, 1.5)]), cycle('drill', 12, 150, [hole(20, 30, -10, 2, 0)]), { k: 'rapid', p: [20, 30, 12] }], 3000),
      path1({ id: 'o4', name: 'Chamfer', type: 'chamfer' }, tools[4], [{ k: 'rapid', p: [0, 0, 5] }, { k: 'feed', p: [0, 0, -0.0002], f: 100 }, { k: 'feed', p: [0, 0, -0.0002], f: 250 }, { k: 'feed', p: [1, 1, -0.5], f: 250 }], 6000),
    ], { setup: { coolant: 'mist', program: 7 }, stock: stockCyl }),
    prog([path1({ id: 'o1', name: 'Only', type: 'contour' }, tools[3], [{ k: 'rapid', p: [1, 2, 3] }, { k: 'feed', p: [4, 5, 6], f: 100 }])], { setup: { coolant: 'off' } }),
  ];
  // ---- 0.14 MW.308: an open contour (a line, a corner arc, a line, one pass per level) and a steady ramp (one spiral, one flat turn)
  {
    section('Posts: open contour and steady ramp (0.14 MW.308)');
    const R = 3;
    const openMoves = [{ k: 'rapid', p: [10, 5, 10] }, { k: 'rapid', p: [10, 5, 1] }, { k: 'feed', p: [10, 5, -3], f: 300 }, { k: 'feed', p: [112, 5, -3], f: 900 }, { k: 'arc', p: [125, 18, -3], c: [112, 18], sw: Math.PI / 2, f: 900 }, { k: 'feed', p: [125, 72, -3], f: 900 },
      { k: 'rapid', p: [125, 72, 5] }, { k: 'rapid', p: [10, 5, 5] }, { k: 'feed', p: [10, 5, -6], f: 300 }, { k: 'feed', p: [112, 5, -6], f: 900 }, { k: 'arc', p: [125, 18, -6], c: [112, 18], sw: Math.PI / 2, f: 900 }, { k: 'feed', p: [125, 72, -6], f: 900 }, { k: 'rapid', p: [125, 72, 10] }];
    const steady = [{ k: 'rapid', p: [20, 20, 10] }, { k: 'rapid', p: [20, 20, 1] }, { k: 'feed', p: [20, 20, 0], f: 300 }, { k: 'arc', p: [40, 20, -1], c: [30, 20], sw: -Math.PI, f: 600 }, { k: 'arc', p: [20, 20, -2], c: [30, 20], sw: -Math.PI, f: 600 }, { k: 'arc', p: [40, 20, -3], c: [30, 20], sw: -Math.PI, f: 600 }, { k: 'arc', p: [20, 20, -4], c: [30, 20], sw: -Math.PI, f: 600 },
      { k: 'arc', p: [40, 20, -4], c: [30, 20], sw: -Math.PI, f: 900 }, { k: 'arc', p: [20, 20, -4], c: [30, 20], sw: -Math.PI, f: 900 }, { k: 'rapid', p: [20, 20, 10] }];
    const cases = [['open contour', openMoves], ['steady ramp', steady]];
    for (const [label, moves] of cases) {
      const pg = prog([path1({ id: 'o1', name: label, type: 'contour' }, tools[0], moves)]);
      for (const k of ['grbl', 'fanuc']) {
        const t1 = PO.post(pg, { post: k, name: label }).text, t0 = PO.postLegacy(pg, { post: k, name: label }).text;
        ok(t1 === t0, `${label}, ${k}: the post writes it exactly as before (ordinary moves and arcs, no new words)`);
        ok(!/G4[12]/.test(t1), `${label}, ${k}: no cutter compensation words (G41, G42 are not written)`);
      }
    }
    const g = PO.post(prog([path1({ id: 'o1', name: 'steady', type: 'contour' }, tools[0], steady)]), { post: 'grbl', name: 'steady' }).text.split('\n');
    const zs = g.filter((l) => /^G[23] /.test(l)).map((l) => +(l.match(/Z(-?[\d.]+)/) || [])[1]);
    ok(zs.length === 6 && zs.slice(1, 4).every((z, i) => z < zs[i]) && Number.isNaN(zs[4]) && Number.isNaN(zs[5]), 'steady ramp, grbl text: Z falls on each half turn, then two flat half turns at the bottom with no Z word (' + zs.join(', ') + ')');
    void R;
  }
  // ---- random programs
  function random(seed) {
    const r = rng(seed);
    const pick = (a) => a[Math.floor(r() * a.length)];
    const val = () => pick([0, 0, 1, -1, 5, 10, 12.5, -3.3333, 7.12345, -0.0002, 0.0004, 100, 25.4, -20, 0.0006]) + (r() < 0.2 ? r() * 2 : 0);
    const names = ['Face', 'Pocket (rough)', 'Contour ⌀6 outside', 'Drill ° holes', 'A very long operation name that goes on and on and on and on and on and on and on and on and on and on and on and on and on and on', 'éè café', 'Adaptive - 1'];
    const types = ['face', 'pocket', 'adaptive', 'contour', 'drill', 'chamfer', undefined];
    const paths = [];
    const np = Math.floor(r() * 6);
    let tool = pick(tools);
    for (let i = 0; i < np; i++) {
      if (r() < 0.55) tool = pick(tools);
      let p = [val(), val(), val()];
      const moves = [{ k: 'rapid', p: p.slice() }];
      const nm = Math.floor(r() * 14);
      for (let j = 0; j < nm; j++) {
        const t = r();
        const nextP = () => { const n = p.slice(); const k = Math.floor(r() * 4); if (k === 0) return n; if (k === 1) n[2] = val(); else if (k === 2) { n[0] = val(); n[1] = val(); } else return [val(), val(), val()]; return n; };
        if (t < 0.25) { p = nextP(); moves.push({ k: 'rapid', p: p.slice() }); }
        else if (t < 0.55) { p = nextP(); moves.push({ k: 'feed', p: p.slice(), f: pick([100, 100, 250, 250.5, 1200, 33.3333]) }); }
        else if (t < 0.8) { const e = [val(), val(), r() < 0.5 ? p[2] : val()]; moves.push({ k: 'arc', p: e, c: [val(), val()], sw: (r() < 0.5 ? -1 : 1) * (0.1 + r() * 3), f: pick([100, 250, 1200]) }); p = e; }
        else {
          const kind = pick(['drill', 'peck', 'chipbreak']);
          const nh = 1 + Math.floor(r() * 4);
          const hs = [];
          let z = pick([-10, -22, -15.5]), rr = pick([2, 3, 5]), qq = pick([0, 1.5, 3]);
          for (let h = 0; h < nh; h++) {
            if (r() < 0.4) z = pick([-10, -22, -15.5, -9.9996]);
            if (r() < 0.4) rr = pick([2, 3, 5]);
            if (r() < 0.4) qq = pick([0, 1.5, 3]);
            hs.push(hole(val(), val(), z, rr, qq, pick(['r', 'init'])));
          }
          moves.push(cycle(kind, pick([10, 12, 15]), pick([150, 90.5]), hs));
          p = [hs[hs.length - 1].at[0], hs[hs.length - 1].at[1], 10];
        }
      }
      paths.push(path1({ id: 'o' + i, name: pick(names), type: pick(types) }, tool, moves, pick([12000, 12000, 3000, 24000])));
    }
    if (r() < 0.1) paths.push({ op: { id: 'x', name: 'Empty' }, tool, speeds: { rpm: 1 }, moves: [] });
    return prog(paths, { setup: { program: 1 + Math.floor(r() * 9999), coolant: pick(['flood', 'mist', 'off']), axis: pick(['+y', '+z']), origin: pick(Object.keys(C.ORIGINS)) }, stock: pick([stockBox, stockCyl]) });
  }

  // ===================================================================================
  section('CAM modules: no import cycles');
  {
    // the compute worker's module loader refuses a cycle ("Import cycle at cam.js"): found in the browser, so guarded here
    const graph = {};
    const load = (f) => {
      if (graph[f] || !fs.existsSync(DEV + f)) return;
      const src = fs.readFileSync(DEV + f, 'utf8');
      graph[f] = [...src.matchAll(/^(?:import|export)[^'"\n]*from\s+'\.\/([^']+)'/gm), ...src.matchAll(/^import\s+'\.\/([^']+)'/gm)].map((m) => m[1]);
      graph[f].forEach(load);
    };
    load('cam-worker.js'); load('ws-manufacture.js'); load('cam-post.js'); load('cam-post-editor.js'); load('cam-finish.js');
    const state = {};
    let cycle = null;
    const dfs = (n, stack) => {
      if (cycle) return;
      if (state[n] === 1) { cycle = [...stack.slice(stack.indexOf(n)), n]; return; }
      if (state[n] === 2) return;
      state[n] = 1;
      for (const d of graph[n] || []) if (graph[d]) dfs(d, [...stack, n]);
      state[n] = 2;
    };
    for (const n of Object.keys(graph)) dfs(n, []);
    ok(!cycle && Object.keys(graph).length > 20, `${Object.keys(graph).length} modules reached from the worker, the workspace, the posts and the finishing: no import cycle` + (cycle ? ' — ' + cycle.join(' → ') : ''));
  }

  // ===================================================================================
  section('CAM posts: the three built-ins written as text = the older code, byte for byte');
  {
    for (const k of KINDS) {
      const d = PD.parsePost(PB.BUILTIN_POSTS[k]);
      ok(d.id === k && d.ext === PO.EXT[k], `${k}: the file parses (id ${d.id}, extension ${d.ext}, ${Object.keys(d.events).length} events)`);
    }
    let bad = '', n = 0;
    const all = [...hand, ...extra.map((e) => e.program)];
    for (let s = 1; s <= 600; s++) all.push(random(s));
    for (const [i, pg] of all.entries()) {
      for (const k of KINDS) {
        n++;
        for (const name of ['Part', 'Bracket (rev B) ⌀ ° v2 with a long name that is cut']) {
          const a = PO.postLegacy(pg, { post: k, name }), b = PO.post(pg, { post: k, name });
          if (a.text !== b.text || a.ext !== b.ext || a.post !== b.post) {
            if (!bad) {
              const la = a.text.split('\n'), lb = b.text.split('\n');
              const at = la.findIndex((l, j) => l !== lb[j]);
              bad = `program ${i} ${k}: line ${at + 1}: legacy "${la[at]}" vs text "${lb[at]}"`;
            }
          }
        }
      }
    }
    ok(!bad, `${all.length} programs × 3 posts × 2 names (${n * 2} outputs): identical text, extension and id` + (bad ? ' — ' + bad : ''));
    const withCycles = all.filter((p) => p.paths.some((q) => q.moves.some((m) => m.k === 'cycle'))).length;
    const withArcs = all.filter((p) => p.paths.some((q) => q.moves.some((m) => m.k === 'arc'))).length;
    ok(withCycles > 100 && withArcs > 100, `the set exercises canned cycles (${withCycles} programs) and arcs (${withArcs})`);
    for (const e of extra) for (const k of KINDS) ok(PO.postLegacy(e.program, { post: k, name: e.name }).text === PO.post(e.program, { post: k, name: e.name }).text, `${e.name} (${e.label || 'from the CAM tests'}), ${k}: identical`);
    ok(PO.post(hand[1], { post: 'grbl' }).text === PO.postLegacy(hand[1], { post: 'grbl' }).text && !PO.post(hand[1], { post: 'grbl' }).text.includes('N10'), 'post() is the text posts now');
  }

  // ===================================================================================
  section('CAM posts: the format');
  {
    const err = (text) => { try { PD.parsePost(text); return null; } catch (e) { return e; } };
    const base = 'post t\n';
    let e = err('name x\n');
    ok(e && e.line === 1 && e.key === 'cam.post.err.no_id', 'a post without an id is refused');
    e = err(base + 'on nowhere\nend\n');
    ok(e && e.line === 2 && e.key === 'cam.post.err.unknown_event', 'unknown event refused, naming the line (2)');
    e = err(base + 'on start\n  emit G1 X{nothing.here}\nend\n');
    ok(e === null, 'a name that is not a variable is plain text');
    e = err(base + 'on start\n  emit X{tool.numbr}\nend\n');
    ok(e && e.line === 3 && e.key === 'cam.post.err.unknown_var', 'a misspelt variable in a known namespace is refused (line 3)');
    e = err(base + 'on start\n  if cool\n    emit M9\nend\n');
    ok(e && e.key === 'cam.post.err.unclosed_block', 'a block left open is refused');
    e = err(base + 'on start\n  end\nend\nend\n');
    ok(e && e.key === 'cam.post.err.end', 'an extra end is refused');
    e = err(base + 'on start\n  emit {name|shout}\nend\n');
    ok(e && e.key === 'cam.post.err.unknown_filter', 'unknown filter refused');
    e = err(base + 'on start\n  emit {name\nend\n');
    ok(e && e.key === 'cam.post.err.unclosed', 'unclosed { refused');
    e = err(base + 'on start\n  emit G1!\nend\n');
    ok(e && e.key === 'cam.post.err.force_alone', '! without ~ refused');
    e = err(base + 'modal motion G0 G1\non start\n  emit G9~\nend\n');
    ok(e && e.key === 'cam.post.err.not_in_group', 'a modal literal that is in no group is refused');
    e = err(base + 'on start\n  frobnicate\nend\n');
    ok(e && e.key === 'cam.post.err.unknown_statement', 'unknown statement refused');
    e = err(base + 'on start\nend\non start\nend\n');
    ok(e && e.key === 'cam.post.err.twice', 'the same event twice refused');
    e = err(base + 'line-numbers lots\n');
    ok(e && e.key === 'cam.post.err.line_numbers', 'bad line-numbers refused');
    e = err('post bad id\n');
    ok(e && e.key === 'cam.post.err.id', 'a post id with a space refused');
    e = err(base + 'on start\n  for t in lathe\n  end\nend\n');
    ok(e && e.key === 'cam.post.err.for', 'for only walks tools');
    e = err('// a comment\n\npost ok\n// another\non start\n  // inside\nend\n');
    ok(e === null, 'blank lines and // lines are ignored');
  }
  {
    // an edited post changes exactly what it says
    const pg = hand[2];
    const base = PB.BUILTIN_POSTS.fanuc;
    const edit = (from, to) => { if (!base.includes(from)) throw new Error('test: no ' + from); return base.replace(from, to); };
    const run = (text, p = pg) => PO.post(p, { post: 'custom:x', posts: [{ id: 'x', text }], name: 'Edit' }).text;
    const ref = PO.post(pg, { post: 'fanuc', name: 'Edit' }).text;
    ok(run(base) === ref, 'a copy of the Fanuc post as a custom post gives the same program');
    const t5 = run(edit('line-numbers 10', 'line-numbers 5'));
    ok(/^N5 /m.test(t5) && /^N10 /m.test(t5) && !/^N\d*[1-9]7 /m.test(t5) && t5.split('\n').filter((l) => /^N\d+ /.test(l)).every((l, i) => l.startsWith('N' + (i + 1) * 5 + ' ')), 'line-numbers 5: N5, N10, N15 … with no gaps');
    const off = run(edit('line-numbers 10', 'line-numbers off'));
    ok(!/^N\d/m.test(off) && off.split('\n').length === ref.split('\n').length, 'line-numbers off: the same lines, none numbered');
    ok(run(edit('decimal-point yes', 'decimal-point no')).includes('G28 G91 Z0.') && !/X\d+\.(\s|$)/.test(run(edit('decimal-point yes', 'decimal-point no'))), 'decimal-point no drops the point from numbers, not from a literal word');
    ok(run(edit('emit M30', 'emit M02')).includes('M02\n') && !run(edit('emit M30', 'emit M02')).includes('M30'), 'M30 → M02 in the end event');
    ok(run(edit('  raw %\n  raw O', '  comment my header\n  raw O')).split('\n')[0] === '(my header)', 'a comment line replaces the % line; comments get brackets');
    const noG43 = run(edit('emit G0~! G43 Z{first.z}~! H{tool.number}', 'emit G0~! Z{first.z}~!'));
    ok(!/G43|\bH\d/.test(noG43), 'the tool length offset taken out of the approach event is gone everywhere');
    const abs = run(base.replace('I{arc.i} J{arc.j}', 'I{arc.cx} J{arc.cy}'));
    ok(/Z-3\. I10\. J5\./.test(abs), 'arc.cx / arc.cy give the centre in work coordinates (absolute I J)');
    ok(/ I5\. J0\./.test(ref) && /X5\. Y5\. Z-3\. I5\. J0\./.test(ref), 'arc.i / arc.j give the centre from the start point as written (5, 0 here)');
  }
  {
    // modal words, forced words, reset, set, do, filters, conditions
    const mk = (body, head = '') => `post m\n${head}\non start\n${body}\nend\n`;
    const out = (text) => PD.renderPost(PD.parsePost(text), hand[0]).text;
    ok(out(mk('  emit G1~ G1~\n  emit G1~\n  emit G1~!\n  emit G2\n  emit G2~', 'modal motion G0 G1 G2')) === 'G1\nG1\nG2\nG2\n', 'modal group: written once (a second G1~ in the same line too), forced again with !, plain words always written and not remembered');
    ok(out(mk('  set a 3\n  emit X{a}~ X{a}~\n  emit X{a}~\n  set a 4\n  emit X{a}~\n  reset X\n  emit X{a}~', '')) === 'X3\nX4\nX4\n', 'letter+number modal: written when it changes; reset X forgets it');
    ok(out(mk('  set a 3.00049\n  emit X{a}~\n  set a 3.0004\n  emit X{a}~\n  set a 3.0006\n  emit X{a}~')) === 'X3\nX3.001\n', 'modal numbers compare at 1 µm');
    ok(out(mk('  word A\n  word B C\n  emit D\n  emit\n  emit')) === 'A B C D\n', 'word collects, emit ends the line; an empty emit writes nothing');
    ok(out(mk('  emit {none} X{name} {none}')) === 'XPart\n', 'empty words are left out');
    ok(out(mk('  set a yes\n  if a and not none\n    emit A\n  else\n    emit B\n  end\n  if a == yes\n    emit C\n  end\n  if zz??none == zz\n    emit D\n  end\n  if none??qq != qq\n    emit E\n  end')) === 'A\nC\nD\n', 'conditions: and / not / == / != / ?? (a name that is not a variable is text)');
    ok(out(mk('  set n 0\n  if n == 0\n    emit Z\n  end\n  if n != 0.0004\n    emit Y\n  end\n  if n != 0.0006\n    emit X\n  end')) === 'Z\nX\n', 'numbers compare at 1 µm in conditions');
    ok(out(mk('  raw {name|upper|cut:3}-{program|pad:6}-{name|lower}-{program|int}')) === 'PAR-001001-part-1001\n', 'filters: upper cut pad lower int');
    ok(out(mk('  comment a (b) é {stock.sx}')) === '(a b 100)\n', 'comment: brackets and non-ASCII removed, numbers without a point');
    ok(out(mk('  emit {stock.sx} {stock.minz}', 'decimal-point yes')) === '100. -20.\n', 'decimal-point yes: numbers carry the point in emit');
    ok(out(mk('  for tool in tools\n    emit {tool.number}\n  end')) === '\n', 'for tool in tools: nothing when no tool is used');
    ok(out(mk('  emit T1', 'line-numbers 100')) === 'N100 T1\n', 'line numbers step by the number given');
    ok(out(mk('  raw hello', 'line-numbers 100')) === 'hello\n', 'raw has no line number');
    let rec = null;
    try { PD.renderPost(PD.parsePost('post r\non rapid\n  do rapid 1 2 3\nend\n'), hand[1]); } catch (e) { rec = e.message; }
    ok(rec, 'an event that runs itself (do rapid inside on rapid) stops with a message, not a stack overflow');
    const withTools = PD.renderPost(PD.parsePost(mk('  for tool in tools\n    comment T{tool.number} {tool.desc} {tool.flutes} {tool.fluteLen}\n  end')), hand[2]).text;
    ok(withTools === '(T1 D6 flat end mill 3 20)\n(T5 D14 drill 118 deg 2 60)\n(T7 D12 chamfer mill 90 deg 4 6)\n', 'tool variables inside for: number, description, flutes, flute length');
  }
  {
    // a refused or missing post
    let m = null;
    try { PO.post(hand[0], { post: 'custom:nope', posts: [] }); } catch (e) { m = e.message; }
    ok(m, 'a custom post that is not in the study is refused');
    m = null;
    try { PO.post(hand[0], { post: 'mach3' }); } catch (e) { m = e.message; }
    ok(m, 'an unknown post is refused');
    // the read of a study keeps custom posts and refuses bad ones
    const st = C.newStudy();
    st.posts = [{ id: 'mine', text: PB.BUILTIN_POSTS.grbl.replace('post grbl', 'post mine') }];
    st.setup.machine.post = 'custom:mine';
    const back = C.readStudy(JSON.parse(JSON.stringify(st)));
    ok(back.posts.length === 1 && back.posts[0].id === 'mine' && back.setup.machine.post === 'custom:mine', 'a study keeps its own posts and the chosen custom post');
    const bad = (fn) => { const x = JSON.parse(JSON.stringify(st)); fn(x); try { C.readStudy(x); return false; } catch { return true; } };
    ok(bad((x) => { x.posts[0].text = 'name only\n'; }) && bad((x) => { x.posts[0].id = 'a b'; }) && bad((x) => { x.setup.machine.post = 'custom:other'; }) && bad((x) => { x.posts.push(x.posts[0]); }) && bad((x) => { x.posts[0].text = 'x'.repeat(70000); }), 'a study with a post that does not parse, a bad id, a missing chosen post, the same id twice or a huge text is refused');
    const old = C.newStudy(); delete old.posts;
    ok(C.readStudy(JSON.parse(JSON.stringify(old))).posts.length === 0, 'a study from before custom posts reads with none');
  }

  // ---- 0.14 MW.428: the conversational post, its format words, and the machine that picks the post
  section('CAM posts: conversational post, format words, machine picks the post');
  {
    const M = await import(DEV + 'cam-machines.js');
    const sample = PB.samplePostProgram();
    const H = (pg, o = {}) => PO.post(pg, { post: 'heidenhain', name: 'Test part', ...o });
    const EXPECT = [
      '0 BEGIN PGM TEST_PART MM', '1 BLK FORM 0.1 Z X+0 Y+0 Z-15', '2 BLK FORM 0.2 X+60 Y+40 Z+0',
      '3 ; Generated by PartCraft, lab build - verify before running', '4 ; Program 1001: Test part', '5 ; T1 D6 flat end mill flutes 3', '6 ; T5 D5 drill 118 deg flutes 2',
      '7 ; Pocket 1 - pocket', '8 TOOL CALL 1 Z S12000', '9 M3', '10 L Z+10 R0 FMAX', '11 L X+10 Y+10 R0 FMAX', '12 M8', '13 L Z-3 R0 F300', '14 L X+40 R0 F900',
      '15 CC X+40 Y+20', '16 C X+50 Y+20 DR+ R0', '17 L Z+10 R0 FMAX', '18 ; Drill 1 - drill', '19 M9', '20 M5', '21 TOOL CALL 5 Z S3000', '22 M3', '23 L Z+10 R0 FMAX',
      '24 L X+15 Y+30 R0 FMAX', '25 M8', '26 CYCL DEF 203 UNIVERSAL DRILLING', '27 Q200=2 ;SET-UP CLEARANCE', '28 Q201=-12 ;DEPTH', '29 Q206=120 ;FEED RATE FOR PLUNGING',
      '30 Q202=4 ;PLUNGING DEPTH', '31 Q210=0 ;DWELL TIME AT TOP', '32 Q203=+0 ;SURFACE COORDINATE', '33 Q204=2 ;2ND SET-UP CLEARANCE', '34 Q212=0 ;DECREMENT',
      '35 Q213=1 ;BREAKS BEFORE RETRACTING', '36 Q205=0 ;MIN. PLUNGING DEPTH', '37 Q211=0 ;DWELL TIME AT DEPTH', '38 Q208=0 ;RETRACTION FEED RATE', '39 Q256=0.254 ;DIST. FOR CHIP BRKNG',
      '40 L X+15 Y+30 R0 FMAX M99', '41 L X+30 Y+30 R0 FMAX M99', '42 M9', '43 M5', '44 M30', '45 END PGM TEST_PART MM', ''].join('\n');
    const out = H(sample);
    ok(out.text === EXPECT && out.ext === 'h' && out.post === 'heidenhain', 'the conversational post writes the sample program exactly (fixed text)');
    const lines = out.text.trimEnd().split('\n');
    ok(lines.every((l, i) => l.startsWith(i + ' ')), 'the line counter starts at 0, steps by 1, has no letter and counts every line');
    // the built-ins still write what the older code wrote (the byte-for-byte section above is the full check); the sample once more
    for (const k of KINDS) ok(PO.post(sample, { post: k, name: 'Test part' }).text === PO.postLegacy(sample, { post: k, name: 'Test part' }).text, `${k}: the sample program is unchanged by the new format words`);
    // signed numbers, decimals per word, ident
    const T = (body, over = {}) => PO.post(over.program || sample, { post: 'custom:x', posts: [{ id: 'x', text: 'post x\n' + (over.head || '') + 'on start\n' + body + '\nend\n' }] }).text.trim();
    ok(T('  raw {stock.maxx|sign} {stock.minz|sign} {stock.minx|sign}') === '+60 -15 +0', 'sign: +60, -15 and +0 (never -0)');
    ok(T('  raw {stock.sx|dec:0} {program|dec:2}') === '60 1001', 'dec:0 is a whole number; a text number takes it too');
    ok(T('  raw X{stock.maxx|sign|dec:2} {stock.d|sign}') === 'X+60', 'sign and dec together; an empty value stays empty');
    const odd = { ...sample, model: { stock: { kind: 'box', min: [-1.23456, 0, 0], max: [10.5, 2, 3], c: null, r: null } } };
    ok(T('  raw {stock.minx|sign|dec:4} {stock.maxx|sign} {stock.miny|sign|dec:1}', { program: odd }) === '-1.2346 +10.5 +0', 'dec:4 keeps four decimals, sign on 10.5, +0 for zero');
    ok(PO.post(sample, { post: 'custom:x', name: 'my part-1/x', posts: [{ id: 'x', text: 'post x\non start\n  raw {name|ident|upper}\nend\n' }] }).text.trim() === 'MY_PART_1_X', 'ident turns every other character into _');
    let e = err2('post t\nline-numbers 1 from x\n'); ok(e && e.key === 'cam.post.err.line_numbers', 'line-numbers with a bad option is refused');
    e = err2('post t\nhelical-arcs maybe\n'); ok(e && e.key === 'cam.post.err.helical', 'helical-arcs takes lines or arcs');
    e = err2('post t\non start\n  raw {stock.sx|dec:9}\nend\n'); ok(e && e.key === 'cam.post.err.filter_arg', 'dec takes 0 to 6');
    function err2(t) { try { PD.parsePost(t); return null; } catch (x) { return x; } }
    // a numbered post from 5 counts only emit lines unless `all`
    const cnt = PO.post(sample, { post: 'custom:x', posts: [{ id: 'x', text: 'post x\nline-numbers 5 from 100 bare\non start\n  raw A\n  emit B\n  emit C\nend\n' }] }).text.trim().split('\n');
    ok(cnt.join('|') === 'A|100 B|105 C', 'line-numbers N from M bare: counts emit lines from M, no letter, raw lines not counted without all');
    // arcs: CW, CCW and a full circle
    const tool = sample.paths[0].tool;
    const arcProg = (m) => ({ setup: sample.setup, model: sample.model, paths: [{ op: { id: 'a', name: 'A', type: 'contour' }, tool, speeds: { rpm: 8000 }, moves: [{ k: 'rapid', p: [10, 10, 5] }, { k: 'feed', p: [10, 10, -2], f: 200 }, m] }] });
    const arcLines = (m) => H(arcProg(m)).text.split('\n').filter((l) => / (CC|C) /.test(l)).map((l) => l.replace(/^\d+ /, ''));
    ok(arcLines({ k: 'arc', p: [20, 20, -2], c: [20, 10], sw: Math.PI / 2, f: 200 }).join('|') === 'CC X+20 Y+10|C X+20 Y+20 DR+ R0', 'a counter-clockwise arc: CC then C with DR+');
    ok(arcLines({ k: 'arc', p: [20, 0, -2], c: [20, 10], sw: -Math.PI / 2, f: 200 }).join('|') === 'CC X+20 Y+10|C X+20 Y+0 DR- R0', 'a clockwise arc: CC then C with DR-');
    ok(arcLines({ k: 'arc', p: [10, 10, -2], c: [20, 10], sw: -2 * Math.PI, f: 200 }).join('|') === 'CC X+20 Y+10|C X+10 Y+10 DR- R0', 'a full circle: end equals start, direction kept');
    const hel = H(arcProg({ k: 'arc', p: [20, 20, -3], c: [20, 10], sw: Math.PI / 2, f: 200 })).text;
    ok(!/ CC /.test(hel) && (hel.match(/ L X/g) || []).length > 3, 'an arc that also changes Z is written as short lines (helical-arcs lines)');
    // drilling
    const drillProg = (kind, holes) => ({ setup: sample.setup, model: sample.model, paths: [{ op: { id: 'b', name: 'D', type: 'drill' }, tool: sample.paths[1].tool, speeds: { rpm: 3000 }, moves: [{ k: 'rapid', p: [15, 30, 10] }, { k: 'cycle', kind, init: 10, f: 120, holes }] }] });
    const hl = (x, y, q = 0, z = -12) => ({ at: [x, y], top: 0, z, r: 2, q, ret: 'r' });
    const d4 = H(drillProg('drill', [hl(5, 5), hl(15, 5), hl(15, 15), hl(5, 15)])).text.split('\n');
    ok(d4.filter((l) => /CYCL DEF 200 DRILLING/.test(l)).length === 1 && d4.filter((l) => / M99$/.test(l)).length === 4, 'four holes: one CYCL DEF 200 and four positions with M99');
    ok(d4.some((l) => /Q201=-12 ;DEPTH/.test(l)) && d4.some((l) => /Q202=12 ;PLUNGING DEPTH/.test(l)) && d4.some((l) => /Q206=120 /.test(l)), 'cycle 200 carries depth (from the top face), step = depth and the plunge feed');
    ok(H(drillProg('chipbreak', [hl(5, 5, 3)])).text.includes('CYCL DEF 203') && H(drillProg('chipbreak', [hl(5, 5, 3)])).text.includes('Q213=0'), 'chip-breaking is cycle 203 with no full retract between plunges');
    const two = H(drillProg('peck', [hl(5, 5, 3, -12), hl(15, 5, 3, -8)])).text.split('\n');
    ok(two.filter((l) => /CYCL DEF 203/.test(l)).length === 2, 'a hole of another depth gets its own cycle definition');
    const topped = drillProg('drill', [{ at: [5, 5], top: -5, z: -12, r: -3, q: 0, ret: 'r' }]);
    ok(/Q203=-5 ;SURFACE/.test(H(topped).text) && /Q201=-7 ;DEPTH/.test(H(topped).text) && /Q200=2 ;SET/.test(H(topped).text), 'depth and clearance are measured from the hole top, the top itself is written signed');
    // 0.15 MW.742: the wait at the bottom, in each built-in post's own form
    const dp = (kind, extra) => ({ setup: sample.setup, model: sample.model, paths: [{ op: { id: 'b', name: 'D', type: 'drill' }, tool: sample.paths[1].tool, speeds: { rpm: 3000 }, moves: [{ k: 'rapid', p: [15, 30, 10] }, { k: 'cycle', kind, init: 10, f: 120, holes: [hl(5, 5, kind === 'drill' ? 0 : 4), hl(15, 5, kind === 'drill' ? 0 : 4)], ...extra }] }] });
    const posted = (post, kind, extra) => PO.post(dp(kind, extra), { post }).text;
    const count = (text, re) => (text.match(re) || []).length;
    for (const post of ['fanuc', 'linuxcnc', 'grbl', 'heidenhain']) for (const kind of ['drill', 'peck', 'chipbreak']) ok(posted(post, kind, { dwell: 0 }) === posted(post, kind, {}), `${post} ${kind}: a dwell of 0 changes nothing`);
    ok(/G82 X5\. Y5\. Z-12\. R2\. P500 F120\./.test(posted('fanuc', 'drill', { dwell: 0.5 })) && !/G81|G4 /.test(posted('fanuc', 'drill', { dwell: 0.5 })), 'Fanuc-style: drill with a dwell is G82 with P in milliseconds');
    ok(/G82 X5 Y5 Z-12 R2 P0\.5 F120/.test(posted('linuxcnc', 'drill', { dwell: 0.5 })), 'LinuxCNC: G82 with P in seconds');
    ok(count(posted('fanuc', 'peck', { dwell: 0.5 }), /G4 P500/g) === 2 && !/G83/.test(posted('fanuc', 'peck', { dwell: 0.5 })), 'Fanuc-style peck with a dwell: written out with G4 P500 in each hole');
    ok(count(posted('linuxcnc', 'chipbreak', { dwell: 0.5 }), /G4 P0\.5/g) === 2 && !/G73/.test(posted('linuxcnc', 'chipbreak', { dwell: 0.5 })), 'LinuxCNC chip break with a dwell: written out with G4 P0.5');
    ok(count(posted('grbl', 'drill', { dwell: 0.5 }), /G4 P0\.5/g) === 2, 'GRBL: G4 P in seconds in each hole');
    ok(/Q211=0\.5 ;DWELL/.test(posted('heidenhain', 'drill', { dwell: 0.5 })) && /Q211=0\.5 ;DWELL/.test(posted('heidenhain', 'peck', { dwell: 0.5 })), 'conversational: the cycle definition carries the dwell');
    ok(count(posted('heidenhain', 'peck', { dwell: 0.5, reduce: 1, qmin: 2 }), /CYCL DEF 9\.1 DWELL 0\.5/g) === 2, 'conversational, written-out pecks: CYCL DEF 9 dwell');
    for (const post of ['fanuc', 'linuxcnc', 'grbl', 'heidenhain']) ok(!/G83|CYCL DEF/.test(posted(post, 'peck', { reduce: 1, qmin: 2 })), `${post}: a shrinking peck is written out`);
    const oldCopy = PB.postCopy('fanuc', 'mine', 'Mine').replace('dwell-cycles drill\n', '').replace(/on dwell\n[^\n]*\nend\n/, '');
    let why = null; try { PO.post(dp('drill', { dwell: 0.5 }), { post: 'custom:mine', posts: [{ id: 'mine', text: oldCopy }] }); } catch (x) { why = x.message; }
    ok(/dwell/.test(why || ''), 'a post of one\'s own with no dwell event refuses a dwell instead of dropping it: ' + why);
    // refusals: the event this post lacks
    const rot = { setup: sample.setup, model: sample.model, paths: [{ op: { id: 'r', name: 'R', type: 'five' }, tool, kind: 'multi', speeds: { rpm: 8000 }, moves: [{ k: 'rapid', p: [0, 0, 5], a: [0, 0, 1] }, { k: 'feed', p: [5, 0, 0], f: 100, a: [0.3, 0, 0.95] }] }] };
    let msg = null; try { H(rot); } catch (x) { msg = x.message; }
    ok(/no_event|rapid-rotary/.test(msg || ''), 'a rotary move is refused, naming the post or event it lacks: ' + msg);
    const lathe = { setup: sample.setup, model: sample.model, paths: [{ op: { id: 't', name: 'T', type: 'turnface' }, tool, kind: 'lathe', speeds: { rpm: 800 }, moves: [{ k: 'rapid', p: [10, 0, 2] }, { k: 'feed', p: [0, 0, 0], f: 0.1 }] }] };
    msg = null; try { H(lathe); } catch (x) { msg = x.message; }
    ok(/need_lathe|is a milling post/.test(msg || ''), 'a turning program is refused by the conversational post: ' + msg);
    // edit a copy: the preview changes as the text says
    const cp = PB.postCopy('heidenhain', 'mine', 'Mine').replace('raw END PGM', 'raw ; the end\n  raw END PGM');
    ok(PO.post(sample, { post: 'custom:mine', posts: [{ id: 'mine', text: cp }] }).text.includes('; the end'), 'a copy of the post can be changed and the output follows');
    // the machine picks the post
    ok(M.machineList().length >= 4 && M.machineById('mill3-conversational').post === 'heidenhain' && M.machineById('mill-generic').post === 'grbl', 'ready machines: a generic mill (G-code post) and a three-axis mill with the conversational post');
    const st2 = C.newStudy();
    ok(st2.setup.machine.preset === '' && st2.setup.machine.post === 'grbl', 'a new study has no machine chosen and the G-code post');
    M.machineApply(st2.setup.machine, 'mill3-conversational');
    ok(st2.setup.machine.post === 'heidenhain' && st2.setup.machine.preset === 'mill3-conversational', 'choosing the machine sets its post');
    M.machineApply(st2.setup.machine, 'mill-generic');
    ok(st2.setup.machine.post === 'grbl' && PO.post(sample, { post: st2.setup.machine.post, name: 'Test part' }).text === PO.postLegacy(sample, { post: 'grbl', name: 'Test part' }).text, 'back to the generic mill: the G-code post and the output of before');
    ok(M.machinePostCode('mill3-conversational', true) === 'mfg.machine.err.lathe_on_mill' && M.machinePostCode('lathe-iso', false) === 'mfg.machine.err.mill_on_lathe' && M.machinePostCode('mill3-iso', false) === null && M.machinePostCode('', true) === null, 'a lathe post on a mill (and the reverse) is refused; no machine chosen = no check');
    ok(PO.resolvePost('fanuc-lathe').lathe === true && PO.resolvePost('heidenhain').lathe === false, 'the posts say whether they are lathe posts (what the check reads)');
    // file round trip, and an older part
    M.machineApply(st2.setup.machine, 'mill3-conversational');
    const back2 = C.readStudy(JSON.parse(JSON.stringify(st2)));
    ok(back2.setup.machine.post === 'heidenhain' && back2.setup.machine.preset === 'mill3-conversational', 'save and reopen: the machine and its post are kept');
    const oldS = JSON.parse(JSON.stringify(C.newStudy())); delete oldS.setup.machine.preset;
    ok(C.readStudy(oldS).setup.machine.preset === '' && C.readStudy(oldS).setup.machine.post === 'grbl', 'a part from before has no machine chosen and behaves as before');
    const junk = JSON.parse(JSON.stringify(st2)); junk.setup.machine.preset = 'nonsense';
    ok(C.readStudy(junk).setup.machine.preset === '', 'an unknown machine entry reads as none');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
  await runCamPostTests({ ok, section, near });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
