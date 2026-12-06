#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-split.mjs — 0.13 MW.16, Split body on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium).
 *   Exact kernel (the default of this harness; OpenCascade through the developer override):
 *     node tools/partcraft-test/browser-split.mjs [--state <file>] [--out <dir>]
 *       a box 100 × 60 × 20 split with the mid plane from More › Split (two bodies, 60000 + 60000 = 120000), an angled plane, keep
 *       one side, a flat face clicked in the view, a shelled box split (the cavity stays on both pieces), a fillet on one piece and a
 *       longer box (same ids, the fillet stays), Hide one piece, Undo / Redo, suppress, Save and open again (file version 8).
 *   Default kernel:
 *     PC_EXACT=0 node tools/partcraft-test/browser-split.mjs
 *       a part with a Split opens and builds; the Split row says "needs Exact Solids"; the toolbar button is not offered.
 * Not checked here (not built): a sketched curve as the cutter, exporting one piece alone (no body has its own export).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  const exactMode = process.env.PC_EXACT !== '0';
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const bodies = () => pc(() => window.partcraft.regen.bodies.map((b) => ({ id: b.id, volume: b.volume, box: [...b.bbox.min, ...b.bbox.max] })));
  const results = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.status + ' ' + (r.message || '')).join('; '));
  const last = () => pc(() => window.partcraft.part.features.at(-1));
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const choose = async (label, v) => { await control(label).selectOption(v); await built(); };
  const screenOf = (p) => pc((p) => {
    const v = window.partcraft.view, cam = v.camera;
    const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam);
    const r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, p);
  const clickWorld = async (p) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await page.waitForTimeout(80); };
  const openPart = async (build, arg) => {
    const json = await pc(build, arg);
    await pc((t) => window.partcraft.openText(t, 'Split.partcraft.json'), json);
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(100);
  };
  const near = (a, b, r = 1e-9) => nearRel(a, b, r);
  const sum = (bs) => bs.reduce((a, b) => a + b.volume, 0);
  // box 100 × 60 × 20 (Extrude1 = f2), with the mid plane (right plane + 50) and an angled plane about a fixed axis, both as reference planes
  const boxBuild = (src) => {
    const extra = src ? (0, eval)(src) : null;
    const { P, S } = window.partcraft;
    const part = P.newPart('Split');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
    P.addFeature(part, 'plane', { mode: 'angle', planes: [{ kind: 'base', name: 'front' }], axis: { kind: 'fixed', o: [40, 30, 10], d: [0, 1, 0] }, angle: 45 });
    if (extra) extra(part, P, S);
    return JSON.stringify(part);
  };
  const src = (fn) => fn.toString();
  const fid = (type, nth = 0) => pc(([t, n]) => window.partcraft.part.features.filter((x) => x.type === t)[n]?.id, [type, nth]);

  if (!exactMode) {
    console.log('\n== Split on the default kernel: skipped with the words, the part still builds');
    await pc(() => window.partcraft.built());
    const btn = await page.evaluate(() => { const b = document.querySelector('[data-features-menu] [data-cmd="split"]'); return b ? { disabled: b.disabled || b.hasAttribute('data-not-built'), title: b.title } : null; });
    ok(btn && btn.disabled, `More › Split is listed but marked "not built yet" on the default kernel, as Combine is (${btn && btn.title})`);
    await openPart(() => {
      const { P, S } = window.partcraft;
      const part = P.newPart('SplitDefault');
      const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
      P.addFeature(part, 'split', { body: null, tool: { kind: 'ref', feature: pl.id }, keep: 'both' });
      return JSON.stringify(part);
    });
    const v = await vol();
    ok(near(v, 120000, 1e-6), `the part still builds on the default kernel: volume ${v}`);
    const msg = await pc(() => { const f = window.partcraft.part.features.at(-1); const r = window.partcraft.regen.results.get(f.id); return { status: r.status, message: r.message }; });
    ok(msg.status === 'skipped' && /Split needs Exact Solids/.test(msg.message), `the Split row is skipped with: "${msg.message}"`);
    const sid = await pc(() => window.partcraft.part.features.at(-1).id);
    await pc((i) => window.partcraft.selectFeature(i), sid); await page.waitForTimeout(300);
    const panel = await page.evaluate(() => document.querySelector('[data-props]')?.textContent || '');
    ok(/Not built\. Split needs Exact Solids/.test(panel), `the Split's panel says: "${panel.slice(0, 120)}"`);
    const row = await page.evaluate(() => [...document.querySelectorAll('li')].map((e) => e.textContent.trim()).find((t) => /^Split1/.test(t)) || '');
    ok(/not built/.test(row), `its row in the history says: "${row}"`);
    await shot('split-default-kernel');
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
    return;
  }

  console.log('\n== Split (exact kernel): the mid plane from More › Split');
  await pc(() => window.partcraft.exactReady());
  const items = await page.evaluate(() => [...document.querySelectorAll('[data-features-menu] [data-cmd]')].map((b) => b.dataset.cmd).join());
  ok(/combine,movebody,scalebody,pathpattern,split/.test(items), `More holds Split after Path pattern (${items.match(/combine[a-z,]*/)?.[0]})`);
  await openPart(boxBuild, null);
  ok(near(await vol(), 120000) && (await bodies()).length === 1, 'box 100 × 60 × 20: one body, 120000');
  const A = await fid('extrude'), MID = await fid('plane', 0), ANG = await fid('plane', 1);
  await pc((id) => window.partcraft.selectFeature(id), A);
  await menu('split');
  let f = await last();
  ok(f.type === 'split' && f.keep === 'both', `More › Split makes a Split feature (${f.type}, keep ${f.keep})`);
  // pick the mid plane (Plane1 = f4) as the cutting plane in the panel
  await choose('Cutting plane', `ref:${MID}`);
  f = await last();
  let bs = await bodies();
  ok(f.tool.kind === 'ref' && f.tool.feature === MID && bs.length === 2 && bs.every((b) => near(b.volume, 60000)) && near(sum(bs), 120000, 1e-12), `Cutting plane = the mid plane: two bodies ${bs.map((b) => b.id + ' ' + b.volume.toFixed(4)).join(', ')}, sum ${sum(bs).toFixed(6)} ${await results()}`);
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(150);   // nothing selected: the Part panel, with the list of bodies
  const listText = await page.evaluate(() => [...document.querySelectorAll('[data-body-list] li')].map((li) => (li.querySelector('input')?.value || '') + ' ' + li.textContent).join(' | '));
  ok(/positive side of Split1/.test(listText) && /negative side of Split1/.test(listText), `the Part panel lists both pieces by name (${listText.slice(0, 200)})`);
  await shot('split-mid-plane');
  const tris = await pc(() => window.partcraft.regen.mesh.triFace.length);
  ok(tris > 0, `closed: exact solids, ${bs.length} bodies, ${tris} triangles drawn`);

  console.log('\n== keep one side, an angled plane');
  await pc((id) => window.partcraft.selectFeature(id), await fid('split'));
  await choose('Keep', 'positive');
  bs = await bodies();
  ok(bs.length === 1 && near(bs[0].volume, 60000), `keep the positive side: one body, ${bs[0]?.volume}`);
  await choose('Keep', 'both');
  await choose('Cutting plane', `ref:${ANG}`);
  bs = await bodies();
  const vs = bs.map((b) => b.volume).sort((a, b) => a - b);
  ok(bs.length === 2 && near(vs[0], 48000, 1e-8) && near(vs[1], 72000, 1e-8) && near(sum(bs), 120000, 1e-12), `angled plane (45°, through (40, 30, 10)): ${vs.map((v) => v.toFixed(6)).join(' + ')} = 120000 (closed form 48000 + 72000) ${await results()}`);
  await choose('Keep', 'negative');
  bs = await bodies();
  ok(bs.length === 1 && (near(bs[0].volume, 48000, 1e-8) || near(bs[0].volume, 72000, 1e-8)), `angled plane, keep one side: one body ${bs[0]?.volume.toFixed(6)}`);
  await choose('Keep', 'both');

  console.log('\n== hide a piece, Undo / Redo, suppress, save and open again');
  await choose('Cutting plane', `ref:${MID}`);
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(150);
  const hideBtn = page.locator('[data-body-hide]').first();
  await hideBtn.click(); await built();
  const hid = await pc(() => window.partcraft.part.bodyInfo);
  ok(hid && Object.values(hid).some((e) => e.hidden === true), `Hide on one piece (view only): ${JSON.stringify(hid)}`);
  ok(near(await vol(), 120000, 1e-12), 'hidden but still counted: volume 120000');
  await page.click('[data-body-show-all]'); await built();
  // Undo / Redo of a change to the Split: keep the positive side only, undo (two bodies), redo (one body)
  const sid = await fid('split');
  await pc((id) => window.partcraft.selectFeature(id), sid);
  await choose('Keep', 'positive');
  const nk = (await bodies()).length;
  await pc(() => document.activeElement?.blur?.());
  await page.keyboard.press('Control+z'); await built();
  const nb1 = (await bodies()).length;
  await page.keyboard.press('Control+y'); await built();
  const nb2 = (await bodies()).length;
  ok(nk === 1 && nb1 === 2 && nb2 === 1, `Keep positive side = ${nk} body; Undo = ${nb1} bodies; Redo = ${nb2} body`);
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'split').id));
  await choose('Keep', 'both');
  const idSplit = await pc(() => window.partcraft.part.features.find((x) => x.type === 'split').id);
  await pc((id) => window.partcraft.selectFeature(id), idSplit);
  await pc((id) => { const p = window.partcraft.part; const ft = p.features.find((x) => x.id === id); ft.suppressed = true; window.partcraft.rebuild(); }, idSplit);
  await built();
  ok((await bodies()).length === 1 && near(await vol(), 120000), 'suppress the Split: one body again, 120000');
  await pc((id) => { const ft = window.partcraft.part.features.find((x) => x.id === id); delete ft.suppressed; window.partcraft.rebuild(); }, idSplit);
  await built();
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const ver = JSON.parse(saved).version;
  await pc((t) => window.partcraft.openText(t, 'Split-saved.partcraft.json'), saved);
  await built();
  ok(ver === 8 && (await bodies()).length === 2, `saved (file version ${ver}) and opened again: ${(await bodies()).length} bodies`);

  console.log('\n== a flat face clicked in the view');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('SplitFace');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addRect(b, [200, 0], [220, 10]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 10, op: 'new' });
    return JSON.stringify(part);
  });
  await pc((id) => window.partcraft.selectFeature(id), await fid('extrude', 1));
  await menu('split');
  f = await last();
  await page.click('[data-props] [data-bslot="splitBody"]');
  await clickWorld([50, 30, 20]);   // the top of the box
  await page.click('[data-props] [data-bslot="splitTool"]');
  await clickWorld([210, 5, 10]);   // the top (end face) of the small block: z = 10
  await built();
  f = await last();
  bs = await bodies();
  const big = bs.filter((b) => b.box[3] < 150);
  ok(f.tool.kind === 'face' && big.length === 2 && big.every((b) => near(b.volume, 60000, 1e-8)), `body and the block's top face clicked: ${big.map((b) => b.id + ' ' + b.volume.toFixed(4)).join(', ')} and the block ${bs.find((b) => b.box[0] >= 199)?.volume} ${await results()}`);

  console.log('\n== a sketch as the cutter: a straight line, an S-curve, two lines (three pieces)');
  const skId = async () => pc(() => window.partcraft.part.features.filter((x) => x.type === 'sketch').at(-1).id);
  // the sketch must be a feature: add it (and the box) through the page's own API, then use More > Split
  const withSketch = async (draw) => {
    await openPart((d) => {
      const { P, S } = window.partcraft;
      const part = P.newPart('SplitSketch');
      const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
      P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      const c = S.newSketch(); (0, eval)(d)(c, S);
      P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: c });
      return JSON.stringify(part);
    }, draw);
    await pc((id) => window.partcraft.selectFeature(id), await fid('extrude'));
    await menu('split');
    await choose('Cutting plane', `sketch:${await skId()}`);
    return bodies();
  };
  bs = await withSketch('(q, S) => { S.addLine(q, [50, -10], [50, 70]); }');
  ok(bs.length === 2 && bs.every((b) => near(b.volume, 60000)), `a sketched straight line: two bodies ${bs.map((b) => b.volume.toFixed(4)).join(' + ')} ${await results()}`);
  bs = await withSketch('(q, S) => { S.addSpline(q, [[50, -10], [30, 15], [70, 45], [50, 70]]); }');
  const tot = sum(bs);
  ok(bs.length === 2 && near(tot, 120000, 1e-4) && near(bs[0].volume, 60000, 1e-4), `an S-curve (spline) sketch: two bodies ${bs.map((b) => b.volume.toFixed(4)).join(' + ')} = ${tot.toFixed(4)}, within 0.01 % of 120000 ${await results()}`);
  await pc(() => window.partcraft.view.fit()); await shot('split-s-curve');
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(150);
  const lbl2 = await page.evaluate(() => [...document.querySelectorAll('[data-body-list] input')].map((i) => i.value).join(' | '));
  ok(/piece 1 of Split1/.test(lbl2) && /piece 2 of Split1/.test(lbl2), `the pieces are listed as "${lbl2}"`);
  bs = await withSketch('(q, S) => { S.addLine(q, [30, -10], [30, 70]); S.addLine(q, [70, -10], [70, 70]); }');
  const v3 = bs.map((b) => [b.id, b.volume]).sort((a, b) => a[0].localeCompare(b[0]));
  ok(bs.length === 3 && near(v3[0][1], 36000) && near(v3[1][1], 48000) && near(v3[2][1], 36000) && /#1$/.test(v3[0][0]) && /#3$/.test(v3[2][0]), `two lines: three pieces #1 #2 #3 = ${v3.map((x) => x[1].toFixed(2)).join(' + ')} ${await results()}`);
  bs = await withSketch('(q, S) => { S.addLine(q, [50, -10], [50, 20]); S.addLine(q, [50, 20], [50, 40]); }');
  const msg = await pc(() => { const f = window.partcraft.part.features.at(-1); const r = window.partcraft.regen.results.get(f.id); return r.status + ': ' + r.message; });
  ok(/^error: The curve does not cut/.test(msg) && (await bodies()).length === 1, `a curve that stops inside the part is refused, not half cut: "${msg}"`);

  console.log('\n== export one piece alone');
  await openPart(boxBuild, src((part, P) => { P.addFeature(part, 'split', { body: part.features.find((x) => x.type === 'extrude').id, tool: { kind: 'ref', feature: part.features.find((x) => x.type === 'plane').id }, keep: 'both' }); }));
  await pc(() => window.partcraft.selectFeature(null)); await page.waitForTimeout(200);
  const exportSel = page.locator('[data-body-export]');
  ok((await exportSel.count()) === 2, `each piece has an Export menu (${await exportSel.count()})`);
  const grab = async (loc, fmt) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), loc.selectOption(fmt)]); const fs = await import('node:fs'); const pth = await dl.path(); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(pth) }; };
  const stlVol = (b) => { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); const n = dv.getUint32(80, true); let vol = 0; for (let t = 0; t < n; t++) { const o = 84 + t * 50 + 12; const v = [0, 1, 2].map((k) => [0, 1, 2].map((c) => dv.getFloat32(o + k * 12 + c * 4, true))); vol += (v[0][0] * (v[1][1] * v[2][2] - v[1][2] * v[2][1]) + v[0][1] * (v[1][2] * v[2][0] - v[1][0] * v[2][2]) + v[0][2] * (v[1][0] * v[2][1] - v[1][1] * v[2][0])) / 6; } return { n, vol }; };
  const g1 = await grab(exportSel.first(), 'stl');
  const sv = stlVol(g1.bytes);
  ok(near(sv.vol, 60000, 1e-5) && /\.stl$/.test(g1.name), `Export › STL on one piece: ${g1.name}, ${sv.n} triangles, volume read back ${sv.vol.toFixed(4)} (60000)`);
  await page.waitForTimeout(200);
  const g2 = await grab(page.locator('[data-body-export]').nth(1), 'step');
  const text = g2.bytes.toString('utf8');
  const nSolids = (text.match(/MANIFOLD_SOLID_BREP\(/g) || []).length;
  ok(nSolids === 1 && /ADVANCED_FACE\(/.test(text), `Export › STEP on the other piece (exact kernel): ${g2.name}, ${nSolids} solid, ${(text.match(/ADVANCED_FACE\(/g) || []).length} faces`);
  const whole = await pc(() => window.partcraft.stepText('AP242'));
  ok((whole.match(/MANIFOLD_SOLID_BREP\(/g) || []).length === 2, 'the part\'s own STEP export still holds both bodies (2 solids)');
  // hide one piece, export the other from the same menu
  await page.locator('[data-body-hide]').first().click(); await built();
  const g3 = await grab(page.locator('[data-body-export]').nth(1), '3mf');
  ok(g3.bytes.length > 100 && g3.bytes[0] === 0x50 && /\.3mf$/.test(g3.name), `Export › 3MF on the visible piece: ${g3.name}, ${g3.bytes.length} bytes`);
  await page.click('[data-body-show-all]'); await built();

  console.log('\n== a shelled box split: the cavity stays');
  await openPart(boxBuild, src((part, P) => {
    const top = { name: part.features.find((x) => x.type === 'extrude').id + '.end', at: [50, 30, 20] };
    P.addFeature(part, 'shell', { faces: [top], t: 2, outward: false });
  }));
  ok(near(await vol(), 120000 - 96 * 56 * 18, 1e-9), `shelled tray: ${await vol()} (23232)`);
  await pc((id) => window.partcraft.selectFeature(id), await pc(() => window.partcraft.part.features.at(-1).id));
  await menu('split');
  await choose('Cutting plane', `ref:${MID}`);
  bs = await bodies();
  ok(bs.length === 2 && bs.every((b) => near(b.volume, 11616, 1e-9)) && near(sum(bs), 23232, 1e-12), `split in two: ${bs.map((b) => b.volume.toFixed(4)).join(' + ')} = 23232 ${await results()}`);
  await shot('split-shelled');

  console.log('\n== a fillet on one piece, then a longer box: the same ids');
  await openPart(boxBuild, src((part, P) => { P.addFeature(part, 'split', { body: part.features.find((x) => x.type === 'extrude').id, tool: { kind: 'ref', feature: part.features.find((x) => x.type === 'plane').id }, keep: 'both' }); }));
  const ids0 = (await bodies()).map((b) => b.id).sort().join();
  const edge = await pc(() => {
    const r = window.partcraft.regen;
    const i = r.edges.findIndex((x) => x.type === 'line' && x.faces.length === 2 && x.faces.every((n) => /#1$/.test(n)) && Math.abs(x.a[1] - x.b[1]) < 1e-9 && Math.abs(x.a[2] - 20) < 1e-9 && Math.abs(x.b[2] - 20) < 1e-9 && Math.abs(x.len - 50) < 1e-9);
    return i < 0 ? null : window.partcraft.regen.edges[i].faces;
  });
  ok(!!edge, `an edge of piece 1 is there to round (${edge && edge.join(' | ')})`);
  await pc((faces) => {
    const { P } = window.partcraft; const r = window.partcraft.regen;
    const e = r.edges.find((x) => x.faces.join() === faces.join());
    const B = window.partcraft; void B;
    const ref = { faces: [...e.faces], at: e.at ? [...e.at] : undefined };
    P.addFeature(window.partcraft.part, 'fillet', { edges: [ref], r: 2 });
    window.partcraft.rebuild();
  }, edge);
  await built();
  bs = await bodies();
  const lost = (1 - Math.PI / 4) * 4 * 50;
  const p1 = bs.find((b) => /#1$/.test(b.id)), p2 = bs.find((b) => /#2$/.test(b.id));
  ok(p1 && p2 && near(p1.volume, 60000 - lost, 1e-8) && near(p2.volume, 60000, 1e-9), `fillet on piece 1 only: ${p1?.volume.toFixed(6)} and ${p2?.volume.toFixed(6)} ${await results()}`);
  await pc(() => {
    const part = window.partcraft.part;
    const sk = part.features.find((x) => x.type === 'sketch').sketch;
    sk.entities.filter((q) => q.type === 'point' && Math.abs(q.x - 100) < 1e-9).forEach((q) => { q.x = 140; });
    window.partcraft.rebuild();
  });
  await built();
  bs = await bodies();
  const lost2 = (1 - Math.PI / 4) * 4 * 90;
  ok((await bodies()).map((b) => b.id).sort().join() === ids0 && near(bs.find((b) => /#1$/.test(b.id)).volume, 108000 - lost2, 1e-8) && near(bs.find((b) => /#2$/.test(b.id)).volume, 60000, 1e-9), `box lengthened to 140: ids unchanged (${ids0}), the fillet stays on piece 1 (${bs.find((b) => /#1$/.test(b.id)).volume.toFixed(6)}) ${await results()}`);
  await shot('split-fillet-longer');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
