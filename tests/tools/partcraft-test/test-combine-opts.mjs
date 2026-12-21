#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-combine-opts.mjs — 0.16 MW.1188: Combine's Options (a tolerance, Merge faces of the result, One at a time) on both engines:
 * the standard exact kernel (OpenCascade in Node, brep-bodies.js) and the Exact Solids engine (krn-build.js, no OpenCascade).
 * Volumes and face counts are worked out in the comment beside each check.
 *   node tools/partcraft-test/test-combine-opts.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const VERBOSE = process.argv.includes('--verbose');

export async function runCombineOptsTests({ ok, section, oc }) {
  await import('./fixtures.mjs');
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const BD = await import(DEV + 'bodies.js');
  const B = await import(DEV + 'brep.js');
  const N = await import(DEV + 'nurbs/index.js');
  const KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.load?.(); return e; } };
  const held = [];
  const xk = async (part) => { const r = await buildExact(part, K, { checkpoints: false }); held.push(r); return r; };
  const xo = (part) => B.regenerateBrep(part, oc);
  const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const front = { kind: 'base', name: 'front' };
  const sk = (part, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane: front, sketch: s }); };
  const box = (part, x0, x1, op, depth = 20, y1 = 50) => P.addFeature(part, 'extrude', { sketch: sk(part, (s) => S.addRect(s, [x0, 0], [x1, y1])).id, depth, ...(op ? { op } : {}) });
  /** Two boxes 50 x 50 x 20 side by side: A = [0,50], B = [50 + gap, 100]; Join. */
  const pair = (gap, opts) => {
    const part = P.newPart('Pair');
    const a = box(part, 0, 50), b = box(part, 50 + gap, 100, 'new');
    const c = P.addFeature(part, 'combine', { op: 'join', target: a.id, tools: [b.id], ...(opts ? { opts } : {}) });
    return { part, a, b, c };
  };
  const tops = (r) => r.faces.filter((f) => f.type === 'plane' && f.n && Math.abs(f.n[2] - 1) < 1e-9).map((f) => f.name);
  const stat = (r, id) => r.results.get(id);

  try {
    section('combine options: the file');
    {
      const { part, c } = pair(0);
      const plain = P.toJSON(part);
      ok(!/"opts"/.test(plain) && P.fileVersion(part) < 155, 'no options: no "opts" in the file and the version is unchanged');
      const back = P.readPart(JSON.parse(plain));
      ok(P.toJSON(back) === P.toJSON(P.readPart(JSON.parse(P.toJSON(back)))) && !/"opts"/.test(P.toJSON(back)), 'a file without options reads and writes the same, with no "opts"');
      ok(BD.cleanCombineOpts({ tol: 0, merge: false, each: false }) === null && JSON.stringify(BD.cleanCombineOpts({ merge: true })) === '{"merge":true}', 'the panel writes only what is not the default');
      c.opts = { tol: 0.01, merge: true, each: true };
      const t = P.toJSON(part), bk = P.readPart(JSON.parse(t));
      ok(P.fileVersion(part) === 155 && JSON.stringify(bk.features.find((f) => f.id === c.id).opts) === JSON.stringify({ tol: 0.01, merge: true, each: true }), 'options are written and read back; the file says 155 (an older PartCraft refuses it)');
      c.opts = { merge: false, each: false };
      ok(P.fileVersion(part) < 155 && !/"opts"/.test(P.toJSON(P.readPart(JSON.parse(P.toJSON(part))))), 'options at their defaults are not written');
      const bad = (o) => { const j = JSON.parse(plain); j.features.find((f) => f.id === c.id).opts = o; try { P.readPart(j); return false; } catch (e) { return /opts/.test(e.message); } };
      ok(bad({ tol: -1 }) && bad({ tol: 0 }) && bad({ tol: 1e6 }) && bad({ tol: 'x' }) && bad({ merge: 'yes' }) && bad({ other: 1 }) && bad([1]), 'a bad tolerance, a non-boolean or an unknown key is refused naming opts');
    }

    section('combine options: standard exact kernel (OpenCascade)');
    {
      // two 50 x 50 x 20 boxes sharing the face x = 50: one body 100 x 50 x 20 = 100000
      let { part, c } = pair(0);
      let r = xo(part);
      ok(stat(r, c.id).status === 'ok' && tops(r).length === 2 && rel(r.stats.volume, 100000), `today: the top is two faces (${tops(r)}), volume ${r.stats.volume}`);
      c.opts = { merge: true }; r = xo(part);
      ok(stat(r, c.id).status === 'ok' && tops(r).length === 1 && tops(r)[0] === 'f2.end' && r.faces.length === 6 && rel(r.stats.volume, 100000), `Merge faces: the top is ONE face named for the larger/first part (${tops(r)}), 6 faces`);
      ok(stat(r, c.id).info?.combine?.merge === true, 'the report carries the options used');
      // a later step that names the merged face still finds it: a sketch on it, cut down
      const s2 = S.newSketch(); S.addRect(s2, [10, 10], [20, 20]);
      const onTop = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: 'f2', face: 'end' }, sketch: s2 });
      r = xo(part);
      ok(stat(r, onTop.id)?.status === 'ok', `a sketch on the merged top finds it (${stat(r, onTop.id)?.status} ${stat(r, onTop.id)?.message || ''})`);
      // the larger part's name wins: B twice as wide as A
      const q = P.newPart('Wide');
      const qa = box(q, 0, 30), qb = box(q, 30, 100, 'new');
      const qc = P.addFeature(q, 'combine', { op: 'join', target: qa.id, tools: [qb.id], opts: { merge: true } });
      r = xo(q);
      ok(stat(r, qc.id).status === 'ok' && tops(r).length === 1 && tops(r)[0].startsWith(qb.id + '.end'), `the larger part (the tool, 70 wide against 30) gives the merged top its name (${tops(r)})`);
      // tolerance: a 0.005 gap
      ({ part, c } = pair(0.005));
      r = xo(part);
      ok(stat(r, c.id).status === 'ok' && rel(r.stats.volume, 99995, 1e-9) && r.faces.length === 12, `Automatic, 0.005 apart: two pieces in one body, 12 faces, volume ${r.stats.volume} (= 2 x 49.995... today)`);
      c.opts = { tol: 0.01 }; r = xo(part);
      ok(stat(r, c.id).status === 'ok' && stat(r, c.id).info.combine.tol === 0.01 && rel(r.stats.volume, 100000, 1e-6) && r.faces.length < 12, `Tolerance 0.01 closes the gap: volume ${r.stats.volume}, ${r.faces.length} faces, the report says 0.01`);
      c.opts = { tol: 0.001 }; r = xo(part);
      ok(rel(r.stats.volume, 99995, 1e-9), 'Tolerance 0.001 is smaller than the gap: still two pieces');
      c.opts = { tol: 5 }; r = xo(part);
      ok(stat(r, c.id).status === 'error' && /one hundredth/.test(stat(r, c.id).message), `a tolerance over a hundredth of the size is refused in words: "${stat(r, c.id).message}"`);
    }
    {
      // One at a time: A 100 x 50 x 20, tool 1 a small box in A, tool 2 a huge box swallowing all of A, tool 3 another small box
      const part = P.newPart('Tools');
      const a = box(part, 0, 100, null, 20);
      const t1 = box(part, 10, 20, 'new', 30, 20), t2 = box(part, -50, 200, 'new', 30, 200), t3 = box(part, 40, 50, 'new', 30, 20);
      const c = P.addFeature(part, 'combine', { op: 'cut', target: a.id, tools: [t1.id, t2.id, t3.id] });
      let r = xo(part);
      ok(stat(r, c.id).status === 'error' && /take away all/.test(stat(r, c.id).message) && !stat(r, c.id).tool, `All at once: today's message "${stat(r, c.id).message}", no tool named`);
      c.opts = { each: true }; r = xo(part);
      const m = stat(r, c.id);
      ok(m.status === 'error' && m.tool === t2.id && m.message.includes(BD.bodyLabel(part, t2.id)), `One at a time names the second tool and carries its id for the paint: "${m.message}"`);
      c.tools = [t1.id, t3.id]; r = xo(part);
      ok(stat(r, c.id).status === 'ok' && rel(r.bodies.find((x) => x.id === a.id).volume, 100 * 50 * 20 - 2 * 10 * 20 * 20) && stat(r, c.id).info.combine.each === true, `without the bad tool, one at a time cuts both: the target is ${r.bodies.find((x) => x.id === a.id).volume} = 100000 - 2 x 4000`);
    }

    section('combine options: Exact Solids engine (no OpenCascade)');
    {
      let { part, c } = pair(0);
      let r = await xk(part);
      ok(stat(r, c.id).status === 'ok' && tops(r).length === 1, `a shared face joins to ONE top face already (${tops(r)})`);
      c.opts = { merge: true, each: true }; r = await xk(part);
      ok(stat(r, c.id).status === 'ok' && tops(r).length === 1 && rel(r.stats.volume, 100000, 1e-9) && stat(r, c.id).info.combine.merge, 'Merge faces and One at a time: the same body, the options in the report');
      ({ part, c } = pair(0.005));
      c.opts = { tol: 0.01 }; r = await xk(part);
      ok(stat(r, c.id).status === 'ok' && /does not use one|not use/.test(stat(r, c.id).warning || '') && rel(r.stats.volume, 99995, 1e-9), `a tolerance is not used here: built without it, the step warns ("${stat(r, c.id).warning}")`);
      const q = P.newPart('Tools');
      const a = box(q, 0, 100, null, 20);
      const t1 = box(q, 10, 20, 'new', 30, 20), t2 = box(q, -50, 200, 'new', 30, 200), t3 = box(q, 40, 50, 'new', 30, 20);
      const cc = P.addFeature(q, 'combine', { op: 'cut', target: a.id, tools: [t1.id, t2.id, t3.id] });
      r = await xk(q);
      ok(stat(r, cc.id).status === 'error' && /take away all/.test(stat(r, cc.id).message) && !stat(r, cc.id).tool, `All at once: today's message "${stat(r, cc.id).message}"`);
      cc.opts = { each: true }; r = await xk(q);
      ok(stat(r, cc.id).status === 'error' && stat(r, cc.id).tool === t2.id && stat(r, cc.id).message.includes(BD.bodyLabel(q, t2.id)), `One at a time names the second tool: "${stat(r, cc.id).message}"`);
    }

    section('combine options: a script');
    {
      const SC = await import(DEV + 'script.js');
      const { part, c } = pair(0);
      const base = SC.partToScript(part), text0 = base.text || base;
      const withLines = (lines) => text0.replace(/(combine Combine1\n(?:  .*\n?)*)/, (m) => m.replace(/\n*$/, '\n') + lines);
      const read = (lines) => { try { return { part: SC.scriptToPart(withLines(lines)).part }; } catch (e) { return { err: (e.errors || [{ message: e.message }]).map((x) => x.message).join(' | ') }; } };
      const comb = (r) => r.part.features.find((f) => f.type === 'combine');
      let r = read('  tolerance 0.01\n  merge-faces yes\n  tool-order one-at-a-time\n');
      ok(r.part && JSON.stringify(comb(r).opts) === JSON.stringify({ tol: 0.01, merge: true, each: true }), `the three settings by name: ${r.err || JSON.stringify(comb(r).opts)}`);
      r = read('  tolerance auto\n  merge-faces no\n  tool-order all\n');
      ok(r.part && comb(r).opts === undefined, 'auto, no and all are the defaults: nothing is written');
      for (const [line, word] of [['tolerance 5000', 'auto, or a number'], ['tolerance -1', 'auto, or a number'], ['tolerance big', 'auto, or a number'], ['merge-faces maybe', 'yes or no'], ['tool-order two', 'all or one-at-a-time']]) {
        r = read('  ' + line + '\n');
        ok(r.err && r.err.includes(word) && r.err.includes('is not one of them'), `"${line}" is refused with the list: ${r.err}`);
      }
      c.opts = { tol: 0.01, merge: true, each: true };
      const out = SC.partToScript(part), txt = out.text || out;
      const back = SC.scriptToPart(txt).part;
      ok(JSON.stringify(back.features.find((f) => f.type === 'combine').opts) === JSON.stringify(c.opts), 'a part with options writes a script that reads back with the same options');
    }
  } finally { for (const r of held) freeBuild(K, r); clearCheckpoints(); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (n) => console.log('\n== ' + n);
  const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await occtInit({ print: () => {}, printErr: () => {} });
  const t0 = performance.now();
  await runCombineOptsTests({ ok, section, oc });
  console.log(`\n${pass} passed, ${fail} failed (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  process.exit(fail ? 1 : 0);
}
