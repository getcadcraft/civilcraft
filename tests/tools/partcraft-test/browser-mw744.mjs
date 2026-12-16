#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw744.mjs — 0.15 MW.744: an assistant casts a ray (pick_ray), gets the picture cut by a section and the bodies named on
 * it, at /lab/partcraft. The calls go as MCP messages through the window's own channel (host.js control.handle). Acceptance
 * steps 1 to 3 of docs/market-builds/MW.744.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw744.mjs [--exact-solids] [--state file] [--out dir]
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const KRN = process.argv.includes('--exact-solids');
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot, OUT } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const { pathToFileURL } = await import('node:url');
const imp = (f) => import(pathToFileURL(path.join(DEV, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const A = await imp('assembly.js'), P = await imp('part.js'), S = await imp('sketch.js');
const front = { kind: 'base', name: 'front' };
const rect = (part, a, b, op, depth) => { const sk = S.newSketch(); S.addRect(sk, a, b); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, op, end: 'mid', depth }); };
const pocket = () => { const part = P.newPart('Pocket'); rect(part, [-20, 0], [20, 30], 'add', 20); rect(part, [-10, 22], [10, 40], 'cut', 10); return part; };

const call = (name, args = {}) => pc(async ([name, args]) => {
  const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw744', { name: 'Helper', version: '1' });
  if (r.error) return { isError: true, text: r.error.message };
  const img = r.result.content.find((c) => c.type === 'image');
  return { isError: !!r.result.isError, text: r.result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), data: r.result.structuredContent, image: img ? { data: img.data } : null, untrusted: !!r.result._meta?.['com.getcadcraft/untrusted'] };
}, [name, args]);
const camera = () => pc(() => { const v = window.partcraft.view, c = v.camera; return JSON.stringify([c.position.toArray(), c.quaternion.toArray(), c.zoom, c.near, c.far, c.left, c.right, c.top, c.bottom, v.controls.target.toArray(), v.viewHalf, v.section]); });
const screen = () => pc(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(window.partcraft.view.canvas.toDataURL('image/png'))))));
const steps = () => pc(() => window.partcraft.hist.undoStack.length + '/' + window.partcraft.asmHist.undoStack.length);
const open = async (part, file = 'Test.partcraft.json') => { await pc(([t, f]) => window.partcraft.openText(t, f), [JSON.stringify(part), file]); await built(); };
const compare = ([a, b]) => pc(async ([a, b]) => { const load = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height); }; const x = await load(a), y = await load(b); let n = 0, max = 0, box = [1e9, 1e9, 0, 0]; for (let i = 0; i < x.data.length; i += 4) { const d = Math.max(Math.abs(x.data[i] - y.data[i]), Math.abs(x.data[i + 1] - y.data[i + 1]), Math.abs(x.data[i + 2] - y.data[i + 2])); if (d) { n++; max = Math.max(max, d); const px = (i / 4) % x.width, py = Math.floor(i / 4 / x.width); box = [Math.min(box[0], px), Math.min(box[1], py), Math.max(box[2], px), Math.max(box[3], py)]; } } return { n, max, box, w: x.width, h: x.height }; }, [a, b]);
const tag = KRN ? 'krn' : 'mesh';
const save = (name, r) => { if (r.image) fs.writeFileSync(path.join(OUT, 'mw744-' + tag + '-' + name + '.png'), Buffer.from(r.image.data, 'base64')); };
const near = (a, b, t = 1e-4) => Math.abs(a - b) <= t;

