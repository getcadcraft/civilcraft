#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw169.mjs — 0.14 MW.169 (a part or an assembly as OBJ, GLB or PLY) in the lab: https://getcadcraft.com/lab/partcraft
 * (headless Chromium, the shipped mesh kernel). A painted 40 mm box: the Export menu, the three downloads and the status line;
 * each file opened in /lab/modelcraft. An assembly of three copies (two alike, one hidden): GLB nodes, the OBJ zip, PLY.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw169.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/mw169/browser'); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw169/shots');

const imp = (f) => import(pathToFileURL(DEV + f).href);
const P = await imp('part.js'), S = await imp('sketch.js'), A = await imp('assembly.js'), V = await imp('vec.js'), I18N = await imp('i18n.js');
const { solveSketch } = await imp('solver.js');
P.registerStudyReader('render', (await imp('render-finishes.js')).readAppearance);   // in the app the Render workspace registers it
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const box = (name, w, h, d, color) => {
  const part = P.newPart(name), sk = S.newSketch(), r = S.addRect(sk, [0, 0], [w, h]);
  S.addConstraint(sk, 'distance', [r.lines[0]]); S.addConstraint(sk, 'distance', [r.lines[1]]);
  solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: d });
  if (color) part.studies = { ...(part.studies || {}), render: { finish: 'paint-gloss', color } };
  return part;
};
const painted = box('Block', 40, 30, 20, '#ff8000');
const asm = A.newAssembly('Stack');
A.insertPart(asm, box('Plate', 80, 60, 10, '#00aa00'));
A.insertPart(asm, box('Post', 20, 20, 30, '#0055ff'), { place: V.translation([100, 0, 0]) });
A.insertPart(asm, null, { pid: asm.instances[0].part, place: V.translation([0, 40, 0]) }).hidden = true;
asm.instances[2].name = 'Plate hidden';
A.readAssembly(A.toJSON(asm));   // the fixture opens, or the run stops here and not behind a dialog

const h = await startHarness({ ...a, exact: false });
h.page.setDefaultTimeout(90000);
const { page, ok, pc, built, shot } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const status = () => h.statusText();
const menuOpen = async () => { await page.click('[data-export-menu] summary'); };
const save = async (cmd) => {
  await menuOpen();
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(`[data-export-menu] [data-cmd="${cmd}"]`)]);
  const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); await wait(200);
  return f;
};
const glbJson = (f) => { const b = fs.readFileSync(f), jl = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + jl).toString('utf8')); };

