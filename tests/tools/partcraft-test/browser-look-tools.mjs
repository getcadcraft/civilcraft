#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-look-tools.mjs — 0.14 MW.253: an assistant looks at the view, measures, and reads an assembly, in headless Chromium at
 * /lab/partcraft (PC_EXACT=0: the kernel a person gets). The assistant's calls go as MCP messages through the window's own
 * channel (host.js control.handle). Acceptance steps 1 to 5 of docs/market-builds/MW.253.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-look-tools.mjs [--exact-solids] [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const KRN = process.argv.includes('--exact-solids');
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot, OUT } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(pathToFileURL(DEV + '/i18n.js').href)).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(pathToFileURL(DEV + '/assembly.js').href), P = await import(pathToFileURL(DEV + '/part.js').href), S = await import(pathToFileURL(DEV + '/sketch.js').href);
const front = { kind: 'base', name: 'front' };
const block = (name) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [-20, -20], [20, 20]); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 40 }); return part; };

const call = (name, args = {}) => pc(async ([name, args]) => {
  const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw253', { name: 'Helper', version: '1' });
  if (r.error) return { isError: true, text: r.error.message };
  const img = r.result.content.find((c) => c.type === 'image');
  return { isError: !!r.result.isError, text: r.result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), data: r.result.structuredContent, image: img ? { data: img.data, mime: img.mimeType } : null, untrusted: !!r.result._meta?.['com.getcadcraft/untrusted'] };
}, [name, args]);
/** Size and how many colors a PNG has (sampled). */
const looks = (data) => pc(async (data) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, seen = new Set();
  for (let i = 0; i < d.length; i += 4 * 7) seen.add((d[i] >> 3) + ',' + (d[i + 1] >> 3) + ',' + (d[i + 2] >> 3));
  return { w: img.width, h: img.height, colors: seen.size };
}, data);
const camera = () => pc(() => { const v = window.partcraft.view, c = v.camera; return JSON.stringify([c.position.toArray(), c.quaternion.toArray(), c.up.toArray(), c.zoom, c.near, c.far, c.left, c.right, c.top, c.bottom, v.controls.target.toArray(), v.viewHalf]); });
const screen = () => pc(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(window.partcraft.view.canvas.toDataURL('image/png'))))));
const steps = () => pc(() => window.partcraft.hist.undoStack.length + '/' + window.partcraft.asmHist.undoStack.length + '/' + window.partcraft.hist.redoStack.length);
const save = (name, data) => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
const tag = KRN ? 'krn' : 'mesh';