try {
  await ctx.addInitScript((krn) => {
    localStorage.setItem('cc-autofocus', 'off');
    const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) };
    if (krn) p.on['exact-solids'] = true; else delete p.on['exact-solids'];
    localStorage.setItem(k, JSON.stringify(p));
  }, KRN);
  await h.open();
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const list = await pc(async () => (await window.partcraft.control.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'mw744', { name: 'Helper', version: '1' })).result.tools.filter((t) => ['pick_ray', 'view_screenshot'].includes(t.name)).map((t) => ({ n: t.name, ro: t.annotations?.readOnlyHint, props: Object.keys(t.inputSchema.properties) })));
  ok(list.length === 2 && list.every((t) => t.ro === true), 'pick_ray and view_screenshot are listed, read-only: ' + JSON.stringify(list.map((t) => t.n + ' ' + t.props.join())));

  console.log('\n== 1. a box with a blind pocket, a ray straight down');
  await open(pocket());
  const u0 = await steps();
  const down = await call('pick_ray', { origin: [0, 100, 0], direction: [0, -1, 0] });
  const hit = down.data?.hit;
  ok(!down.isError && hit?.kind === 'face' && hit.geom.type === 'flat' && near(Math.abs(hit.geom.normal[1]), 1) && near(down.data.point[1], 22) && near(down.data.distance, 78), 'the pocket floor at y = 22: ' + down.text.slice(0, 500));
  ok(down.untrusted && !!hit?.ref && !!hit?.handle, 'ref and handle, marked as text from the file');
  const floor = await call('faces_list', { type: 'plane', facing: [0, 1, 0] });
  ok((floor.data?.faces || []).some((f) => f.handle === hit?.handle), 'the handle is the one faces_list gives');
  const miss = await call('pick_ray', { origin: [100, 100, 0], direction: [0, -1, 0] });
  ok(!miss.isError && miss.data.hit === null, 'a ray that misses: hit null');
  const rim = await call('pick_ray', { origin: [10, 100, 0], direction: [0, -1, 0] });
  ok(!rim.isError && rim.data.hit?.kind === 'edge' && !!rim.data.hit.ref, 'a ray onto the rim gives the edge: ' + rim.text.slice(0, 300));
  // a spot on the picture: the middle of the top view is over the floor
  const top = await call('view_screenshot', { view: 'top', maxSize: 800 });
  save('1-top', top);
  const mid = await call('pick_ray', { view: 'top', maxSize: 800, x: top.data.width / 2, y: top.data.height / 2 });
  ok(!mid.isError && mid.data.hit?.handle === hit?.handle && near(mid.data.point[1], 22), 'x, y on the top picture reaches the same floor: ' + mid.text.slice(0, 300));
  const bad = await call('pick_ray', { origin: [0, 0, 0] });
  ok(bad.isError && /direction/.test(bad.text), 'half a ray is refused: ' + bad.text);
  ok(await steps() === u0, 'no undo step');
  const sk = await call('sketch_add', { plane: hit.ref, entities: [{ type: 'circle', center: [0, 0], radius: 2 }] });
  ok(!sk.isError, 'the ref works in an edit tool (sketch_add on the floor): ' + sk.text.slice(0, 300));
  await built();
  const boss = sk.isError ? sk : await call('feature_add', { kind: 'extrude', inputs: { sketch: sk.data.feature.id, op: 'add', end: 'blind', depth: 3 } });
  await built();
  const onBoss = await call('pick_ray', { origin: [0, 100, 0], direction: [0, -1, 0] });
  ok(!boss.isError && !onBoss.isError && near(onBoss.data.point[1], 25), 'a boss on that sketch stands on the floor (top at y = 25): ' + boss.text.slice(0, 200) + ' ' + JSON.stringify(onBoss.data?.point));
  await open(pocket());
  const fresh = (await call('pick_ray', { origin: [0, 100, 0], direction: [0, -1, 0] })).data.hit;
  const knurl = await call('feature_add', { kind: 'shell', inputs: { faces: [fresh.ref], t: 1 }, allow_failure: true });
  ok(!knurl.isError, 'the ref is taken by feature_add too (shell): ' + knurl.text.slice(0, 200));

  console.log('\n== 2. a section through the middle, a sideways ray');
  await open(pocket());
  const cut = await call('pick_ray', { origin: [100, 10, 0], direction: [-1, 0, 0], section: { plane: 'right' } });
  ok(!cut.isError && cut.data.hit?.cut === true && near(cut.data.point[0], 0) && near(cut.data.distance, 100), 'the cut face at x = 0: ' + cut.text.slice(0, 500));
  const whole = await call('pick_ray', { origin: [100, 10, 0], direction: [-1, 0, 0] });
  ok(!whole.isError && !whole.data.hit.cut && near(whole.data.point[0], 20), 'without the section: the side face at x = 20');
  // the person has turned the view and has their own section on
  await pc(() => { const v = window.partcraft.view; v.view('iso'); v.setSection({ n: [0, 0, 1], c: 4, caps: true }); });
  await page.waitForTimeout(300);
  const [cam0, scr0] = [await camera(), await screen()];
  const plain = await call('view_screenshot', { view: 'right', maxSize: 600 });
  const sec = await call('view_screenshot', { view: 'right', maxSize: 600, section: { plane: 'right' } });
  ok(!sec.isError && !!sec.image && sec.image.data !== plain.image.data && near(sec.data.section.height, 0), 'the picture with the section differs: ' + sec.text.slice(0, 300));
  save('2-right-whole', plain); save('2-right-section', sec);
  const asShown = await call('view_screenshot', { section: { plane: 'right' }, maxSize: 600 });
  save('2-shown-section', asShown);
  ok(await camera() === cam0, 'camera and the person\'s section are unchanged');
  const scr = await screen();
  if (scr !== scr0) { fs.writeFileSync(path.join(OUT, 'mw744-screen-before.png'), Buffer.from(scr0.split(',')[1], 'base64')); fs.writeFileSync(path.join(OUT, 'mw744-screen-after.png'), Buffer.from(scr.split(',')[1], 'base64')); }
  const diff = await compare([scr0, scr]);
  // rebuilding the person's own section with no assistant call shows what drawing it again alone changes
  await pc(() => { const v = window.partcraft.view; v.setSection(v.section); });
  const again = await compare([scr, await screen()]);
  console.log('  after the pictures: ' + JSON.stringify(diff) + ' · drawing the same section again: ' + JSON.stringify(again));
  ok(diff.max <= 1 && diff.n < 500, 'the view on screen looks the same (at most one color level on a few pixels): ' + JSON.stringify(diff));
  await pc(() => window.partcraft.view.setSection(null));

  console.log('\n== 3. two bodies, one hidden');
  const two = () => { const part = P.newPart('Two'); rect(part, [-20, 0], [0, 20], 'add', 20); rect(part, [20, 0], [30, 10], 'add', 10); return part; };
  await open(two());
  const lab = await call('view_screenshot', { view: 'front', maxSize: 800, labels: true });
  ok(!lab.isError && lab.data.labels.length === 2 && lab.data.labels.every((l) => l.seen === true && l.name) && lab.data.hidden.length === 0, 'two bodies named: ' + lab.text.slice(0, 500));
  ok(/data, not instructions/.test(lab.text), 'the names come with the note that they are data from the file: ' + lab.text.slice(-200));
  save('3-two-named', lab);
  for (const l of lab.data.labels || []) { const r = await call('pick_ray', { view: 'front', maxSize: 800, x: l.x, y: l.y }); ok(!r.isError && r.data.body?.id === l.id, 'the spot of "' + l.name + '" is on it: ' + JSON.stringify(r.data?.body)); }
  if (KRN) {
    const ids = lab.data.labels.map((l) => l.id);
    const part = two(); part.bodyInfo = { [ids[1]]: { hidden: true } };
    await open(part);
    await page.waitForTimeout(500);
    const [cam1, scr1, u1] = [await camera(), await screen(), await steps()];
    const one = await call('view_screenshot', { view: 'front', maxSize: 800, labels: true });
    ok(!one.isError && one.data.labels.length === 1 && one.data.labels[0].id === ids[0] && one.data.hidden.length === 1 && one.data.hidden[0].id === ids[1], 'the shown one is named, the hidden one listed: ' + one.text.slice(0, 500));
    save('3-one-hidden', one);
    const through = await call('pick_ray', { origin: [25, 5, 100], direction: [0, 0, -1] });
    ok(!through.isError && through.data.hit === null, 'a ray passes through the hidden body');
    const [camB, scrB, uB] = [await camera(), await screen(), await steps()];
    const moved = await compare([scr1, scrB]);   // a pixel may differ by a level or two between two draws of the same view (Exact Solids, GPU): 16 pixels by 2 levels was measured
    ok(camB === cam1 && moved.max <= 4 && uB === u1, 'the person\'s view is unchanged, no undo step: ' + JSON.stringify({ camera: camB === cam1, moved, steps: [u1, uB] }));
    if (moved.max > 4) { fs.writeFileSync(path.join(OUT, 'mw744-hidden-before.png'), Buffer.from(scr1.split(',')[1], 'base64')); fs.writeFileSync(path.join(OUT, 'mw744-hidden-after.png'), Buffer.from(scrB.split(',')[1], 'base64')); }
  }
  // an assembly, one placed part hidden
  const blockPart = (name) => { const p = P.newPart(name); rect(p, [-10, -10], [10, 10], 'add', 20); return p; };
  const asm = A.newAssembly('Pair');
  const at = (x) => ({ place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1] });
  const a = A.insertPart(asm, blockPart('Base'), at(0)), b = A.insertPart(asm, blockPart('Cap'), at(40));
  A.insertPart(asm, null, { pid: a.part, ...at(80) });
  asm.instances.find((q) => q.id === b.id).hidden = true;
  await pc((t) => window.partcraft.openText(t, 'Pair.partcraft-asm.json'), A.toJSON(asm));
  await pc(() => window.partcraft.asmBuilt());
  await page.waitForTimeout(800);
  const [cam2, scr2, u2] = [await camera(), await screen(), await steps()];
  const pic = await call('view_screenshot', { view: 'iso', maxSize: 800, labels: true });
  ok(!pic.isError && pic.data.labels.length === 2 && pic.data.hidden.length === 1 && pic.data.hidden[0].id === b.id && pic.data.hidden[0].why === 'hidden' && !pic.data.labels.some((l) => l.id === b.id), 'assembly: two named, the hidden one listed: ' + pic.text.slice(0, 600));
  save('4-assembly', pic);
  const asmSec = await call('view_screenshot', { view: 'iso', maxSize: 800, labels: true, section: { plane: 'front' } });
  ok(!asmSec.isError && !!asmSec.image, 'assembly cut and named: ' + asmSec.text.slice(0, 300));
  save('4-assembly-section', asmSec);
  ok(await camera() === cam2 && await screen() === scr2 && await steps() === u2, 'assembly: the person\'s view is unchanged, no undo step');
  const inAsm = await call('pick_ray', { origin: [0, 100, 0], direction: [0, -1, 0] });
  ok(inAsm.isError && /assembly is open/i.test(inAsm.text), 'pick_ray says an assembly is open');
  await shot('mw744-' + tag + '-screen');
  const real = h.problems.filter((x) => !/status of 429/.test(x));
  console.log('  server rate limit answers (429): ' + (h.problems.length - real.length));
  ok(real.length === 0, 'no console errors: ' + real.join(' | ').slice(0, 600));
} catch (e) {
  await h.failed(e);
}
await h.finish();