try {
  console.log('\n== MW.169: a painted part as OBJ, GLB and PLY');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), P.toJSON(painted));
  await built();
  await menuOpen();
  const items = await pc(() => ['export-obj', 'export-glb', 'export-ply'].map((c) => { const b = document.querySelector(`[data-export-menu] [data-cmd="${c}"]`); return b && b.offsetParent !== null && !b.disabled ? b.textContent.trim() : null; }));
  ok(items.every(Boolean), 'the Export menu shows: ' + items.join(' | '));
  await shot('mw169-1-menu');
  await menuOpen();
  ok(await pc(() => window.partcraft.part.studies?.render?.color === '#ff8000'), 'the part opened with its painted color #ff8000');
  const glb = await save('export-glb'), sGlb = await status();
  ok(path.basename(glb) === 'Block.glb' && /Block\.glb: 12 triangles \(meters, the glTF unit; Y up\)/.test(sGlb), 'GLB downloads; status: ' + sGlb);
  const J = glbJson(glb), ac = J.accessors[0];
  ok(J.materials[0].name === 'color_ff8000' && J.nodes.length === 1 && J.nodes[0].name === 'Block' && ac.max.map((v, k) => Math.round((v - ac.min[k]) * 1e6) / 1000).sort((x, y) => x - y).join() === '20,30,40', 'GLB: one node "Block" in color #ff8000, 40 × 30 × 20 mm');
  const obj = await save('export-obj'), sObj = await status();
  ok(path.basename(obj) === 'Block.obj' && /Block\.obj: 12 triangles \(mm, Y up\)/.test(sObj) && !/mtllib/.test(fs.readFileSync(obj, 'utf8')), 'OBJ alone (one color); status: ' + sObj);
  const ply = await save('export-ply'), sPly = await status();
  ok(path.basename(ply) === 'Block.ply' && /Block\.ply: 12 triangles \(mm, Y up\)/.test(sPly), 'PLY; status: ' + sPly);
  await shot('mw169-2-part-saved');

  console.log('\n== MW.169: an assembly of three copies, two alike, one hidden');
  await pc((t) => window.partcraft.openText(t, 'Stack.partcraft-asm.json'), A.toJSON(asm));
  await page.waitForFunction(() => window.partcraft.mode === 'assembly' && window.partcraft.view.instances.length === 2, null, { timeout: 60000 });
  await built(); await wait(500);
  const aglb = await save('export-glb'), sA = await status();
  const K = glbJson(aglb);
  ok(/Stack\.glb: 24 triangles \(meters, the glTF unit; Y up\)\. Hidden copies left out: 1\./.test(sA), 'status: ' + sA);
  const nodes = K.nodes.map((n) => ({ name: n.name, at: n.matrix ? n.matrix.slice(12, 15).map((v) => Math.round(v * 1e6) / 1000) : [0, 0, 0], color: K.materials[K.meshes[n.mesh].primitives[0].material].name }));
  console.log('  nodes: ' + JSON.stringify(nodes));
  ok(nodes.length === 2 && !nodes.some((n) => /hidden/.test(n.name)) && nodes[0].color === 'color_00aa00' && nodes[1].color === 'color_0055ff' && nodes[1].at[0] === 100, 'two named nodes in their places with their colors; the hidden one is absent');
  const zip = await save('export-obj'), sZ = await status(), zb = fs.readFileSync(zip).toString('latin1');
  ok(path.basename(zip) === 'Stack.zip' && zb.includes('Stack.obj') && zb.includes('Stack.mtl') && zb.includes('mtllib Stack.mtl') && /Stack\.zip: 24 triangles \(mm, Y up\)/.test(sZ), 'OBJ of the assembly is a zip with .obj and .mtl; status: ' + sZ);
  const aply = await save('export-ply');
  ok(path.basename(aply) === 'Stack.ply', 'PLY of the assembly');
  await shot('mw169-3-assembly');

  console.log('\n== MW.169: the files opened in /lab/modelcraft');
  const mc = await h.ctx.newPage(), mcProblems = [];
  mc.on('pageerror', (e) => mcProblems.push(e.message));
  const openIn = async (files, name) => {
    await mc.goto(h.BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await mc.waitForFunction(() => window.modelcraft && window.modelcraft.model);
    await mc.evaluate(() => { window.modelcraft.ui.msg.textContent = ''; });
    await mc.setInputFiles('[data-file-import]', files);
    await mc.waitForFunction((n) => window.modelcraft.ui.msg.textContent.includes(n), name, { timeout: 90000 });
    await mc.waitForTimeout(500);
    return mc.evaluate(() => {
      const m = window.modelcraft.model, defs = [...m.defs.values()].filter((d) => d.mesh && d.mesh.faceCount);
      const bb = defs.map((d) => d.mesh.bounds());
      return { msg: window.modelcraft.ui.msg.textContent, names: defs.map((d) => d.name), faces: defs.reduce((n, d) => n + d.mesh.faceCount, 0),
        sizes: bb.map((b) => [0, 1, 2].map((k) => Math.round((b.max[k] - b.min[k]) * 1e6) / 1e6)), paints: [...new Set(defs.flatMap((d) => [...(d.mesh.fMat || [])].map((i) => JSON.stringify(d.mesh.paints?.[i] ?? d.mesh.paints?.[i - 1] ?? i))))] };
    });
  };
  const g = await openIn(glb, 'Block.glb');
  console.log('  Block.glb: ' + JSON.stringify(g));
  await mc.screenshot({ path: path.join(h.OUT, 'mw169-4-modelcraft-glb.png') });
  ok(g.faces === 12 && [...g.sizes[0]].sort().join() === [0.02, 0.03, 0.04].join(), 'ModelCraft, GLB: the same shape, 40 × 30 × 20 mm (meters inside): ' + g.sizes[0]);
  const o = await openIn(obj, 'Block.obj');
  console.log('  Block.obj: ' + JSON.stringify(o));
  ok(o.faces === 12 && [...o.sizes[0]].sort((x, y) => x - y).join() === '20,30,40', 'ModelCraft, OBJ: the same numbers (it reads them as meters): ' + o.sizes[0]);
  const p = await openIn(ply, 'Block.ply');
  console.log('  Block.ply: ' + JSON.stringify(p));
  ok(p.faces === 12 && [...p.sizes[0]].sort((x, y) => x - y).join() === '20,30,40', 'ModelCraft, PLY: the same numbers (it reads them as meters): ' + p.sizes[0]);
  const ag = await openIn(aglb, 'Stack.glb');
  console.log('  Stack.glb: ' + JSON.stringify(ag));
  await mc.screenshot({ path: path.join(h.OUT, 'mw169-5-modelcraft-assembly-glb.png') });
  ok(ag.faces === 24 && ag.names.length === 2, 'ModelCraft, assembly GLB: two objects, ' + ag.names.join(', '));
  ok(mcProblems.length === 0, 'ModelCraft: no page errors ' + mcProblems.join(' '));
  await mc.close();
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
  await shot('mw169-error');
}
await h.finish();