try {
  await ctx.addInitScript((krn) => {
    localStorage.setItem('cc-autofocus', 'off');
    const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) };
    if (krn) p.on['exact-solids'] = true; else delete p.on['exact-solids'];
    localStorage.setItem(k, JSON.stringify(p));
  }, KRN);
  await h.open();
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));

  console.log('\n== 5. the tools in the assistant\'s list, as reading tools');
  const list = await pc(async () => (await window.partcraft.control.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'mw253', { name: 'Helper', version: '1' })).result.tools.map((t) => ({ n: t.name, ro: t.annotations?.readOnlyHint })));
  for (const n of ['view_screenshot', 'measure', 'assembly_describe', 'assembly_clashes']) ok(list.some((t) => t.n === n && t.ro === true), n + ' is listed and marked read-only');

  console.log('\n== 1. a filleted block, looked at');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(block('Block')));
  await built();
  const up = (await call('edges_list', { type: 'line' })).data.edges.find((e) => Math.abs(e.direction[2]) === 1 && e.midpoint[0] === 20 && e.midpoint[1] === 20);
  const fil = await call('feature_add', { kind: 'fillet', inputs: { edges: [up.handle], r: 8 } });
  ok(!fil.isError && fil.data.feature.state === 'ok', 'a fillet on one edge builds', fil.text);
  await built();
  const kernel = await pc(() => ({ engine: window.partcraft.regen.krn?.engine || 'mesh', fallback: !!window.partcraft.regen.krn?.fallback }));
  console.log('  kernel: ' + JSON.stringify(kernel));
  ok(KRN ? kernel.engine !== 'mesh' && !kernel.fallback : kernel.engine === 'mesh', 'built by the kernel this run is for');
  // the person turns the view by hand, so that it is no standard side
  const box = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; });
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.5);
  await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.6, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const [cam0, scr0, u0] = [await camera(), await screen(), await steps()];
  const asShown = await call('view_screenshot', {});
  ok(!asShown.isError && asShown.image?.mime === 'image/png' && asShown.data.width > 400, 'a PNG comes back: ' + JSON.stringify(asShown.data));
  const L1 = await looks(asShown.image.data);
  ok(L1.w === asShown.data.width && L1.h === asShown.data.height && L1.colors > 4 && Math.max(L1.w, L1.h) <= 1200, 'not blank, within the size asked: ' + JSON.stringify(L1));
  save('look-' + tag + '-1-as-shown', asShown.image.data);
  const top = await call('view_screenshot', { view: 'top', maxSize: 800 });
  ok(!top.isError && Math.max(top.data.width, top.data.height) === 800 && top.image.data !== asShown.image.data, 'view top, 800 px');
  ok((await looks(top.image.data)).colors > 1, 'the top picture is not blank');
  save('look-' + tag + '-2-top', top.image.data);
  ok(await camera() === cam0, 'the person\'s camera is exactly where it was');
  ok(await screen() === scr0, 'the view on screen shows the same pixels');
  for (const view of ['front', 'back', 'left', 'right', 'bottom', 'iso']) { const r = await call('view_screenshot', { view, maxSize: 200 }); ok(!r.isError && !!r.image, 'view ' + view); }
  ok(await camera() === cam0, 'still where it was after every side');
  await shot('look-' + tag + '-3-screen');
  // the model-data-only filter (BK.145) passes the picture
  const filtered = await pc(async () => {
    const M = await import('/assets/js/ai-model-only.js');
    window.partcraft.control.configure(M.createModelOnly());
    const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'view_screenshot', arguments: { maxSize: 300 } } }, 'mw253', { name: 'Helper', version: '1' });
    window.partcraft.control.configure({ outgoing: null, incoming: null });
    return r.result.content.find((c) => c.type === 'image')?.data?.length || 0;
  });
  ok(filtered > 500, 'with the outgoing filter on, the picture still arrives (' + filtered + ' characters)');

  console.log('\n== 2. measure');
  const face = async (facing) => (await call('faces_list', { type: 'plane', facing })).data.faces[0];
  const [nx, px, ny] = [await face([-1, 0, 0]), await face([1, 0, 0]), await face([0, -1, 0])];
  const across = await call('measure', { a: px.handle, b: nx.handle });
  ok(!across.isError && across.data.between.distance === 40 && across.data.between.angle === 180, 'opposite faces: 40 mm', across.text.slice(0, 300));
  ok(across.untrusted, 'names in it are marked as text from the file');
  const right = await call('measure', { a: nx.name, b: ny.ref });
  ok(!right.isError && right.data.between.angle === 90, 'faces at a right angle: 90 degrees', right.text.slice(0, 300));
  const round = (await call('faces_list', { type: 'cylinder' })).data.faces[0];
  const rad = await call('measure', { a: round?.handle || 'F999' });
  ok(!rad.isError && Math.abs(rad.data.a.radius - 8) < 1e-3, 'the round face: radius 8', rad.text.slice(0, 300));
  const wrong = await call('measure', { a: 'F999' });
  ok(wrong.isError && /no such face or edge/.test(wrong.text), 'a wrong name is refused in plain words');
  const notAsm = await call('assembly_describe', {});
  ok(notAsm.isError && /Not an assembly/.test(notAsm.text), 'assembly_describe on a part says it is not an assembly');
  const u1 = await steps();
  ok(u1 === u0, 'no undo step was made by any of them (' + u0 + ' → ' + u1 + ')');

  // the app's own standard views (their camera code is shared with the picture) still move the view
  await pc(() => window.partcraft.view.view('top'));
  await page.waitForTimeout(200);
  const dir = await pc(() => { const v = window.partcraft.view; return v.camera.position.clone().sub(v.controls.target).normalize().toArray().map((x) => Math.round(x * 1000) / 1000); });
  ok(await camera() !== cam0 && Math.abs(dir[1] - 1) < 0.002, 'View › Top still turns the person\'s view (' + dir + ')');

  console.log('\n== 3. an assembly of two parts on a revolute joint');
  const asm = A.newAssembly('Pair');
  const a = A.insertPart(asm, block('Block')), b = A.insertPart(asm, null, { pid: a.part });
  const jt = A.addJoint(asm, 'revolute', { inst: a.id, plane: front }, { inst: b.id, plane: front });
  await pc((t) => window.partcraft.openText(t, 'Pair.partcraft-asm.json'), A.toJSON(asm));
  await pc(() => window.partcraft.asmBuilt());
  await page.waitForTimeout(500);
  const u2 = await steps();
  const d = await call('assembly_describe', {});
  ok(!d.isError && d.data.parts.length === 2 && d.data.joints.length === 1 && d.data.joints[0].type === 'revolute' && d.data.joints[0].a.name === a.name && d.data.joints[0].b.name === b.name, 'both parts and the joint', d.text.slice(0, 600));
  ok(d.untrusted, 'marked as text from the file');
  const pic = await call('view_screenshot', { view: 'right' });
  ok(!pic.isError && (await looks(pic.image.data)).colors > 4, 'the assembly can be looked at');
  save('look-' + tag + '-4-assembly', pic.image.data);
  const inPart = await call('measure', { a: 'F0' });
  ok(inPart.isError && /assembly is open/i.test(inPart.text), 'measure says an assembly is open');
  const c0 = await call('assembly_clashes', {});
  ok(!c0.isError && c0.data.clashes.length === 0 && c0.data.touching.length === 1, 'face to face: no clash, one touching pair', c0.text.slice(0, 300));
  ok(await steps() === u2, 'reading the assembly made no undo step');

  console.log('\n== 4. push one into the other, pull it out (typed joint offset)');
  const setOffset = async (v) => {
    await page.click('[data-joint="' + jt.id + '"]');
    const field = page.locator('[data-joint-value="offset"], [data-joint-setup="offset"]').first();
    await field.fill(String(v)); await field.dispatchEvent('change');
    await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300);
  };
  const results = [];
  for (const v of [-10, 10]) { await setOffset(v); results.push({ v, r: (await call('assembly_clashes', {})).data }); }
  const into = results.find((x) => x.r.clashes.length), outOf = results.find((x) => !x.r.clashes.length);
  ok(into && into.r.clashes.length === 1 && Math.abs(into.r.clashes[0].volume - 16000) < 0.1, 'pushed in 10 mm: the pair, 16000 mm³ (' + JSON.stringify(into?.r.clashes) + ')');
  ok(outOf && outOf.r.clashes.length === 0 && outOf.r.touching.length === 0, 'pulled out 10 mm: empty lists');
  if (into) { await setOffset(into.v); save('look-' + tag + '-5-pushed', (await call('view_screenshot', { view: 'right' })).image.data); }
  await shot('look-' + tag + '-6-assembly-screen');

  console.log('\n== 6. 0.16 MW.1133: assembly_measure, between two parts');
  const V = await import(pathToFileURL(DEV + '/vec.js').href);
  const asm2 = A.newAssembly('Apart');
  const p1 = A.insertPart(asm2, block('Left')), p2 = A.insertPart(asm2, block('Right'));
  const spanX = await (async () => { await pc((t) => window.partcraft.openText(t, 'Apart0.partcraft-asm.json'), A.toJSON(asm2)); await pc(() => window.partcraft.asmBuilt()); return pc(() => { const b = [...window.partcraft.asmBuilds.values()][0], xs = []; for (let k = 0; k < b.mesh.positions.length; k += 3) xs.push(b.mesh.positions[k]); return { lo: Math.min(...xs), hi: Math.max(...xs), faces: b.faces.map((f) => ({ name: f.name, n: f.n, type: f.type })) }; }); })();
  const width = spanX.hi - spanX.lo;
  const nameFacing = (nx) => spanX.faces.find((f) => f.type === 'plane' && f.n && Math.abs(f.n[0] - nx) < 1e-6 && Math.abs(f.n[1]) < 1e-6 && Math.abs(f.n[2]) < 1e-6)?.name;
  const [fPos, fNeg] = [nameFacing(1), nameFacing(-1)];
  ok(!!fPos && !!fNeg, 'the block\'s sideways faces have names (' + fPos + ', ' + fNeg + ')');
  A.moveInstance(asm2, p2.id, V.translation([width + 10, 0, 0]));
  p1.name = 'Left'; p2.name = 'Right';
  await pc((t) => window.partcraft.openText(t, 'Apart.partcraft-asm.json'), A.toJSON(asm2));
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(500);
  const sel0 = await pc(() => JSON.stringify(window.partcraft.asmSel || null)), cam1 = await camera(), u3 = await steps();
  const asmUndo = () => pc(() => window.partcraft.asmHist.undoStack.length);
    let m1 = await call('assembly_measure', { a: { part: 'Left', thing: fPos }, b: { part: 'Right', thing: fNeg } });
  ok(!m1.isError && Math.abs(m1.data.between.distance - 10) < 1e-3 && Math.abs(m1.data.between.planeGap - 10) < 1e-3 && m1.data.between.closest.length === 2, 'two facing faces: 10 mm, plane gap 10, two closest points', m1.text.slice(0, 400));
  ok(m1.data.a.part.name === 'Left' && m1.data.b.part.name === 'Right' && m1.untrusted, 'each side names its part; marked as text from the file');
  const whole = await call('assembly_measure', { a: { part: 'Left' }, b: { part: 'Right' } });
  const clr = await call('assembly_clearance', { gap: 50 });
  ok(!whole.isError && Math.abs(whole.data.between.distance - 10) < 1e-3 && clr.data.pairs.length === 1 && Math.abs(clr.data.pairs[0].distance - whole.data.between.distance) < 1e-3, 'whole part to whole part: 10, the figure Clearance lists', whole.text.slice(0, 300));
  const pt = await call('assembly_measure', { a: { part: 'Right', thing: [0, 0, 0] }, b: [0, 0, 0] });
  ok(!pt.isError && Math.abs(pt.data.between.distance - (width + 10)) < 1e-3, 'a point in the part\'s own coordinates is carried to where it stands: ' + (width + 10), pt.text.slice(0, 200));
  // turn the second part 30 degrees about the upright axis
  const R = V.rotationAbout([0, 0, 0], [0, 1, 0], 30); R[12] = width + 10;
  A.moveInstance(asm2, p2.id, R);
  await pc((t) => window.partcraft.openText(t, 'Apart2.partcraft-asm.json'), A.toJSON(asm2));
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(500);
  const m30 = await call('assembly_measure', { a: { part: 'Left', thing: fPos }, b: { part: 'Right', thing: fPos } });
  ok(!m30.isError && Math.abs(m30.data.between.angle - 30) < 1e-3 && m30.data.between.planeGap === undefined, 'turned 30 degrees: angle 30 between the outward normals, no plane gap', m30.text.slice(0, 300));
  A.moveInstance(asm2, p2.id, V.translation([width + 10, 0, 0]));
  await pc((t) => window.partcraft.openText(t, 'Apart3.partcraft-asm.json'), A.toJSON(asm2));
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(500);
  // move 5 mm farther through the assistant's own joint tool needs a joint; the placement edit is the file's
  A.moveInstance(asm2, p2.id, V.translation([width + 15, 0, 0]));
  await pc((t) => window.partcraft.openText(t, 'Apart4.partcraft-asm.json'), A.toJSON(asm2));
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(500);
  const m15 = await call('assembly_measure', { a: { part: 'Left', thing: fPos }, b: { part: 'Right', thing: fNeg } });
  ok(!m15.isError && Math.abs(m15.data.between.distance - 15) < 1e-3, '5 mm farther: 15', m15.text.slice(0, 200));
  const sel1 = await pc(() => JSON.stringify(window.partcraft.asmSel || null));
  ok(sel1 === sel0 && await camera() === cam1, 'selection and view untouched by the calls (selection ' + sel0 + ' → ' + sel1 + ')');
  const au1 = await asmUndo(); // opening files above does not add steps by itself; the call below must add none
  await call('assembly_measure', { a: { part: 'Left' }, b: { part: 'Right' } });
  ok(await asmUndo() === au1 && await camera() === cam1 && sel1 === await pc(() => JSON.stringify(window.partcraft.asmSel || null)), 'a call changes no undo step, camera or selection');
  // refusals
  const dup = A.newAssembly('Dup'); const d1 = A.insertPart(dup, block('Same')), d2 = A.insertPart(dup, null, { pid: d1.part, place: V.translation([100, 0, 0]) }); d1.name = 'Same'; d2.name = 'Same';
  d2.hidden = true;
  await pc((t) => window.partcraft.openText(t, 'Dup.partcraft-asm.json'), A.toJSON(dup));
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(400);
  const r1 = await call('assembly_measure', { a: { part: 'Same' }, b: { part: d1.id } });
  ok(r1.isError && /give the id: /.test(r1.text), 'a shared name: ' + r1.text.slice(0, 120));
  const r2 = await call('assembly_measure', { a: { part: 'Gone' } });
  ok(r2.isError && /no part "Gone"/.test(r2.text), 'a part that is not there: ' + r2.text.slice(0, 120));
  const r3 = await call('assembly_measure', { a: { part: d1.id, thing: 'nothing.here' }, b: { part: d2.id } });
  ok(r3.isError && /no such face/.test(r3.text) && /faces_list/.test(r3.text), 'a face the part does not have, with where the names are: ' + r3.text.slice(0, 160));
  const r4 = await call('assembly_measure', { a: { part: d1.id }, b: { part: d2.id } });
  ok(!r4.isError && /hidden/.test(r4.text) && r4.data.b.part.hidden === true && Math.abs(r4.data.between.distance - (100 - width)) < 1e-3, 'a hidden part is measured and the answer says so', r4.text.slice(0, 300));
  await pc((t) => window.partcraft.openText(t, 'Block2.partcraft.json'), JSON.stringify(block('Block')));
  await built();
  const r5 = await call('assembly_measure', { a: { part: 'Block' } });
  ok(r5.isError && /use measure/i.test(r5.text), 'with a part open: says to use measure: ' + r5.text.slice(0, 120));
  await shot('look-' + tag + '-7-assembly-measure');
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
}
await h.finish();
